import { ENGINE_VERSION } from "../core/version.js";
import { mkdir, readdir, stat, copyFile, realpath } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { emptyTimeline, timelineSchema, timelineMediaIds, type EditorProject, type Timeline } from "../core/schema.js";
import { applyEditorOperations } from "../core/operations.js";
import { checkTimeline } from "../core/check.js";
import { KitError } from "./errors.js";
import { atomicWrite, atomicCopyFile, fileLock, hashBytes, hashFile, inside, jsonBytes, readJson, safeId } from "./files.js";
import { probeMedia } from "./probe.js";

export const assetSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9:_-]{1,100}$/), name: z.string().min(1).max(255), kind: z.enum(["image", "video", "audio"]),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.number().int().nonnegative(), mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "image/bmp", "image/svg+xml", "video/mp4", "video/webm", "audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/mp4", "application/octet-stream"]), duration: z.number().finite().nonnegative(),
  width: z.number().int().positive().optional(), height: z.number().int().positive().optional(), hasAudio: z.boolean(),
  provenance: z.object({ source: z.string().max(8192), capturedAt: z.string().datetime().optional(), license: z.string().max(500).optional() }).strict().optional(),
}).strict();
export const diskProjectSchema = z.object({ format: z.literal("v4v-project"), formatVersion: z.literal(1), id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), revision: z.number().int().min(1), updatedAt: z.string().datetime(), timeline: timelineSchema, assets: z.array(assetSchema).max(2000) }).strict().refine(p => new Set(p.assets.map(a => a.id)).size === p.assets.length, "Duplicate asset IDs in the manifest.");
export type Asset = z.infer<typeof assetSchema>;
export type ResolvedAsset = { asset: Asset; file: string };
export type DiskProject = z.infer<typeof diskProjectSchema>;
export const renderSnapshotSchema = z.object({ id: z.string().uuid(), projectId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), revision: z.number().int().positive(), createdAt: z.string().datetime(), engineVersion: z.string(), timelineHash: z.string().regex(/^[a-f0-9]{64}$/), timeline: timelineSchema, assets: z.array(assetSchema).max(2000) }).strict().refine(p => p.timelineHash === hashBytes(jsonBytes(p.timeline)), "Snapshot timeline hash does not match its contents.");
export type RenderSnapshot = z.infer<typeof renderSnapshotSchema>;
const MAX_ASSET_BYTES = 1024 ** 3;

/** Disk manifest is the source of truth. Content-addressed assets survive revisions and exports. */
export class ProjectStore {
  constructor(public root: string) { this.root = path.resolve(root); }
  async init() { await mkdir(this.root, { recursive: true }); this.root = await realpath(this.root); await mkdir(await inside(this.root, "projects"), { recursive: true }); return this; }
  async directory(id: string) { await this.init(); return inside(this.root, `projects/${safeId(id)}`); }
  async raw(id: string) {
    try {
      const project = diskProjectSchema.parse(await readJson(await inside(await this.directory(id), "project.json")));
      if (project.id !== id) throw new KitError("INVALID_INPUT", "Project ID must match its directory.");
      return project;
    }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Project not found.", 404); throw error; }
  }
  private async write(project: DiskProject) {
    const dir = await this.directory(project.id), bytes = jsonBytes(diskProjectSchema.parse(project));
    // Revision journal detects manual JSON edits even when the author forgets to increase revision.
    await atomicWrite(await inside(dir, "project.json"), bytes);
    await atomicWrite(await inside(dir, `revisions/${project.revision}.json`), bytes);
  }
  private async reconcile(id: string) {
    const project = await this.raw(id), dir = await this.directory(id);
    try {
      const revisions = (await readdir(await inside(dir, "revisions"))).map(f => Number(f.replace(/\.json$/, ""))).filter(Number.isFinite);
      const latest = Math.max(project.revision, ...revisions);
      const saved = await readJson(await inside(dir, `revisions/${project.revision}.json`));
      if (project.revision < latest || hashBytes(jsonBytes(project)) !== hashBytes(jsonBytes(saved))) {
        project.revision = latest + 1; project.updatedAt = new Date().toISOString(); await this.write(project);
      }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; await this.write(project); }
    if (project.id !== id) throw new KitError("INVALID_INPUT", "Project ID must match its directory.");
    return project;
  }
  async get(id: string) { const dir = await this.directory(id); return fileLock(path.join(dir, ".lock"), () => this.reconcile(id)); }
  async create(raw: unknown = emptyTimeline(), id: string = randomUUID(), resolved: ResolvedAsset[] = []) {
    safeId(id); const timeline = timelineSchema.parse(raw), dir = await this.directory(id);
    return fileLock(path.join(dir, ".lock"), async () => {
      try { await stat(path.join(dir, "project.json")); throw new KitError("CONFLICT", "Project already exists.", 409); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      const project: DiskProject = { format: "v4v-project", formatVersion: 1, id, revision: 1, updatedAt: new Date().toISOString(), timeline, assets: [] };
      await this.attach(project, resolved);
      await this.write(project); return project;
    });
  }
  async list() {
    await this.init(); const names = await readdir(path.join(this.root, "projects"), { withFileTypes: true });
    const projects: DiskProject[] = [];
    for (const item of names) if (item.isDirectory()) { try { projects.push(await this.get(item.name)); } catch (error) { if (!(error instanceof KitError && error.code === "NOT_FOUND")) throw error; } }
    return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  private async mutate(id: string, revision: number, change: (project: DiskProject) => Promise<void> | void) {
    const dir = await this.directory(id);
    return fileLock(path.join(dir, ".lock"), async () => {
      const project = await this.reconcile(id);
      if (project.revision !== revision) throw new KitError("CONFLICT", `Expected revision ${revision}; current revision is ${project.revision}. Reload before editing.`, 409, { revision: project.revision });
      await change(project); project.revision++; project.updatedAt = new Date().toISOString(); await this.write(project); return project;
    });
  }
  async update(id: string, revision: number, raw: unknown) { const timeline = timelineSchema.parse(raw); return this.mutate(id, revision, project => { project.timeline = timeline; }); }
  private async attach(project: DiskProject, resolved: ResolvedAsset[]) {
    const dir = await this.directory(project.id);
    for (const item of resolved) {
      const asset = assetSchema.parse(item.asset), existing = project.assets.find(a => a.id === asset.id);
      if (existing) { if (existing.sha256 !== asset.sha256) throw new KitError("CONFLICT", `Asset ID ${asset.id} already refers to different media.`, 409); continue; }
      if (asset.bytes > MAX_ASSET_BYTES) throw new KitError("INVALID_INPUT", "Media must be at most 1 GiB.");
      await atomicCopyFile(item.file, await inside(dir, `assets/${asset.sha256}`), asset); project.assets.push(asset);
    }
  }
  async updateResolved(id: string, revision: number, raw: unknown, resolved: ResolvedAsset[]) {
    const timeline = timelineSchema.parse(raw);
    return this.mutate(id, revision, async project => { await this.attach(project, resolved); project.timeline = timeline; });
  }
  async edit(id: string, revision: number, operations: unknown) { return this.mutate(id, revision, project => {
    try { project.timeline = applyEditorOperations(project.timeline, operations); }
    catch (error) { if (error instanceof z.ZodError) throw error; throw new KitError("INVALID_INPUT", error instanceof Error ? error.message : String(error)); }
  }); }
  async addAsset(id: string, revision: number, file: string, options: { name?: string; id?: string; provenance?: Asset["provenance"]; derivedFrom?: string } = {}) {
    const size = (await stat(file)).size;
    if (size > MAX_ASSET_BYTES || !size) throw new KitError("INVALID_INPUT", "Media must be between 1 byte and 1 GiB.");
    const probe = await probeMedia(file), sha256 = await hashFile(file);
    const asset = assetSchema.parse({ id: options.id || randomUUID(), name: (options.name || path.basename(file)).slice(0, 255), sha256, bytes: size, kind: probe.kind, mimeType: probe.mimeType, duration: probe.duration, width: probe.width, height: probe.height, hasAudio: probe.hasAudio, provenance: options.provenance });
    const project = await this.mutate(id, revision, async project => {
      if (project.assets.some(a => a.id === asset.id)) throw new KitError("CONFLICT", "Asset ID already exists.", 409);
      const dir = await this.directory(id), destination = await inside(dir, `assets/${sha256}`);
      if (options.derivedFrom) {
        if (!project.assets.some(source => source.id === options.derivedFrom && source.kind === "image")) throw new KitError("MISSING_ASSET", "Choose a source image from this project.");
        project.timeline = timelineSchema.parse({ ...project.timeline, version: 2, derivedUi: [...(project.timeline.derivedUi || []), { assetId: asset.id, sourceAssetId: options.derivedFrom }] });
      }
      await atomicCopyFile(file, destination, asset); project.assets.push(asset);
    });
    return { project, asset };
  }
  async assetPath(project: DiskProject | RenderSnapshot, assetId: string, verify = false) {
    const asset = project.assets.find(a => a.id === assetId);
    if (!asset) throw new KitError("MISSING_ASSET", `Asset ${assetId} is not in the manifest.`, 404);
    const dir = await this.directory("projectId" in project ? project.projectId : project.id);
    const file = await inside(dir, `assets/${asset.sha256}`);
    try {
      if ((await stat(file)).size !== asset.bytes || verify && await hashFile(file) !== asset.sha256) throw new KitError("MISSING_ASSET", `Asset ${asset.name} failed integrity verification.`, 422);
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("MISSING_ASSET", `Asset ${asset.name} is missing.`, 404); throw error; }
    return file;
  }
  view(project: DiskProject, base = ""): EditorProject {
    return { id: project.id, access: "owner", revision: project.revision, updatedAt: project.updatedAt, timeline: project.timeline, media: project.assets.map(asset => ({ id: asset.id, kind: asset.kind, name: asset.name, duration: asset.duration, width: asset.width, height: asset.height, url: `${base}/api/video-editor/projects/${encodeURIComponent(project.id)}/media/${encodeURIComponent(asset.id)}` })) };
  }
  async snapshot(id: string, revision: number): Promise<RenderSnapshot> {
    const project = await this.get(id);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed before the render snapshot was created.", 409);
    const report = checkTimeline(project.timeline, project.assets.map(a => a.id));
    if (!report.ok) throw new KitError("INVALID_INPUT", "Project has blocking validation errors.", 422, report);
    const ids = new Set(timelineMediaIds(project.timeline)), assets = project.assets.filter(a => ids.has(a.id));
    for (const asset of assets) await this.assetPath(project, asset.id, true);
    const snapshot: RenderSnapshot = { id: randomUUID(), projectId: id, revision, createdAt: new Date().toISOString(), engineVersion: ENGINE_VERSION, timelineHash: hashBytes(jsonBytes(project.timeline)), timeline: structuredClone(project.timeline), assets };
    await atomicWrite(await inside(await this.directory(id), `snapshots/${snapshot.id}.json`), jsonBytes(snapshot)); return snapshot;
  }
  /** Portable directory: bundle.json plus hashed assets. No cloud URLs or absolute paths. */
  async exportBundle(id: string, directory: string) {
    const project = await this.get(id);
    await mkdir(path.dirname(directory), { recursive: true });
    await mkdir(directory, { recursive: false });
    await mkdir(path.join(directory, "assets"));
    for (const asset of project.assets) await copyFile(await this.assetPath(project, asset.id, true), path.join(directory, "assets", asset.sha256));
    await atomicWrite(path.join(directory, "bundle.json"), jsonBytes(project));
    return { directory: path.resolve(directory), projectId: id, revision: project.revision, assets: project.assets.length };
  }
  async importBundle(directory: string, id: string = randomUUID()) {
    const source = diskProjectSchema.parse(await readJson(await inside(directory, "bundle.json")));
    if (new Set(source.assets.map(a => a.id)).size !== source.assets.length) throw new KitError("INVALID_INPUT", "Bundle has duplicate asset IDs.");
    const files: Array<{ asset: Asset; path: string }> = [];
    let total = 0;
    for (const asset of source.assets) {
      total += asset.bytes; if (asset.bytes > MAX_ASSET_BYTES || total > 4 * MAX_ASSET_BYTES) throw new KitError("INVALID_INPUT", "Bundle exceeds the 4 GiB import limit.");
      const file = await inside(directory, `assets/${asset.sha256}`);
      if ((await stat(file)).size !== asset.bytes || await hashFile(file) !== asset.sha256) throw new KitError("MISSING_ASSET", `Bundle asset ${asset.name} failed integrity verification.`);
      const actual = await probeMedia(file);
      if (actual.kind !== asset.kind || actual.hasAudio !== asset.hasAudio || Math.abs(actual.duration - asset.duration) > 0.1 || actual.width !== asset.width || actual.height !== asset.height || actual.mimeType !== asset.mimeType) throw new KitError("INVALID_INPUT", `Bundle metadata does not match media ${asset.name}.`);
      files.push({ asset, path: file });
    }
    const missing = timelineMediaIds(source.timeline).filter(id => !source.assets.some(a => a.id === id));
    if (missing.length) throw new KitError("MISSING_ASSET", "Bundle manifest is incomplete.", 422, { missing });
    let project = await this.create(source.timeline, id);
    project = await this.mutate(id, project.revision, async project => {
      const dir = await this.directory(id); await mkdir(path.join(dir, "assets"), { recursive: true });
      for (const { asset, path: file } of files) await copyFile(file, await inside(dir, `assets/${asset.sha256}`));
      project.assets = source.assets;
    });
    return project;
  }
}
