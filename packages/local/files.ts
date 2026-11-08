import { createHash, randomUUID } from "node:crypto";
import { createReadStream, constants } from "node:fs";
import { chmod, copyFile, mkdir, open, readFile, realpath, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { KitError } from "./errors.js";

export const hashBytes = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
/** Large media never becomes one Buffer during import, attachment or verification. */
export async function hashFile(file: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 })) hash.update(chunk);
  return hash.digest("hex");
}
export async function atomicCopyFile(source: string, destination: string, expected: { bytes: number; sha256: string }) {
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await copyFile(source, temporary, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    await chmod(temporary, 0o600);
    if ((await stat(temporary)).size !== expected.bytes || await hashFile(temporary) !== expected.sha256) throw new KitError("MISSING_ASSET", "Media changed during import or failed integrity verification.");
    const handle = await open(temporary, "r+");
    try { await handle.sync(); } finally { await handle.close(); }
    await rename(temporary, destination);
  } finally { await rm(temporary, { force: true }); }
}
export const jsonBytes = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
export function safeId(id: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(id)) throw new KitError("INVALID_INPUT", "Use a project ID containing letters, digits, hyphens or underscores.");
  return id;
}
/** Lexical and real-path checks: symlinks cannot escape the configured root. */
export async function inside(root: string, relative: string) {
  const base = await realpath(root), target = path.resolve(base, relative);
  if (target !== base && !target.startsWith(base + path.sep)) throw new KitError("INVALID_INPUT", "Path is outside the project root.");
  let parent = target;
  while (true) {
    try {
      const resolved = await realpath(parent);
      if (resolved !== base && !resolved.startsWith(base + path.sep)) throw new KitError("INVALID_INPUT", "Symlink is outside the project root.");
      return target;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const next = path.dirname(parent); if (next === parent) throw error; parent = next;
    }
  }
}
export async function atomicWrite(file: string, data: Uint8Array | string) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, "wx", 0o600);
    try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); }
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
}
/** Cross-process lock for short read/modify/write transactions. Never steal a live writer's lock. */
export async function fileLock<T>(file: string, action: () => Promise<T>): Promise<T> {
  await mkdir(path.dirname(file), { recursive: true });
  const deadline = Date.now() + 5000;
  let handle;
  while (!handle) {
    try { handle = await open(file, "wx", 0o600); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (Date.now() > deadline) throw new KitError("CONFLICT", "Another process is updating this project. Retry; if it crashed, remove the project's .lock file.", 409);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }
  try { await handle.writeFile(String(process.pid)); return await action(); }
  finally { await handle.close(); await rm(file, { force: true }); }
}
export async function readJson(file: string, maxBytes = 10 * 1024 ** 2): Promise<unknown> {
  if ((await stat(file)).size > maxBytes) throw new KitError("INVALID_INPUT", "JSON file exceeds its size limit.");
  return JSON.parse(await readFile(file, "utf8"));
}
