import { z } from "zod";
import { audioEnvelopePoints, audioEnvelopeSchema, type AudioEnvelope } from "./audio-envelope.js";
import { timelineDuration, type Timeline } from "./schema.js";
import type { TimeRange } from "./time-removal.js";

const clipIds = (max: number) => z.array(z.string().min(1).max(100)).min(1).max(max).refine(ids => new Set(ids).size === ids.length, "Clip IDs must be unique.");
export const duckingSelectionSchema = z.object({ voiceClipIds: clipIds(500), musicClipIds: clipIds(20) }).strict().refine(s => !s.voiceClipIds.some(id => s.musicClipIds.includes(id)), "Voice and music selections must be different clips.");
export type DuckingSelection = z.infer<typeof duckingSelectionSchema>;

export const duckingOptionsSchema = z.object({
  thresholdDbfs: z.number().finite().min(-70).max(-20).default(-40),
  targetMarginDb: z.number().finite().min(3).max(30).default(12),
  minimumReductionDb: z.number().finite().min(0).max(24).default(0),
  maximumReductionDb: z.number().finite().min(3).max(48).default(30),
  attack: z.number().finite().min(.02).max(1).default(.12),
  hold: z.number().finite().min(0).max(2).default(.2),
  release: z.number().finite().min(.04).max(2).default(.3),
}).strict().refine(o => o.minimumReductionDb <= o.maximumReductionDb, "Minimum reduction cannot exceed maximum reduction.");
export type DuckingOptions = z.infer<typeof duckingOptionsSchema>;
export type AudioLevels = { rms: ArrayLike<number>; peak: ArrayLike<number>; windowSeconds: number; duration: number };
export type DuckingInterval = TimeRange & { reductionDb: number; voiceRmsDbfs: number | null; musicRmsDbfs: number | null; marginBeforeDb: number | null; capped: boolean };
export const levelDb = (gain: number) => gain > 0 ? 20 * Math.log10(gain) : null;

/** Level comparison uses only actually active voice windows; it does not certify intelligibility. */
export function compareVoiceMusic(voice: AudioLevels, music: AudioLevels, thresholdDbfs: number, range: TimeRange = { start: 0, end: voice.duration }) {
  if (voice.rms.length !== music.rms.length || voice.windowSeconds !== music.windowSeconds) throw new Error("Audio measurement windows do not align.");
  const threshold = 10 ** (thresholdDbfs / 20), peakGuard = threshold * 10 ** (6 / 20);
  let voiceEnergy = 0, musicEnergy = 0, windows = 0, activeSeconds = 0;
  for (let i = Math.max(0, Math.ceil(range.start / voice.windowSeconds - 1e-8)); i < Math.min(voice.rms.length, Math.ceil(range.end / voice.windowSeconds - 1e-8)); i++) {
    if (voice.rms[i] <= threshold && voice.peak[i] <= peakGuard) continue;
    const seconds = Math.min(range.end, voice.duration, (i + 1) * voice.windowSeconds) - Math.max(range.start, i * voice.windowSeconds);
    voiceEnergy += voice.rms[i] ** 2 * seconds; musicEnergy += music.rms[i] ** 2 * seconds; windows++; activeSeconds += seconds;
  }
  const voiceRms = activeSeconds ? Math.sqrt(voiceEnergy / activeSeconds) : 0, musicRms = activeSeconds ? Math.sqrt(musicEnergy / activeSeconds) : 0;
  return { windows, activeSeconds, voiceRmsDbfs: levelDb(voiceRms), musicRmsDbfs: levelDb(musicRms), marginDb: voiceRms > 0 && musicRms > 0 ? 20 * Math.log10(voiceRms / musicRms) : null };
}

export function planAudioDucking(timeline: Timeline, voice: AudioLevels, music: AudioLevels, musicClipIds: string[], rawOptions: Partial<DuckingOptions> = {}) {
  const options = duckingOptionsSchema.parse(rawOptions), duration = timelineDuration(timeline);
  const threshold = 10 ** (options.thresholdDbfs / 20), peakGuard = threshold * 10 ** (6 / 20), raw: TimeRange[] = [];
  for (let i = 0; i < voice.rms.length; i++) if (voice.rms[i] > threshold || voice.peak[i] > peakGuard) {
    const start = i * voice.windowSeconds, end = Math.min(duration, (i + 1) * voice.windowSeconds), last = raw.at(-1);
    if (last && Math.abs(last.end - start) < 1e-7) last.end = end;
    else raw.push({ start, end });
  }
  const ranges: TimeRange[] = [];
  for (const range of raw.filter(r => r.end - r.start >= .06 - 1e-8)) {
    const last = ranges.at(-1);
    if (last && range.start - options.attack <= last.end + options.hold + options.release) last.end = range.end;
    else ranges.push({ ...range });
  }
  if (!ranges.length) throw new Error("No sustained voice activity was measured. Check the selected voice, its volume and the detection threshold.");
  if (ranges.length > 400) throw new Error("More than 400 voice phrases were detected. Choose shorter clips or increase the hold/release time.");
  const comparison = compareVoiceMusic(voice, music, options.thresholdDbfs), intervals: DuckingInterval[] = ranges.map(range => {
    const levels = compareVoiceMusic(voice, music, options.thresholdDbfs, range), required = levels.marginDb === null ? 0 : Math.max(options.minimumReductionDb, options.targetMarginDb - levels.marginDb, 0);
    return { ...range, reductionDb: Math.min(options.maximumReductionDb, required), voiceRmsDbfs: levels.voiceRmsDbfs, musicRmsDbfs: levels.musicRmsDbfs, marginBeforeDb: levels.marginDb, capped: required > options.maximumReductionDb };
  });
  const points: AudioEnvelope["points"] = [{ time: 0, gain: 1 }];
  const point = (time: number, gain: number) => {
    time = Math.max(0, Math.min(duration, time)); const last = points.at(-1)!;
    if (Math.abs(last.time - time) < 1e-8) { last.time = time; last.gain = gain; }
    else points.push({ time, gain });
  };
  for (const range of intervals) {
    const gain = 10 ** (-range.reductionDb / 20), releaseStart = Math.min(duration, range.end + options.hold), releaseEnd = Math.min(duration, releaseStart + options.release);
    point(range.start - options.attack, 1); point(range.start, gain); point(releaseStart, gain);
    if (releaseEnd > releaseStart) point(releaseEnd, 1);
  }
  point(duration, points.at(-1)!.gain);
  const global = audioEnvelopeSchema.parse({ version: 1, sourceDuration: duration, timeOffset: 0, purpose: "ducking", points });
  const operations: Array<{ type: "set_audio_envelope"; clipId: string; envelope: AudioEnvelope | null }> = [];
  for (const clipId of musicClipIds) {
    const clip = timeline.clips.find(c => c.id === clipId); if (!clip || !["audio", "video", "shot"].includes(clip.kind)) throw new Error("Choose existing audio/video music clips.");
    if (timeline.tracks.find(t => t.id === clip.trackId)?.locked) throw new Error("Unlock the selected music layer before applying automation.");
    const clipped = audioEnvelopePoints(global, clip.start, clip.start + clip.duration).map(p => ({ time: p.time - clip.start, gain: p.gain }));
    clipped[0].time = 0; clipped[clipped.length - 1].time = clip.duration;
    if (clipped.every(p => Math.abs(p.gain - 1) < 1e-8)) { if (clip.audioEnvelope) operations.push({ type: "set_audio_envelope", clipId, envelope: null }); }
    else {
      const envelope = audioEnvelopeSchema.parse({ version: 1, sourceDuration: clip.duration, timeOffset: 0, purpose: "ducking", points: clipped });
      if (JSON.stringify(envelope) !== JSON.stringify(clip.audioEnvelope)) operations.push({ type: "set_audio_envelope", clipId, envelope });
    }
  }
  return { options, comparison, intervals, operations, warnings: [
    "Activity and relative RMS levels do not prove speech intelligibility. Listen to the full mix before keeping the change.",
    "Saved music automation follows its clip. Recalculate after changing voice timing, volume, sources or music placement.",
    "This replaces existing automation on the selected music clips; their base volume and fades are preserved.",
    ...(intervals.some(r => r.capped) ? ["Some phrases need more attenuation than the selected maximum. Raise the voice or review a greater reduction."] : []),
  ] };
}
export type AudioDuckingProposal = ReturnType<typeof planAudioDucking> & DuckingSelection & {
  timelineHash: string; duration: number; applicable: boolean; reason: string;
  after: ReturnType<typeof compareVoiceMusic>; targetMet: boolean; requiresListening: true;
};
