import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { unzipSync, zipSync } from "fflate";
import { timelineMediaIds } from "../core/schema.js";
import { ProjectStore, diskProjectSchema } from "./project-store.js";
import { hashBytes, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";

export const MAX_BUNDLE_BYTES = 100 * 1024 ** 2;
const MAX_MANIFEST_BYTES = 4 * 1024 ** 2;
/** Standard ZIP: bundle.json and content-addressed assets, shared by Studio and V4V. */
export async function exportProjectArchive(store: ProjectStore, id: string, revision?: number) {
  const project = await store.get(id);
  if (revision !== undefined && project.revision !== revision) throw new KitError("CONFLICT", "Project changed before bundle export.", 409);
  const manifest = Buffer.from(jsonBytes(project));
  if (manifest.length > MAX_MANIFEST_BYTES) throw new KitError("INVALID_INPUT", "Bundle manifest exceeds 4 MiB.", 413);
  const files: Record<string, Uint8Array> = { "bundle.json": manifest };
  let size = manifest.length;
  for (const asset of project.assets) {
    const name = `assets/${asset.sha256}`;
    if (files[name]) continue;
    size += asset.bytes;
    if (size > MAX_BUNDLE_BYTES - 1024 * 1024) throw new KitError("INVALID_INPUT", "Portable ZIP is limited to 100 MiB. Use the CLI directory bundle for larger projects.", 413);
    files[name] = await readFile(await store.assetPath(project, asset.id, true));
  }
  return Buffer.from(zipSync(files, { level: 0, mtime: new Date("2000-01-01T00:00:00Z") }));
}

export function readProjectArchive(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_BUNDLE_BYTES) throw new KitError("INVALID_INPUT", "Portable ZIP must be between 1 byte and 100 MiB.", 413);
  let total = 0;
  const names = new Set<string>();
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: entry => {
      if (names.has(entry.name) || names.size >= 2001 || !(entry.name === "bundle.json" || /^assets\/[a-f0-9]{64}$/.test(entry.name))) throw new KitError("INVALID_INPUT", "Bundle contains duplicate or unexpected entries.");
      names.add(entry.name); total += entry.originalSize;
      if (!Number.isSafeInteger(entry.originalSize) || entry.originalSize < 0 || total > MAX_BUNDLE_BYTES || entry.name === "bundle.json" && entry.originalSize > MAX_MANIFEST_BYTES) throw new KitError("INVALID_INPUT", "Expanded bundle exceeds its size limit.", 413);
      return true;
    } });
  } catch (error) { if (error instanceof KitError) throw error; throw new KitError("INVALID_INPUT", "Invalid portable ZIP archive."); }
  if (!files["bundle.json"]) throw new KitError("INVALID_INPUT", "Bundle manifest is missing.");
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(files["bundle.json"])); }
  catch { throw new KitError("INVALID_INPUT", "Bundle manifest must contain UTF-8 JSON."); }
  const project = diskProjectSchema.parse(raw), expected = new Set(["bundle.json"]);
  for (const asset of project.assets) {
    const name = `assets/${asset.sha256}`, data = files[name]; expected.add(name);
    if (!data || data.length !== asset.bytes || hashBytes(data) !== asset.sha256) throw new KitError("MISSING_ASSET", `Bundle asset ${asset.name} failed integrity verification.`, 422);
  }
  if (Object.keys(files).some(name => !expected.has(name))) throw new KitError("INVALID_INPUT", "Bundle includes media absent from its manifest.");
  if (timelineMediaIds(project.timeline).some(id => !project.assets.some(asset => asset.id === id))) throw new KitError("MISSING_ASSET", "Bundle manifest is incomplete.", 422);
  return { project, files };
}

export async function importProjectArchive(store: ProjectStore, bytes: Uint8Array, id?: string) {
  const { project, files } = readProjectArchive(bytes);
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-bundle-"));
  try {
    await mkdir(path.join(directory, "assets"));
    await writeFile(path.join(directory, "bundle.json"), jsonBytes(project));
    for (const hash of new Set(project.assets.map(asset => asset.sha256))) await writeFile(path.join(directory, "assets", hash), files[`assets/${hash}`]);
    // Reuse the probe and schema validation of directory imports before creating a project.
    return await store.importBundle(directory, id);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
