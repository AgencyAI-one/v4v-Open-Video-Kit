import { spawn } from "node:child_process";
import { chown, mkdir, mkdtemp, open, realpath, rm } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capturePublicPage, captureViewOptions, MAX_CAPTURE_IMAGES, type CaptureMode, type CaptureOptions, type ArticleViewOptions, type CapturePorts } from "./capture.js";
import { atomicWrite, hashBytes, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";
import { parsePublicUrl } from "./public-network.js";

const workerConfig = () => {
  const uid = Number(process.env.V4V_CAPTURE_UID), gid = Number(process.env.V4V_CAPTURE_GID);
  const node = process.env.V4V_CAPTURE_NODE, chromium = process.env.V4V_CAPTURE_CHROMIUM;
  return process.platform === "linux" && Number.isSafeInteger(uid) && uid > 0 && Number.isSafeInteger(gid) && gid > 0 && node && path.isAbsolute(node) && chromium && path.isAbsolute(chromium) ? { uid, gid, node, chromium } : undefined;
};
export function captureCapability() {
  return { available: process.getuid?.() !== 0 || Boolean(workerConfig()), mode: process.getuid?.() === 0 ? "isolated-worker" : "sandboxed-browser", requirements: "Sandboxed Chromium under a regular user. Linux root hosts must configure V4V_CAPTURE_UID/GID/NODE/CHROMIUM. No logged-in browser session is used." };
}
let active = 0;
/** Root hosts drop privileges in a separate process; configuration comes only from the host environment. */
export async function capturePageForHost(url: string, output: string, options: CaptureOptions | ArticleViewOptions = {}, ports: CapturePorts = {}, signal?: AbortSignal, mode: CaptureMode = "product") {
  parsePublicUrl(url); captureViewOptions(options, mode);
  if (active >= 2) throw new KitError("CONFLICT", "Two captures are already running. Retry after one finishes.", 429);
  active++;
  try {
    if (process.getuid?.() !== 0 || ports.browser || ports.request) return await capturePublicPage(url, output, options, ports, signal, mode);
    const config = workerConfig();
    if (!config) throw new KitError("UNSUPPORTED_CAPABILITY", captureCapability().requirements, 503);
    if (signal?.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499);
    const directory = path.resolve(output);
    await mkdir(path.dirname(directory), { recursive: true }); await mkdir(directory);
    const temporary = await mkdtemp(path.join(tmpdir(), "v4v-capture-worker-"));
    let succeeded = false;
    try {
      await chown(temporary, config.uid, config.gid);
      await new Promise<void>((resolve, reject) => {
        const child = spawn(config.node, [fileURLToPath(new URL("./capture-worker.js", import.meta.url)), temporary], {
          uid: config.uid, gid: config.gid, detached: true, cwd: temporary, stdio: ["pipe", "ignore", "pipe"],
          env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: temporary, LANG: "C.UTF-8", V4V_CHROMIUM: config.chromium, ...(process.env.V4V_FFPROBE ? { V4V_FFPROBE: process.env.V4V_FFPROBE } : {}) },
        });
        let failure: Error | undefined, stderr = "";
        const stop = (error: Error) => { failure ||= error; if (child.pid) { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } } };
        const cancel = () => stop(new KitError("CANCELLED", "Capture cancelled.", 499));
        const timeout = setTimeout(() => stop(new KitError("RENDER_TIMEOUT", "Capture worker exceeded 55 seconds.", 503)), 55000);
        signal?.addEventListener("abort", cancel, { once: true }); if (signal?.aborted) cancel();
        child.stderr.on("data", data => { stderr = (stderr + data).slice(-2000); });
        child.stdin.on("error", () => undefined); child.stdin.end(JSON.stringify({ url, options, mode }));
        const cleanup = () => { clearTimeout(timeout); signal?.removeEventListener("abort", cancel); };
        child.on("error", error => { cleanup(); reject(new KitError("UNSUPPORTED_CAPABILITY", "Cannot start the isolated capture worker. Check its executable and permissions.", 503)); });
        child.on("close", code => { cleanup(); if (failure) reject(failure); else if (code !== 0) {
          try {
            const error = JSON.parse(stderr);
            const codes = ["INVALID_INPUT", "CONFLICT", "NOT_FOUND", "MISSING_ASSET", "UNSUPPORTED_CAPABILITY", "RENDER_FAILED", "RENDER_TIMEOUT", "CANCELLED", "IO_ERROR", "CLOUD_ERROR"];
            if (!codes.includes(error.code) || typeof error.message !== "string" || error.message.length > 1000 || !Number.isInteger(error.status) || error.status < 400 || error.status > 599) throw new Error("Invalid capture error");
            reject(new KitError(error.code, error.message, error.status, error.details));
          } catch { reject(new KitError("IO_ERROR", "Capture worker exited before returning a valid result.", 503)); }
        } else resolve(); });
      });
      // Copy only bounded regular files from the exited worker, never follow its symlinks.
      const source = path.join(temporary, "capture");
      if (await realpath(source) !== source) throw new KitError("INVALID_INPUT", "Capture artifact directory is a symlink.");
      const read = async (relative: string, limit: number) => {
        const file = await open(path.join(source, relative), constants.O_RDONLY | constants.O_NOFOLLOW);
        try { const stat = await file.stat(); if (!stat.isFile() || stat.size > limit) throw new KitError("INVALID_INPUT", "Invalid capture worker artifact."); return await file.readFile(); }
        finally { await file.close(); }
      };
      const report = JSON.parse((await read("capture.json", 16 * 1024 ** 2)).toString()) as Awaited<ReturnType<typeof capturePublicPage>>;
      if (report.format !== "v4v-capture" || report.version !== 1 || report.screenshot.file !== "screen.png" || report.assets.length > (mode === "article" ? 24 : MAX_CAPTURE_IMAGES) || mode === "article" && (!report.article || report.article.sectionScreenshots.length > 16)) throw new KitError("INVALID_INPUT", "Invalid capture worker report.");
      for (const asset of [report.screenshot, ...report.assets, ...(report.article?.sectionScreenshots || [])]) {
        if (asset.file !== "screen.png" && !/^images\/[a-f0-9]{64}\.(png|jpg|webp|bmp)$/.test(asset.file) && !(mode === "article" && /^sections\/section-\d{1,2}\.png$/.test(asset.file))) throw new KitError("INVALID_INPUT", "Invalid capture artifact path.");
        // Images directory is also opened without symlink traversal by checking its canonical parent.
        if (await realpath(path.dirname(path.join(source, asset.file))) !== path.join(source, path.dirname(asset.file))) throw new KitError("INVALID_INPUT", "Capture artifact parent is a symlink.");
        const bytes = await read(asset.file, 16 * 1024 ** 2);
        if (bytes.length !== asset.bytes || hashBytes(bytes) !== asset.sha256) throw new KitError("INVALID_INPUT", "Capture artifact hash mismatch.");
        await atomicWrite(path.join(directory, asset.file), bytes);
      }
      for (const name of ["facts.json", "style-analysis.json"]) await atomicWrite(path.join(directory, name), await read(name, 2 * 1024 ** 2));
      await atomicWrite(path.join(directory, "capture.json"), jsonBytes(report));
      succeeded = true; return { ...report, directory };
    } finally { await rm(temporary, { recursive: true, force: true }); if (!succeeded) await rm(directory, { recursive: true, force: true }); }
  } finally { active--; }
}
