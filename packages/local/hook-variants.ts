import { z } from "zod";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, copyFile, rm, mkdtemp, stat } from "node:fs/promises";
import path from "node:path";
import { hookVariantsInputSchema, planHookVariants, assertSharedHookBody, type HookVariantsInput } from "../core/hook-variants.js";
import { timelineSchema } from "../core/schema.js";
import { ProjectStore, renderSnapshotSchema, assetSchema } from "./project-store.js";
import { atomicWrite, hashBytes, jsonBytes, readJson, inside, safeId, fileLock } from "./files.js";
import { renderSnapshotVideoRange, type RenderOptions } from "./render.js";
import { audibleClips, mixAudio, ffmpegPath, measureLoudness, type AudioSource } from "./audio.js";
import { probeMedia } from "./probe.js";
import { runProcess } from "./process.js";
import { KitError } from "./errors.js";
import { createRenderBudget } from "./render-budget.js";

export const hookBatchSchema = z.object({
  format: z.literal("v4v-hook-batch"), version: z.literal(1), id: z.string(), requestHash: z.string(), createdAt: z.string().datetime(),
  source: renderSnapshotSchema, media: z.array(assetSchema).max(2000), openingFrames: z.number().int().positive(), totalFrames: z.number().int().positive(),
  variants: z.array(z.object({ hookId: z.string(), title: z.string(), projectId: z.string(), openingClipId: z.string(), timeline: timelineSchema, snapshot: renderSnapshotSchema.optional() }).strict()).length(3),
  audio: z.string(), warnings: z.array(z.string()),
}).strict();
export type HookBatch = z.infer<typeof hookBatchSchema>;
async function batchFile(store: ProjectStore, id: string) { await store.init(); return inside(store.root, `hook-batches/${safeId(id)}.json`); }
export async function getHookBatch(store: ProjectStore, id: string) {
  let batch: HookBatch;
  try { batch = hookBatchSchema.parse(await readJson(await batchFile(store, id))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Hook batch not found.", 404); throw error; }
  if (batch.id !== id) throw new KitError("INVALID_INPUT", "Hook batch ID does not match its file.");
  return batch;
}

/** Retryable creation of three editable projects. The source project is never mutated. */
export async function buildHookVariants(store: ProjectStore, projectId: string, revision: number, batchId: string, raw: HookVariantsInput, dryRun = true) {
  const input = hookVariantsInputSchema.parse(raw), requestHash = hashBytes(jsonBytes({ projectId, revision, input }));
  const file = await batchFile(store, batchId);
  if (dryRun) {
    const project = await store.get(projectId);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Read the current project before creating variants.", 409);
    return { dryRun: true as const, projectId, revision, batchId, ...planHookVariants(project.timeline, input, project.assets) };
  }
  return fileLock(`${file}.lock`, async () => {
    let batch: HookBatch;
    try { batch = await getHookBatch(store, batchId); if (batch.requestHash !== requestHash) throw new KitError("CONFLICT", "This batch ID belongs to another request.", 409); }
    catch (error) {
      if (!(error instanceof KitError && error.code === "NOT_FOUND")) throw error;
      const project = await store.get(projectId), source = await store.snapshot(projectId, revision);
      if (project.revision !== revision) throw new KitError("CONFLICT", "Read the current project before creating variants.", 409);
      const plan = planHookVariants(source.timeline, input, project.assets);
      batch = hookBatchSchema.parse({ format: "v4v-hook-batch", version: 1, id: batchId, requestHash, createdAt: new Date().toISOString(), source, media: project.assets,
        openingFrames: plan.openingFrames, totalFrames: plan.totalFrames, variants: plan.variants.map(v => ({ ...v, projectId: randomUUID() })), audio: plan.audio, warnings: plan.warnings });
      await atomicWrite(file, jsonBytes(batch));
    }
    if (batch.variants.every(v => v.snapshot)) return { dryRun: false as const, batch };
    const assets = await Promise.all(batch.media.map(async asset => ({ asset, file: await store.assetPath({ ...batch.source, assets: batch.media }, asset.id, true) })));
    for (const variant of batch.variants) {
      if (variant.snapshot) continue;
      let existing;
      try { existing = await store.get(variant.projectId); }
      catch (error) { if (!(error instanceof KitError && error.code === "NOT_FOUND")) throw error; }
      if (existing) {
        if (existing.revision !== 1 || hashBytes(jsonBytes(existing.timeline)) !== hashBytes(jsonBytes(variant.timeline))) throw new KitError("CONFLICT", "A partially created variant was edited. Preserve it and use a new batch ID.", 409);
      } else await store.create(variant.timeline, variant.projectId, assets);
      variant.snapshot = await store.snapshot(variant.projectId, 1);
      await atomicWrite(file, jsonBytes(batch));
    }
    return { dryRun: false as const, batch };
  });
}

/** One body encode and three opening encodes, then lossless video stream concatenation. */
export async function renderHookBatch(store: ProjectStore, batchId: string, directory: string, options: Pick<RenderOptions, "signal" | "onProgress" | "normalizeAudio"> = {}) {
  const batch = await getHookBatch(store, batchId), source = batch.source, fps = source.timeline.fps;
  if (batch.variants.some(v => !v.snapshot)) throw new KitError("CONFLICT", "Finish building all variants before rendering.", 409);
  for (const variant of batch.variants) assertSharedHookBody(source.timeline, variant.snapshot!.timeline, variant.openingClipId, batch.openingFrames);
  await mkdir(path.dirname(directory), { recursive: true });
  const temporary = await mkdtemp(path.join(path.dirname(directory), ".v4v-hooks-"));
  const budget = createRenderBudget(batch.totalFrames + 2 * batch.openingFrames, undefined, options.signal), signal = budget.signal;
  try {
    const sources = new Map<string, AudioSource>();
    for (const clip of audibleClips(source.timeline)) {
      const id = (clip.assetId || clip.shot?.resultAssetId)!;
      if (!sources.has(id)) { const file = await store.assetPath(source, id, true), probe = await probeMedia(file); sources.set(id, { path: file, hasAudio: probe.hasAudio, duration: probe.duration }); }
    }
    const audio = await mixAudio(source.timeline, sources, temporary, { signal, normalize: options.normalizeAudio });
    const body = path.join(temporary, "body.mp4");
    const bodyReport = await renderSnapshotVideoRange(store, source, body, batch.openingFrames, batch.totalFrames, { signal, onProgress: p => options.onProgress?.({ ...p, stage: "rendering_shared_body" }) });
    const bodySha256 = hashBytes(await readFile(body)), outputs = [];
    // Encode the identical full audio once as well. Packet copies preserve it across all variants.
    const encodedAudio = audio ? path.join(temporary, "audio.m4a") : undefined;
    if (audio) await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", audio, "-map_metadata", "-1", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-af", "apad", "-t", String(batch.totalFrames / fps), encodedAudio!], { signal });
    for (const [index, variant] of batch.variants.entries()) {
      const opening = path.join(temporary, `opening-${index}.mp4`), output = path.join(temporary, `variant-${index + 1}.mp4`);
      const openingReport = await renderSnapshotVideoRange(store, variant.snapshot!, opening, 0, batch.openingFrames, { signal, onProgress: p => options.onProgress?.({ ...p, stage: `rendering_hook_${index + 1}` }) });
      const list = path.join(temporary, `concat-${index}.txt`);
      // Fixed relative basenames avoid FFmpeg concat quoting and path injection.
      await atomicWrite(list, Buffer.from(`file 'opening-${index}.mp4'\nfile 'body.mp4'\n`));
      await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "concat", "-safe", "1", "-i", list, ...(encodedAudio ? ["-i", encodedAudio, "-map", "0:v:0", "-map", "1:a:0"] : ["-map", "0:v:0"]), "-map_metadata", "-1", "-c", "copy", "-movflags", "+faststart", output], { signal, timeout: 600000 });
      const poster = path.join(temporary, `variant-${index + 1}.png`);
      await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-ss", String(Math.min(.8, batch.openingFrames / fps - 1 / fps)), "-i", output, "-vf", "scale=320:-2", "-frames:v", "1", "-threads", "1", poster], { signal });
      const probe = await probeMedia(output), loudness = encodedAudio ? await measureLoudness(output, signal) : undefined;
      if (Math.abs(probe.duration - batch.totalFrames / fps) > 1 / fps + .02) throw new KitError("RENDER_FAILED", "The concatenated variant has an incorrect duration.");
      if (options.normalizeAudio !== false && loudness && !loudness.silent && !(loudness.integratedLufs !== null && Math.abs(loudness.integratedLufs + 14) <= 1 && loudness.truePeakDbtp !== null && loudness.truePeakDbtp <= -1)) throw new KitError("RENDER_FAILED", "Hook audio did not meet the social loudness profile.");
      outputs.push({ hookId: variant.hookId, projectId: variant.projectId, revision: variant.snapshot!.revision, snapshotId: variant.snapshot!.id, file: path.join(path.resolve(directory), path.basename(output)), poster: path.join(path.resolve(directory), path.basename(poster)), posterSha256: hashBytes(await readFile(poster)), frames: batch.totalFrames, duration: probe.duration, hasAudio: probe.hasAudio, loudness, sha256: hashBytes(await readFile(output)), bytes: (await stat(output)).size, opening: openingReport });
    }
    const report = { batchId, sourceProjectId: source.projectId, sourceRevision: source.revision, sourceSnapshotId: source.id, body: { ...bodyReport, sha256: bodySha256, renderCount: 1, reusedBy: outputs.length }, outputs, audio: batch.audio };
    // Publish only a complete set. Unique job directories make partial failures retryable.
    await mkdir(directory, { recursive: false });
    try {
      for (const [index, output] of outputs.entries()) {
        await copyFile(path.join(temporary, `variant-${index + 1}.mp4`), output.file);
        await copyFile(path.join(temporary, `variant-${index + 1}.png`), output.poster);
      }
      await atomicWrite(path.join(directory, "report.json"), jsonBytes(report));
      await atomicWrite(path.join(directory, "batch.json"), jsonBytes(batch));
    } catch (error) { await rm(directory, { recursive: true, force: true }); throw error; }
    options.onProgress?.({ stage: "completed", progress: 1 }); return report;
  } catch (error) { if (signal.aborted) throw budget.error(); throw error; }
  finally { budget.dispose(); await rm(temporary, { recursive: true, force: true }); }
}
