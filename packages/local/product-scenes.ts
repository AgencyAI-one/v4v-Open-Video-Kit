import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { createBrandFont, validateBrandFont } from "../core/brand-font.js";
import { buildKeywordScenes, type KeywordScenePlan } from "../core/keyword-scenes.js";
import { ProjectStore } from "./project-store.js";
import { KitError } from "./errors.js";

export async function importProjectBrandFont(store: ProjectStore, projectId: string, revision: number, file: string, metadata: { family?: string; license?: string; weight?: string } = {}) {
  const project = await store.get(projectId);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed before font import.", 409);
  if ((await stat(file)).size > 3 * 1024 * 1024) throw new KitError("INVALID_INPUT", "The font file or captured font JSON is too large.");
  const bytes = await readFile(file);
  const customFont = await validateBrandFont(file.endsWith(".json") ? JSON.parse(bytes.toString("utf8")) : await createBrandFont(bytes, { family: metadata.family || path.basename(file).replace(/\.[^.]+$/, ""), source: path.basename(file), license: metadata.license, weight: metadata.weight }));
  return store.view(await store.edit(projectId, revision, [{ type: "set_brand", brand: { ...project.timeline.brand, customFont } }]));
}
export async function buildProjectKeywordScenes(store: ProjectStore, projectId: string, revision: number, input: KeywordScenePlan, dryRun = true) {
  const project = await store.get(projectId);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed before keyword assembly.", 409);
  const voice = project.timeline.clips.find(clip => clip.id === input.voiceClipId);
  if (!project.assets.some(asset => asset.id === voice?.assetId && asset.hasAudio)) throw new KitError("MISSING_ASSET", "Import the actual narration audio or video before keyword assembly.");
  const plan = buildKeywordScenes(project.timeline, input);
  for (const op of plan.operations) if (op.type === "add_clip" && op.clip.motion?.mediaAssetId && !project.assets.some(a => a.id === op.clip.motion!.mediaAssetId && a.kind !== "audio")) throw new KitError("MISSING_ASSET", `Import scene image/video ${op.clip.motion.mediaAssetId} before building.`);
  return { projectId, revision, dryRun, ...plan, ...(dryRun ? {} : { project: store.view(await store.edit(projectId, revision, plan.operations)) }) };
}
