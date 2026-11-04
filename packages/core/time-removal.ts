import { z } from "zod";
import { sliceAnimations } from "./animation.js";
import { sliceAudioEnvelope } from "./audio-envelope.js";
import { timelineDuration, timelineSchema, type EditorClip, type Timeline } from "./schema.js";

export const timeRangeSchema = z.object({ start: z.number().finite().nonnegative(), end: z.number().finite().positive() }).strict().refine(r => r.end > r.start, "A cut must have positive duration.");
export const removalRangesSchema = z.array(timeRangeSchema).min(1).max(200).refine(ranges => ranges.every((r, i) => !i || r.start > ranges[i - 1].end), "Cuts must be ordered, separated and non-overlapping.");
export type TimeRange = z.infer<typeof timeRangeSchema>;

/** Remove reviewed timeline intervals across ALL tracks. The caller saves atomically at its expected revision. */
export function removeTimeRanges(raw: Timeline, input: TimeRange[]) {
  const timeline = timelineSchema.parse(raw), ranges = removalRangesSchema.parse(input), end = timelineDuration(timeline);
  if (ranges.some(r => r.end > end + 1e-8 || [r.start, r.end].some(t => Math.abs(t * timeline.fps - Math.round(t * timeline.fps)) > 1e-6))) throw new Error("Cut boundaries must be timeline frames within the project.");
  const frameTime = (t: number) => Math.abs(t * timeline.fps - Math.round(t * timeline.fps)) < 1e-7 ? Math.round(t * timeline.fps) / timeline.fps : t;
  const removedSeconds = frameTime(ranges.reduce((sum, r) => sum + r.end - r.start, 0));
  if (end - removedSeconds < .04) throw new Error("Cuts would remove the entire project.");
  const mapTime = (t: number) => frameTime(t - ranges.reduce((sum, r) => sum + Math.max(0, Math.min(t, r.end) - r.start), 0));
  const affected = timeline.clips.filter(c => c.start + c.duration > ranges[0].start + 1e-8);
  const locked = affected.filter(c => timeline.tracks.find(t => t.id === c.trackId)?.locked);
  if (locked.length) throw new Error(`Ripple cuts affect locked layers: ${[...new Set(locked.map(c => timeline.tracks.find(t => t.id === c.trackId)!.name))].join(", ")}. Unlock them or review a different cut.`);
  const ids = new Set(timeline.clips.map(c => c.id)), segments = new Map<string, EditorClip[]>(), warnings = new Set<string>();
  for (const clip of timeline.clips) {
    if (ranges.some(r => clip.fadeIn > 0 && r.start < clip.start + clip.fadeIn && r.end > clip.start || clip.fadeOut > 0 && r.start < clip.start + clip.duration && r.end > clip.start + clip.duration - clip.fadeOut)) warnings.add(`Cut intersects a fade on ${clip.name}; the new cut edge has no fade. Listen and review the picture.`);
    let retained: TimeRange[] = [{ start: clip.start, end: clip.start + clip.duration }];
    for (const cut of ranges) retained = retained.flatMap(r => cut.end <= r.start || cut.start >= r.end ? [r] : [
      ...(cut.start > r.start ? [{ start: r.start, end: cut.start }] : []),
      ...(cut.end < r.end ? [{ start: cut.end, end: r.end }] : []),
    ]);
    if (retained.some(r => r.end - r.start < .04 - 1e-8)) throw new Error(`A cut leaves a fragment shorter than 40 ms on ${clip.name}. Adjust the reviewed boundaries.`);
    const timedText = clip.kind === "text" && clip.wordTimings.length > 0 && clip.wordTimings.map(w => w.text).join(" ") === clip.text.trim().replace(/\s+/g, " ");
    const parts = retained.map((r, i) => {
      const offset = r.start - clip.start, start = mapTime(r.start), duration = mapTime(r.end) - start;
      // Derive duration from the desired end, avoiding a spurious final frame from accumulated float error.
      if (offset < 1e-8 && Math.abs(duration - clip.duration) < 1e-8) return { ...clip, start, duration };
      let id = clip.id;
      if (i) { let suffix = i; do { id = `${clip.id.slice(0, 78)}-cut-${suffix++}`; } while (ids.has(id)); ids.add(id); }
      const wordTimings = clip.wordTimings.filter(w => w.end > offset && w.start < offset + duration).map(w => ({ ...w, start: Math.max(0, w.start - offset), end: Math.min(duration, w.end - offset) }));
      if (clip.wordTimings.length && !timedText) warnings.add(`Review manually edited caption wording on ${clip.name}; its timestamps are sliced but its text is preserved.`);
      return { ...clip, id, start, duration,
        trimStart: clip.trimStart + (["video", "audio", "shot"].includes(clip.kind) || clip.motion?.mediaAssetId ? offset * clip.speed : 0),
        fadeIn: offset < 1e-8 ? Math.min(clip.fadeIn, duration) : 0,
        fadeOut: Math.abs(r.end - clip.start - clip.duration) < 1e-8 ? Math.min(clip.fadeOut, duration) : 0,
        ...(clip.motion ? { motion: { ...clip.motion, timeOffset: (clip.motion.timeOffset || 0) + offset, sourceDuration: clip.motion.sourceDuration || clip.duration } } : {}),
        ...(clip.animations ? { animations: sliceAnimations(clip.animations, offset, clip.duration) } : {}),
        ...(clip.audioEnvelope ? { audioEnvelope: sliceAudioEnvelope(clip.audioEnvelope, offset) } : {}),
        wordTimings, ...(timedText ? { text: wordTimings.map(w => w.text).join(" ") } : {}),
      };
    });
    segments.set(clip.id, parts);
  }
  const removedTransitions: string[] = [];
  const transitions = timeline.transitions?.flatMap(t => {
    const from = segments.get(t.fromClipId)?.at(-1), to = segments.get(t.toClipId)?.[0];
    const oldTo = timeline.clips.find(c => c.id === t.toClipId)!;
    const intersects = ranges.some(r => r.start < oldTo.start + t.duration / 2 && r.end > oldTo.start - t.duration / 2);
    if (!from || !to || intersects || Math.abs(from.start + from.duration - to.start) > .001 || t.duration / 2 > Math.min(from.duration, to.duration)) { removedTransitions.push(t.id); return []; }
    return [{ ...t, fromClipId: from.id, toClipId: to.id }];
  });
  if (removedTransitions.length) warnings.add("Transitions intersecting cuts or lacking remaining handles are removed; review each new join.");
  const next = timelineSchema.parse({ ...timeline, clips: [...segments.values()].flat(), ...(transitions ? { transitions } : {}) });
  return { timeline: next, removedSeconds, affectedClipIds: affected.map(c => c.id), removedTransitions, warnings: [...warnings] };
}
