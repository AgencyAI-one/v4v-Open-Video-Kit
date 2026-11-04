import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { timelineSchema, timelineDuration, type Timeline } from "../core/schema.js";
import { applyEditorOperations } from "../core/operations.js";
import { duckingOptionsSchema, duckingSelectionSchema, planAudioDucking, compareVoiceMusic, type AudioLevels, type DuckingOptions, type DuckingSelection, type AudioDuckingProposal } from "../core/ducking.js";
import { mixAudio, type AudioSource } from "./audio.js";
import { measureQuietAudio } from "./silence.js";
import { hashBytes, jsonBytes } from "./files.js";
import { ProjectStore } from "./project-store.js";
import { KitError } from "./errors.js";

let active = 0;
function stemTimeline(timeline: Timeline, ids: string[], resetAutomation: boolean) {
  const clips = structuredClone(timeline.clips.filter(c => ids.includes(c.id)));
  if (resetAutomation) for (const clip of clips) delete clip.audioEnvelope;
  return timelineSchema.parse({ version: 2, title: "Audio measurement", mode: timeline.mode, width: timeline.width, height: timeline.height, fps: timeline.fps, background: timeline.background,
    tracks: timeline.tracks.filter(t => clips.some(c => c.trackId === t.id)), clips,
  });
}
async function levels(file: string, duration: number, thresholdDbfs: number, signal: AbortSignal): Promise<AudioLevels> {
  const rms: number[] = [], peak: number[] = [];
  const measured = await measureQuietAudio(file, 0, duration, thresholdDbfs, signal, w => { rms.push(w.rms); peak.push(w.peak); });
  return { rms, peak, duration, windowSeconds: measured.windowSeconds };
}
/** Measure actual voice/music stems and the proposed music stem, without saving any operation. */
export async function inspectTimelineDucking(raw: Timeline, sources: Map<string, AudioSource>, rawSelection: DuckingSelection, rawOptions: Partial<DuckingOptions> = {}, signal?: AbortSignal): Promise<AudioDuckingProposal> {
  const timeline = timelineSchema.parse(raw), selection = duckingSelectionSchema.parse(rawSelection), options = duckingOptionsSchema.parse(rawOptions), duration = timelineDuration(timeline);
  for (const id of [...selection.voiceClipIds, ...selection.musicClipIds]) {
    const clip = timeline.clips.find(c => c.id === id), track = timeline.tracks.find(t => t.id === clip?.trackId), assetId = clip?.assetId || clip?.shot?.resultAssetId;
    if (!clip || !["audio", "video", "shot"].includes(clip.kind) || !assetId || !sources.get(assetId)?.hasAudio || clip.volume <= 0 || !track || track.hidden || track.muted) throw new KitError("INVALID_INPUT", "Choose audible audio/video clips with actual source audio.");
    if (selection.musicClipIds.includes(id) && track.locked) throw new KitError("INVALID_INPUT", "Unlock the selected music layer before proposing automation.");
  }
  if (active >= 2) throw new KitError("CONFLICT", "Two music analyses are already running. Retry after one finishes.", 429);
  active++;
  let directory: string | undefined;
  const abort = signal ? AbortSignal.any([signal, AbortSignal.timeout(180000)]) : AbortSignal.timeout(180000);
  try {
    directory = await mkdtemp(path.join(tmpdir(), "ovk-ducking-"));
    const measure = async (name: string, stem: Timeline) => {
      const folder = path.join(directory!, name); await mkdir(folder);
      const file = await mixAudio(stem, sources, folder, { normalize: false, durationSeconds: duration, signal: abort });
      if (!file) throw new KitError("INVALID_INPUT", "No audio was found in the selected clips.");
      return levels(file, duration, options.thresholdDbfs, abort);
    };
    const voice = await measure("voice", stemTimeline(timeline, selection.voiceClipIds, false));
    const music = await measure("music", stemTimeline(timeline, selection.musicClipIds, true));
    let plan: ReturnType<typeof planAudioDucking>;
    try { plan = planAudioDucking(timeline, voice, music, selection.musicClipIds, options); }
    catch (error) { throw new KitError("INVALID_INPUT", error instanceof Error ? error.message : String(error), 422); }
    const proposed = plan.operations.length ? applyEditorOperations(timeline, plan.operations) : timeline;
    const afterMusic = plan.operations.length || timeline.clips.some(c => selection.musicClipIds.includes(c.id) && c.audioEnvelope) ? await measure("proposed-music", stemTimeline(proposed, selection.musicClipIds, false)) : music;
    const after = compareVoiceMusic(voice, afterMusic, options.thresholdDbfs);
    const targetMet = after.marginDb === null ? after.musicRmsDbfs === null : after.marginDb >= options.targetMarginDb - 1;
    return { timelineHash: hashBytes(jsonBytes(timeline)), ...selection, duration, applicable: plan.operations.length > 0, reason: plan.operations.length ? "Review the measured music automation and listen before applying it at the same revision." : "No change is needed; the selected music already matches the measured proposal.",
      ...plan, after, targetMet, requiresListening: true as const,
      warnings: [...plan.warnings, ...(!targetMet ? ["The measured proposed mix does not meet the selected voice/music margin. Review voice levels and attenuation before applying."] : [])] };
  } finally { try { if (directory) await rm(directory, { recursive: true, force: true }); } finally { active--; } }
}
export async function inspectProjectDucking(store: ProjectStore, id: string, revision: number, selection: DuckingSelection, options: Partial<DuckingOptions> = {}, signal?: AbortSignal) {
  selection = duckingSelectionSchema.parse(selection);
  const project = await store.get(id); if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed. Read its current revision before analyzing.", 409);
  const sources = new Map<string, AudioSource>(), sourceHashes: Record<string, string> = {};
  for (const clipId of [...selection.voiceClipIds, ...selection.musicClipIds]) {
    const clip = project.timeline.clips.find(c => c.id === clipId), assetId = clip?.assetId || clip?.shot?.resultAssetId, asset = project.assets.find(a => a.id === assetId);
    if (!assetId || !asset?.hasAudio) throw new KitError("INVALID_INPUT", "Select clips containing audio.");
    if (!sources.has(assetId)) sources.set(assetId, { path: await store.assetPath(project, assetId, true), hasAudio: asset.hasAudio, duration: asset.duration });
    sourceHashes[assetId] = asset.sha256;
  }
  const proposal = await inspectTimelineDucking(project.timeline, sources, selection, options, signal);
  if ((await store.get(id)).revision !== revision) throw new KitError("CONFLICT", "Project changed during analysis. Analyze its current revision.", 409);
  return { projectId: id, revision, sourceHashes, ...proposal };
}
