import { z } from "zod";
import { removeTimeRanges, type TimeRange } from "./time-removal.js";
import { type Timeline } from "./schema.js";

export const silenceOptionsSchema = z.object({
  thresholdDbfs: z.number().finite().min(-70).max(-20).default(-40),
  minimumSilence: z.number().finite().min(.2).max(10).default(.5),
  padding: z.number().finite().min(.04).max(1).default(.12),
}).strict();
export type SilenceOptions = z.infer<typeof silenceOptionsSchema>;
export type SilenceMeasurement = {
  sourceStart: number; sourceDuration: number; analyzedDuration: number; sampleRate: number; channels: number; windowSeconds: number;
  thresholdDbfs: number; peakGuardDbfs: number; peakDbfs: number | null; rmsDbfs: number | null;
  quietRanges: TimeRange[]; audibleSeconds: number;
};
export function proposeSilenceCuts(timeline: Timeline, clipId: string, measurement: SilenceMeasurement, rawOptions: Partial<SilenceOptions> = {}) {
  const options = silenceOptionsSchema.parse(rawOptions), clip = timeline.clips.find(c => c.id === clipId);
  if (!clip || !["audio", "video", "shot"].includes(clip.kind)) throw new Error("Select an audio or video clip.");
  if (Math.abs(measurement.sourceStart - clip.trimStart) > 1e-6 || Math.abs(measurement.sourceDuration - clip.duration * clip.speed) > 1e-6 || measurement.thresholdDbfs !== options.thresholdDbfs) throw new Error("The measurement does not match this clip and threshold. Analyze again.");
  const warnings = ["Low amplitude does not prove absence of speech. Listen before applying any cut.", "Applying cuts ripples every layer, including music, overlays and captions. Review the resulting joins."];
  const ranges: TimeRange[] = measurement.quietRanges.filter(r => (r.end - r.start) / clip.speed >= options.minimumSilence).flatMap(r => {
    // Round inward: never cut samples outside the measured quiet interval or its retained padding.
    const start = Math.ceil((clip.start + r.start / clip.speed + options.padding) * timeline.fps - 1e-8) / timeline.fps;
    const end = Math.floor((clip.start + r.end / clip.speed - options.padding) * timeline.fps + 1e-8) / timeline.fps;
    return end - start >= .04 && start - clip.start >= .04 && clip.start + clip.duration - end >= .04 ? [{ start, end }] : [];
  });
  const base = { clipId, options, measurement, ranges, warnings, requiresReview: true as const };
  const unavailable = (reason: string) => ({ ...base, applicable: false as const, reason, operations: [], removedSeconds: 0, affectedClipIds: [] as string[], removedTransitions: [] as string[] });
  if (measurement.audibleSeconds / clip.speed < .08) return unavailable("The selected source is almost entirely quiet. No automatic removal is proposed.");
  if (!ranges.length) return unavailable("No quiet intervals meet the minimum length and retained padding.");
  if (ranges.length > 200) return unavailable("More than 200 cuts were detected. Analyze shorter clips or increase the minimum silence duration.");
  try {
    const result = removeTimeRanges(timeline, ranges);
    return { ...base, applicable: true as const, reason: "Review the intervals, then explicitly apply the operation at the same project revision.",
      operations: [{ type: "remove_time_ranges" as const, ranges }], removedSeconds: result.removedSeconds, affectedClipIds: result.affectedClipIds,
      removedTransitions: result.removedTransitions, warnings: [...warnings, ...result.warnings] };
  } catch (error) { return unavailable(error instanceof Error ? error.message : String(error)); }
}
export type SilenceProposal = ReturnType<typeof proposeSilenceCuts>;
