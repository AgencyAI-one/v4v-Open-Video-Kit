import { captureCapability } from "./capture-host.js";
import { ENGINE_VERSION } from "../core/version.js";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { runProcess } from "./process.js";
import { packageRoot } from "./render-host.js";
import { hashBytes } from "./files.js";
import fontManifest from "../core/font-manifest.js";

export async function doctor() {
  const checks: Array<{ name: string; ok: boolean; detail: string; fix?: string }> = [];
  checks.push({ name: "Node.js", ok: Number(process.versions.node.split(".")[0]) >= 22, detail: process.version, fix: "Install Node.js 22 or newer." });
  for (const [name, command] of [["FFmpeg", process.env.V4V_FFMPEG || "ffmpeg"], ["FFprobe", process.env.V4V_FFPROBE || "ffprobe"]]) {
    try { const result = await runProcess(command, ["-version"], { timeout: 10000 }); checks.push({ name, ok: true, detail: result.stdout.split("\n")[0] }); }
    catch (error) { checks.push({ name, ok: false, detail: String(error), fix: `Install ${name} and put it on PATH, or set V4V_${name.toUpperCase()}.` }); }
  }
  try {
    const result = await runProcess(process.env.V4V_FFMPEG || "ffmpeg", ["-hide_banner", "-encoders"], { timeout: 10000 });
    const missing = ["libx264", "libvpx-vp9", "aac", "libopus", "libmp3lame", "mjpeg", "flac"].filter(name => !new RegExp(`\\s${name}\\s`).test(result.stdout));
    checks.push({ name: "Export codecs", ok: !missing.length, detail: missing.length ? `Missing: ${missing.join(", ")}` : "MP4/H.264/AAC, WebM/VP9/Opus, FLAC", fix: "Install an FFmpeg build containing these encoders." });
  } catch (error) { checks.push({ name: "Export codecs", ok: false, detail: String(error) }); }
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.V4V_CHROMIUM || undefined, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
    checks.push({ name: "Chromium", ok: true, detail: `${browser.version()}${process.getuid?.() === 0 ? " (root environment; sandbox disabled for trusted renderer)" : ""}` });
  } catch (error) { checks.push({ name: "Chromium", ok: false, detail: String(error), fix: "Run npx playwright install chromium (Linux may also need playwright install-deps chromium), or set V4V_CHROMIUM." }); }
  finally { await browser?.close(); }
  try {
    for (const font of fontManifest) for (const face of font.faces) { const bytes = await readFile(path.join(packageRoot, "public", face.path)); if (hashBytes(bytes) !== face.sha256) throw new Error(`${face.path} failed SHA-256 verification.`); }
    checks.push({ name: "Bundled fonts", ok: true, detail: `${fontManifest.length} bundled licensed font families; Latin and Cyrillic files verified.` });
  } catch (error) { checks.push({ name: "Bundled fonts", ok: false, detail: String(error), fix: "Reinstall the package to restore font files." }); }
  try { await access(path.join(packageRoot, "dist/browser/renderer.js")); checks.push({ name: "Renderer bundle", ok: true, detail: "Installed" }); }
  catch { checks.push({ name: "Renderer bundle", ok: false, detail: "Missing", fix: "Run npm run build in the source checkout." }); }
  return { capture: captureCapability(), ok: checks.every(c => c.ok), platform: process.platform, arch: process.arch, engineVersion: ENGINE_VERSION, checks };
}
