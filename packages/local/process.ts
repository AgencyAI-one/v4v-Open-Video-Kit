import { spawn } from "node:child_process";
import { KitError } from "./errors.js";

export type ProcessOptions = { timeout?: number; signal?: AbortSignal; maxBytes?: number; cwd?: string };
export async function runProcess(command: string, args: string[], options: ProcessOptions = {}) {
  if (options.signal?.aborted) throw new KitError("CANCELLED", "Operation cancelled.", 499);
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, cwd: options.cwd });
    const max = options.maxBytes || 4 * 1024 ** 2;
    let stdout = "", stderr = "", failure: Error | undefined;
    const stop = (error: Error) => { failure ||= error; child.kill("SIGKILL"); };
    const timer = setTimeout(() => stop(new KitError("RENDER_TIMEOUT", `${command} exceeded its time limit.`, 503)), options.timeout || 120000);
    const cancel = () => stop(new KitError("CANCELLED", "Operation cancelled.", 499));
    options.signal?.addEventListener("abort", cancel, { once: true });
    child.stdout.on("data", data => { stdout += data; if (Buffer.byteLength(stdout) > max) stop(new KitError("IO_ERROR", `${command} produced too much output.`)); });
    child.stderr.on("data", data => { stderr = (stderr + data).slice(-max); });
    const cleanup = () => { clearTimeout(timer); options.signal?.removeEventListener("abort", cancel); };
    child.on("error", error => { cleanup(); reject(new KitError("UNSUPPORTED_CAPABILITY", `Cannot start ${command}: ${error.message}`, 503)); });
    child.on("close", code => { cleanup(); if (failure) reject(failure); else if (code !== 0) reject(new KitError("RENDER_FAILED", `${command} exited ${code}: ${stderr.slice(-3000)}`, 503)); else resolve({ stdout, stderr }); });
  });
}
