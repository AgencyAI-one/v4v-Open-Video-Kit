import { copyFile, lstat, mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { styleDefinitionSchema, stylePackManifestSchema } from "../core/style-pack.js";
import { creativeStyle } from "../core/library.js";
import { EDITOR_FONT_CATALOG } from "../core/fonts.js";
import { checkTimeline } from "../core/check.js";
import { timelineDuration, timelineSchema } from "../core/schema.js";
import { hashBytes, inside, readJson } from "./files.js";
import { packageRoot } from "./render-host.js";
import { probeMedia } from "./probe.js";
import { ProjectStore, assetSchema, type ResolvedAsset } from "./project-store.js";
import { KitError } from "./errors.js";

const required = ["STYLE.md", "style.json", "example.json", "props.schema.json", "prompt.md", "rubric.md", "preview.mp4", "poster.png", "contact-sheet.png", "review.json", "blocks/title.json", "blocks/list.json", "blocks/counter.json", "blocks/browser.json", "blocks/end-card.json", "blocks/transition.json"];
const permitted = (file: string) => required.includes(file) || /^assets\/[a-z0-9-]+\.png$/.test(file);

/** Data-only community/bundled format. Never evaluates package code or fetches remote assets. */
export async function validateStylePack(directory: string, options: { probe?: boolean } = {}) {
  const manifestFile = await inside(directory, "manifest.json");
  if ((await lstat(manifestFile)).isSymbolicLink()) throw new KitError("INVALID_INPUT", "Pack symlinks are not allowed.");
  const manifest = stylePackManifestSchema.parse(await readJson(manifestFile, 100_000));
  const listed = new Set(manifest.files.map(file => file.path));
  if (listed.size !== manifest.files.length || required.some(file => !listed.has(file))) throw new KitError("INVALID_INPUT", "Pack is missing required files or repeats a path.");
  let bytes = 0;
  for (const file of manifest.files) {
    if (!permitted(file.path)) throw new KitError("INVALID_INPUT", `Unsupported pack file: ${file.path}. Executable code is not accepted.`);
    const target = await inside(directory, file.path), stat = await lstat(target);
    bytes += stat.size;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== file.bytes || bytes > 25 * 1024 ** 2 || hashBytes(await readFile(target)) !== file.sha256) throw new KitError("INVALID_INPUT", `Pack integrity check failed: ${file.path}.`);
  }
  async function walk(folder: string, relative = "") {
    for (const file of await readdir(folder, { withFileTypes: true })) {
      const name = relative + file.name;
      if (file.isSymbolicLink()) throw new KitError("INVALID_INPUT", "Pack symlinks are not allowed.");
      if (file.isDirectory()) { if (!["assets", "blocks"].includes(name)) throw new KitError("INVALID_INPUT", `Unexpected pack directory ${name}.`); await walk(path.join(folder, file.name), name + "/"); }
      else if (name !== "manifest.json" && !listed.has(name)) throw new KitError("INVALID_INPUT", `Unlisted pack file ${name}.`);
    }
  }
  await walk(directory);
  const review = z.object({ status: z.enum(["candidate", "verified"]), reviewer: z.string().min(1).nullable(), frameEvidence: z.array(z.object({ time: z.number().nonnegative(), sha256: z.string().regex(/^[a-f\d]{64}$/) })).length(5), visual: z.string().min(1), audio: z.string().min(1), p0: z.array(z.string()).optional(), acceptedP1: z.array(z.string().min(1)).optional() }).passthrough().parse(await readJson(await inside(directory, "review.json"), 100_000));
  if (manifest.status === "verified" && (review.status !== "verified" || !review.reviewer || !review.p0 || review.p0.length || !review.acceptedP1 || review.frameEvidence.some((frame, i) => Math.abs(frame.time - [1.2, 3.6, 6, 8.4, 10.8][i]) > .001))) throw new KitError("INVALID_INPUT", "Verified packs require an explicit reviewer, five frame times, no P0 and recorded P1 decisions.");
  const style = styleDefinitionSchema.parse(await readJson(await inside(directory, "style.json")));
  const font = EDITOR_FONT_CATALOG.find(font => font.id === style.tokens.font);
  const fontLicense = font?.license === "SIL Open Font License 1.1" ? "OFL-1.1" : font?.license === "Apache License 2.0" ? "Apache-2.0" : undefined;
  if (!font?.bundled || !fontLicense || manifest.dependencies.fontLicense !== fontLicense) throw new KitError("INVALID_INPUT", "Style pack font/license does not match the bundled font manifest; system aliases are not portable dependencies.");
  if (manifest.id !== style.id || manifest.dependencies.font !== style.tokens.font) throw new KitError("INVALID_INPUT", "Pack ID/font does not match its tokens.");
  // Community contributions register reviewed tokens in core before they can be applied.
  if (JSON.stringify(style) !== JSON.stringify(styleDefinitionSchema.parse(creativeStyle(style.id)))) throw new KitError("INVALID_INPUT", "Pack tokens differ from the installed registry. Review and register the contribution before use.");
  const timeline = timelineSchema.parse(await readJson(await inside(directory, manifest.example)));
  const report = checkTimeline(timeline, manifest.assets.map(a => a.id));
  if (!report.ok || report.issues.length || timeline.style?.id !== style.id || Math.abs(timelineDuration(timeline) - 12) > .0001) throw new KitError("INVALID_INPUT", `Invalid style example: ${JSON.stringify(report.issues)}.`);
  if (new Set(manifest.assets.map(a => a.id)).size !== manifest.assets.length) throw new KitError("INVALID_INPUT", "Duplicate pack asset ID.");
  for (const asset of manifest.assets) {
    if (!/^assets\/[a-z0-9-]+\.png$/.test(asset.file) || manifest.files.find(f => f.path === asset.file)?.sha256 !== asset.sha256) throw new KitError("INVALID_INPUT", "Asset hash/path is not present in the manifest.");
    const png = await readFile(await inside(directory, asset.file));
    if (!png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new KitError("INVALID_INPUT", "Pack assets must be original PNG images.");
  }
  const preview = options.probe ? await probeMedia(await inside(directory, manifest.preview)) : undefined;
  if (preview && (preview.kind !== "video" || preview.width !== 540 || preview.height !== 960 || preview.fps !== 30 || preview.hasAudio || Math.abs((preview.duration || 0) - 12) > 1 / 30)) throw new KitError("INVALID_INPUT", "Preview does not match its declared format/duration.");
  return { manifest, style, timeline, report, bytes, preview };
}

export const bundledStyleDirectory = (id: string) => path.join(packageRoot, "library/styles", creativeStyle(id).id);
export async function installStylePack(root: string, id: string) {
  const source = bundledStyleDirectory(id), pack = await validateStylePack(source);
  if (pack.manifest.status !== "verified") throw new KitError("INVALID_INPUT", "Only reviewed, verified packs can be installed.");
  await mkdir(root, { recursive: true });
  const destination = await inside(root, `library/styles/${id}`), temporary = await inside(root, `library/styles/.${id}-${randomUUID()}`);
  await mkdir(path.dirname(destination), { recursive: true });
  try { await lstat(destination); throw new KitError("CONFLICT", "Style directory already exists. Existing edits will not be overwritten.", 409); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  await mkdir(temporary);
  try {
    for (const file of ["manifest.json", ...pack.manifest.files.map(f => f.path)]) { const to = path.join(temporary, file); await mkdir(path.dirname(to), { recursive: true }); await copyFile(path.join(source, file), to); }
    await rename(temporary, destination);
  } finally { await rm(temporary, { recursive: true, force: true }); }
  return { installed: id, version: pack.manifest.version, directory: destination, license: pack.manifest.license, files: pack.manifest.files.length + 1 };
}

export async function createStyleExample(store: ProjectStore, id: string) {
  const directory = bundledStyleDirectory(id), pack = await validateStylePack(directory);
  if (pack.manifest.status !== "verified") throw new KitError("INVALID_INPUT", "Only reviewed, verified packs can be applied.");
  const sources: ResolvedAsset[] = [];
  for (const asset of pack.manifest.assets) {
    const file = await inside(directory, asset.file), probe = await probeMedia(file), bytes = await readFile(file);
    sources.push({ file, asset: assetSchema.parse({ id: asset.id, name: "Original illustrative workshop", sha256: asset.sha256, bytes: bytes.length, kind: probe.kind, mimeType: probe.mimeType, duration: probe.duration, width: probe.width, height: probe.height, hasAudio: probe.hasAudio, provenance: { source: asset.source, license: asset.license } }) });
  }
  return store.create(pack.timeline, randomUUID(), sources);
}
