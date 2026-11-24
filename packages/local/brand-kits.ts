import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { brandKitSchema, validateBrandKit, MAX_BRAND_LOGO_BYTES, MAX_BRAND_KIT_BYTES, type BrandKit } from "../core/brand-kit.js";
import { creativeStyle } from "../core/library.js";
import { applyEditorOperations } from "../core/operations.js";
import { applyProductionDefaults, type ProductionDefaults } from "../core/production-defaults.js";
import { ProjectStore, assetSchema, type ResolvedAsset } from "./project-store.js";
import { atomicWrite, fileLock, hashBytes, jsonBytes, readJson, safeId, inside } from "./files.js";
import { probeMedia } from "./probe.js";
import { KitError } from "./errors.js";

/** Portable owned brand defaults, with embedded logo/font bytes and their provenance. */
export class BrandKitStore {
  constructor(readonly projects: ProjectStore) {}
  async file(id: string) { await this.projects.init(); return inside(this.projects.root, `brand-kits/${safeId(id)}.json`); }
  async get(id: string) {
    let raw: unknown;
    try { raw = await readJson(await this.file(id), MAX_BRAND_KIT_BYTES); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Brand kit not found.", 404); throw error; }
    const kit = await validateBrandKit(raw);
    if (kit.id !== id) throw new KitError("INVALID_INPUT", "Brand kit identity changed.");
    return kit;
  }
  async list() {
    const directory = path.dirname(await this.file("list")); await mkdir(directory, { recursive: true });
    const kits = [];
    for (const file of (await readdir(directory)).filter(name => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}\.json$/.test(name))) {
      const kit = await this.get(file.slice(0, -5)); kits.push({ id: kit.id, name: kit.name, createdAt: kit.createdAt, font: kit.brand.customFont?.family || kit.brand.font, hasLogo: Boolean(kit.logo), hasDefaults: Boolean(kit.defaults) });
    }
    return kits;
  }
  async import(raw: unknown) {
    const kit = await validateBrandKit(raw), bytes = jsonBytes(kit), file = await this.file(kit.id);
    if (Buffer.byteLength(bytes) > MAX_BRAND_KIT_BYTES) throw new KitError("INVALID_INPUT", "Brand kit exceeds 10 MiB.", 413);
    return fileLock(`${file}.lock`, async () => {
      try {
        const existing = await this.get(kit.id);
        if (JSON.stringify({ brand: existing.brand, logo: existing.logo, name: existing.name, defaults: existing.defaults }) !== JSON.stringify({ brand: kit.brand, logo: kit.logo, name: kit.name, defaults: kit.defaults })) throw new KitError("CONFLICT", "This brand kit ID contains different settings. Use a new ID to keep both versions.", 409);
        return existing;
      } catch (error) { if (!(error instanceof KitError && error.code === "NOT_FOUND")) throw error; }
      await atomicWrite(file, bytes); return kit;
    });
  }
  async save(projectId: string, revision: number, id: string, name?: string, defaults?: ProductionDefaults) {
    const project = await this.projects.get(projectId);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Read the current project before saving its brand.", 409);
    const style = creativeStyle(project.timeline.style?.id || "signal-type", project.timeline.styleProfiles).tokens;
    const brand = project.timeline.brand || { name: project.timeline.title, background: project.timeline.background, foreground: style.foreground, accent: style.accent, font: style.font };
    let logo: BrandKit["logo"];
    if (brand.logoAssetId) {
      const asset = project.assets.find(a => a.id === brand.logoAssetId);
      if (!asset || asset.kind !== "image" || asset.bytes > MAX_BRAND_LOGO_BYTES) throw new KitError("INVALID_INPUT", "Choose an owned image logo under 4 MiB.");
      logo = { assetId: asset.id, name: asset.name, sha256: asset.sha256, data: (await readFile(await this.projects.assetPath(project, asset.id, true))).toString("base64"), source: asset.provenance?.source || "User-supplied project logo", license: asset.provenance?.license || "unknown" };
    }
    const settings = defaults || project.timeline.productionDefaults;
    return this.import(brandKitSchema.parse({ format: "v4v-brand-kit", version: settings ? 2 : 1, id, name: name || brand.name || project.timeline.title, createdAt: new Date().toISOString(), brand, logo, defaults: settings }));
  }
  async apply(id: string, projectId: string, revision: number, dryRun = true) {
    const kit = await this.get(id), project = await this.projects.get(projectId);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Read the current project before applying a brand.", 409);
    const brand = structuredClone(kit.brand), temporary = await mkdtemp(path.join(tmpdir(), "v4v-brand-kit-")), resolved: ResolvedAsset[] = [];
    try {
      if (kit.logo) {
        const logoId = `brand-${kit.logo.sha256.slice(0, 32)}`, existing = project.assets.find(a => a.id === logoId);
        if (existing && existing.sha256 !== kit.logo.sha256) throw new KitError("CONFLICT", "The destination logo ID belongs to other media.", 409);
        brand.logoAssetId = logoId;
        if (!existing) {
          const bytes = Buffer.from(kit.logo.data, "base64"), file = path.join(temporary, "logo"); await atomicWrite(file, bytes);
          const probe = await probeMedia(file); if (probe.kind !== "image") throw new KitError("INVALID_INPUT", "Brand logo must be an actual image.");
          resolved.push({ file, asset: assetSchema.parse({ id: logoId, name: kit.logo.name, kind: "image", mimeType: probe.mimeType, duration: 0, hasAudio: false, width: probe.width, height: probe.height, bytes: bytes.length, sha256: hashBytes(bytes), provenance: { source: kit.logo.source, license: kit.logo.license } }) });
        }
      }
      const operations = [{ type: "set_brand" as const, brand, replace: true }], timeline = applyProductionDefaults(applyEditorOperations(project.timeline, operations), kit.defaults);
      return { kitId: id, projectId, revision, dryRun, operations, productionDefaults: kit.defaults, assetsToImport: resolved.map(r => r.asset),
        changes: "Uses the standard brand operation: updates brand-driven typography and colours, preserves locked styles, timing and source media. Review the proposed frames.",
        ...(dryRun ? {} : { project: this.projects.view(await this.projects.updateResolved(projectId, revision, timeline, resolved)) }) };
    } finally { await rm(temporary, { recursive: true, force: true }); }
  }
}
