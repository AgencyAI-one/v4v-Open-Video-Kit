import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { SPEECH_MODELS } from "./catalog.js";
import { atomicWrite, fileLock, inside, jsonBytes } from "../local/files.js";
import { KitError } from "../local/errors.js";

export const speechModel = (id: string) => { const model = SPEECH_MODELS.find(m => m.id === id); if (!model) throw new KitError("INVALID_INPUT", "Choose an installed model from speech models."); return model; };
export async function hashFile(file: string) { const hash = createHash("sha256"); for await (const chunk of createReadStream(file)) hash.update(chunk); return hash.digest("hex"); }
export async function modelDirectory(root: string, id: string) { speechModel(id); await mkdir(root, { recursive: true }); return inside(root, `speech/models/${id}`); }
export async function verifySpeechModel(root: string, id: string) {
  const directory = await modelDirectory(root, id), model = speechModel(id);
  for (const file of model.files) {
    const target = await inside(root, path.relative(root, path.join(directory, file.file)));
    try { if ((await stat(target)).size !== file.bytes || await hashFile(target) !== file.sha256) throw new Error("hash mismatch"); }
    catch { throw new KitError("UNSUPPORTED_CAPABILITY", `Speech model ${id} is missing or damaged. Run v4v speech install ${id} --root YOUR_WORKSPACE.`, 503); }
  }
  return directory;
}
/** Explicit CLI-only installation. Every source is a built-in pinned HTTPS URL. */
export async function installSpeechModel(root: string, id: string) {
  const directory = await modelDirectory(root, id), model = speechModel(id); await mkdir(directory, { recursive: true });
  return fileLock(path.join(directory, ".install.lock"), async () => {
    for (const file of model.files) {
      const destination = await inside(root, path.relative(root, path.join(directory, file.file)));
      try { if ((await stat(destination)).size === file.bytes && await hashFile(destination) === file.sha256) continue; } catch { /* repair missing file */ }
      const temporary = `${destination}.${randomUUID()}.download`; let url = new URL(file.url), response: Response | undefined;
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 600000);
      try {
        for (let redirects = 0; redirects <= 5; redirects++) {
          if (url.protocol !== "https:" || url.username || url.password || !["huggingface.co", "hf.co"].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) throw new KitError("IO_ERROR", "Unexpected model download host.");
          response = await fetch(url, { redirect: "manual", signal: controller.signal });
          if (response.status >= 300 && response.status < 400 && response.headers.get("location")) { url = new URL(response.headers.get("location")!, url); await response.body?.cancel(); continue; }
          break;
        }
        if (!response?.ok || !response.body) throw new KitError("IO_ERROR", "Model download failed. Retry the explicit install command.");
        const handle = await open(temporary, "wx", 0o600), hash = createHash("sha256"); let bytes = 0;
        const reader = response.body.getReader();
        try { while (true) { const { value: chunk, done } = await reader.read(); if (done) break; bytes += chunk.length; if (bytes > file.bytes) { controller.abort(); throw new KitError("IO_ERROR", "Model download exceeds its pinned size."); } hash.update(chunk); await handle.writeFile(chunk); } await handle.sync(); }
        finally { await handle.close(); }
        if (bytes !== file.bytes || hash.digest("hex") !== file.sha256) throw new KitError("IO_ERROR", "Model download failed SHA-256 verification.");
        await rename(temporary, destination);
      } finally { clearTimeout(timer); await rm(temporary, { force: true }); }
    }
    await atomicWrite(path.join(directory, "MODEL.json"), jsonBytes(model));
    return { id, directory, bytes: model.files.reduce((sum, file) => sum + file.bytes, 0), license: model.license, notice: model.notice };
  });
}
export function speechEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "LANG", "LC_ALL", "LD_LIBRARY_PATH", "DYLD_LIBRARY_PATH"]) if (process.env[key]) env[key] = process.env[key];
  return { ...env, HF_HUB_OFFLINE: "1", TRANSFORMERS_OFFLINE: "1", HF_HUB_DISABLE_TELEMETRY: "1", DO_NOT_TRACK: "1", OMP_NUM_THREADS: "4", TOKENIZERS_PARALLELISM: "false", PYTHONNOUSERSITE: "1", PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };
}
export function speechPython(root: string) { return process.env.V4V_SPEECH_PYTHON || path.join(root, "speech", "venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python"); }
export async function speechProcess(command: string, args: string[], options: { signal?: AbortSignal; timeout?: number; offline?: boolean } = {}) {
  if (options.signal?.aborted) throw new KitError("CANCELLED", "Speech operation cancelled.", 499);
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: options.offline === false ? process.env : speechEnvironment() });
    let stdout = "", stderr = "", failure: Error | undefined;
    const stop = (error: Error) => { failure ||= error; child.kill("SIGKILL"); };
    const timer = setTimeout(() => stop(new KitError("RENDER_TIMEOUT", "Speech inference exceeded its time limit.", 503)), options.timeout || 300000);
    const cancel = () => stop(new KitError("CANCELLED", "Speech operation cancelled.", 499)); options.signal?.addEventListener("abort", cancel, { once: true });
    child.stdout.on("data", bytes => { stdout += bytes; if (Buffer.byteLength(stdout) > 2 * 1024 ** 2) stop(new KitError("IO_ERROR", "Speech output exceeded its limit.")); });
    child.stderr.on("data", bytes => { stderr = (stderr + bytes).slice(-64000); });
    const cleanup = () => { clearTimeout(timer); options.signal?.removeEventListener("abort", cancel); };
    child.once("error", () => { cleanup(); reject(new KitError("UNSUPPORTED_CAPABILITY", "Cannot start the local speech runtime. Run v4v speech setup or configure V4V_SPEECH_PYTHON.", 503)); });
    child.once("close", code => { cleanup(); if (failure) reject(failure); else if (code !== 0) reject(new KitError("RENDER_FAILED", `Speech runtime failed: ${stderr.slice(-2500)}`, 503)); else resolve({ stdout, stderr }); });
  });
}
export async function setupSpeech(root: string, python = process.platform === "win32" ? "python" : "python3") {
  await mkdir(root, { recursive: true }); const directory = await inside(root, "speech/venv");
  await speechProcess(python, ["-m", "venv", directory], { offline: false, timeout: 120000 });
  const executable = path.join(directory, process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  await speechProcess(executable, ["-m", "pip", "install", "--disable-pip-version-check", "piper-tts==1.8.0", "faster-whisper==1.2.1"], { offline: false, timeout: 600000 });
  const installed = await speechProcess(executable, ["-m", "pip", "freeze"], { timeout: 30000 });
  await atomicWrite(await inside(root, "speech/runtime-requirements.txt"), installed.stdout);
  return { python: executable, runtimeLicenses: "Piper GPL-3.0-or-later; faster-whisper MIT. External executables; not included in the Apache-2.0 package.", modelsInstalled: false };
}
