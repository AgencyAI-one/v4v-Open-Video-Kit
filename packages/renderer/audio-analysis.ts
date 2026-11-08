import { type EditorMedia, type Timeline, timelineSchema, timelineDuration } from "../core/schema.js";
import { proposeSilenceCuts, silenceOptionsSchema, type SilenceMeasurement, type SilenceOptions } from "../core/silence.js";
import { planAudioDucking, compareVoiceMusic, duckingOptionsSchema, duckingSelectionSchema, type AudioLevels, type DuckingOptions, type DuckingSelection, type AudioDuckingProposal } from "../core/ducking.js";
import { applyEditorOperations } from "../core/operations.js";
import { EditorResources, mixEditorAudio } from "./render.js";
import type { MediaResolver } from "./media-resolver.js";
type Options = { resolver?: MediaResolver; signal?: AbortSignal; onProgress?: (value: number) => void };
const yieldFrame = () => new Promise(resolve => setTimeout(resolve, 0));
/** Per-channel RMS/peak: anti-phase stereo must never be mistaken for silence. */
export function bufferLevels(buffer: AudioBuffer) {
  const rms: number[] = [], peak: number[] = [], hop = Math.round(buffer.sampleRate * .02);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  for (let start = 0; start < buffer.length; start += hop) {
    const end = Math.min(buffer.length, start + hop); let energy = 0, maximum = 0;
    for (const channel of channels) {
      let sum = 0;
      for (let i = start; i < end; i++) { const value = channel[i]; if (!Number.isFinite(value)) throw new Error("Invalid audio sample."); sum += value * value; maximum = Math.max(maximum, Math.abs(value)); }
      energy = Math.max(energy, sum / (end - start));
    }
    rms.push(Math.sqrt(energy)); peak.push(maximum);
  }
  return { rms, peak, windowSeconds: .02, duration: buffer.duration };
}
export async function measureBrowserAudio(resources: EditorResources, assetId: string, sourceStart: number, sourceDuration: number, thresholdDbfs = -40, options: Options = {}): Promise<SilenceMeasurement> {
  if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceDuration) || sourceStart < 0 || sourceDuration <= 0 || sourceDuration > 7200) throw new Error("Invalid audio analysis range.");
  const resource = await resources.get(assetId);
  if (sourceStart + sourceDuration > resource.duration + .06) throw new Error("Clip extends beyond the audio source.");
  const quietRanges: { start: number; end: number }[] = [];
  let peak = 0, energy = 0, analyzed = 0, audibleSeconds = 0, channels = 0, sampleRate = 0;
  const threshold = 10 ** (thresholdDbfs / 20), guard = 10 ** ((thresholdDbfs + 6) / 20);
  for (let offset = 0; offset < sourceDuration - 1e-8; offset += 4) {
    options.signal?.throwIfAborted();
    const length = Math.min(4, sourceDuration - offset), buffer = await resources.audio(assetId, { start: sourceStart + offset, end: sourceStart + offset + length });
    if (!buffer) throw new Error("The selected source has no decodable audio.");
    const levels = bufferLevels(buffer); channels = buffer.numberOfChannels; sampleRate = buffer.sampleRate;
    for (let i = 0; i < levels.rms.length; i++) {
      const start = offset + i * .02, end = Math.min(offset + length, start + .02), seconds = Math.max(0, end - start);
      peak = Math.max(peak, levels.peak[i]); energy += levels.rms[i] ** 2 * seconds; analyzed += seconds;
      if (levels.rms[i] <= threshold && levels.peak[i] <= guard) {
        const last = quietRanges.at(-1);
        if (last && Math.abs(last.end - start) < 1e-6) last.end = end; else quietRanges.push({ start, end });
        if (quietRanges.length > 20000) throw new Error("Too many alternating quiet intervals. Select a shorter clip.");
      } else audibleSeconds += seconds;
    }
    options.onProgress?.((offset + length) / sourceDuration); await yieldFrame();
  }
  const db = (value: number) => value ? 20 * Math.log10(value) : null;
  return { sourceStart, sourceDuration, analyzedDuration: analyzed, sampleRate, channels, windowSeconds: .02, thresholdDbfs, peakGuardDbfs: thresholdDbfs + 6, peakDbfs: db(peak), rmsDbfs: db(Math.sqrt(energy / analyzed)), quietRanges, audibleSeconds };
}
export async function inspectBrowserSilence(raw: Timeline, media: EditorMedia[], clipId: string, rawOptions: Partial<SilenceOptions> = {}, options: Options = {}) {
  const timeline = timelineSchema.parse(raw), settings = silenceOptionsSchema.parse(rawOptions), clip = timeline.clips.find(c => c.id === clipId), id = clip?.assetId || clip?.shot?.resultAssetId;
  if (!clip || !id || !["audio", "video", "shot"].includes(clip.kind)) throw new Error("Select an audio or video clip.");
  const resources = new EditorResources(media, options.resolver);
  try { return proposeSilenceCuts(timeline, clipId, await measureBrowserAudio(resources, id, clip.trimStart, clip.duration * clip.speed, settings.thresholdDbfs, options), settings); }
  finally { resources.dispose(); }
}
export async function inspectBrowserDucking(raw: Timeline, media: EditorMedia[], rawSelection: DuckingSelection, rawOptions: Partial<DuckingOptions> = {}, options: Options = {}): Promise<AudioDuckingProposal> {
  const timeline = timelineSchema.parse(raw), selection = duckingSelectionSchema.parse(rawSelection), settings = duckingOptionsSchema.parse(rawOptions), duration = timelineDuration(timeline), resources = new EditorResources(media, options.resolver);
  try {
    for (const id of [...selection.voiceClipIds, ...selection.musicClipIds]) {
      const clip = timeline.clips.find(c => c.id === id), track = timeline.tracks.find(t => t.id === clip?.trackId), assetId = clip?.assetId || clip?.shot?.resultAssetId;
      if (!clip || !assetId || !["audio", "video", "shot"].includes(clip.kind) || clip.volume <= 0 || !track || track.hidden || track.muted || !(await (await resources.get(assetId)).input?.getPrimaryAudioTrack())) throw new Error("Select audible voice and music clips.");
    }
    const measure = async (source: Timeline, ids: string[], reset: boolean, stage: number): Promise<AudioLevels> => {
      const clips = structuredClone(source.clips.filter(c => ids.includes(c.id)));
      if (reset) for (const clip of clips) delete clip.audioEnvelope;
      const stem = { ...source, clips }, rms: number[] = [], peak: number[] = [];
      for (let start = 0; start < duration; start += 4) {
        options.signal?.throwIfAborted(); const end = Math.min(duration, start + 4);
        const buffer = await mixEditorAudio(stem, resources, { start, end });
        const levels = buffer ? bufferLevels(buffer) : { rms: Array(Math.ceil((end - start) / .02)).fill(0), peak: Array(Math.ceil((end - start) / .02)).fill(0) };
        rms.push(...levels.rms); peak.push(...levels.peak); options.onProgress?.((stage + end / duration) / 3); await yieldFrame();
      }
      return { rms, peak, duration, windowSeconds: .02 };
    };
    const voice = await measure(timeline, selection.voiceClipIds, false, 0), music = await measure(timeline, selection.musicClipIds, true, 1), plan = planAudioDucking(timeline, voice, music, selection.musicClipIds, settings);
    const proposed = applyEditorOperations(timeline, plan.operations), afterMusic = await measure(proposed, selection.musicClipIds, false, 2), after = compareVoiceMusic(voice, afterMusic, settings.thresholdDbfs);
    const bytes = new TextEncoder().encode(JSON.stringify(timeline));
    const timelineHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), n => n.toString(16).padStart(2, "0")).join("");
    return { timelineHash, ...selection, duration, applicable: plan.operations.length > 0, reason: "Review the measured automation and listen before applying at the same revision.", ...plan, after, targetMet: after.marginDb === null ? after.musicRmsDbfs === null : after.marginDb >= settings.targetMarginDb - 1, requiresListening: true };
  } finally { resources.dispose(); }
}
