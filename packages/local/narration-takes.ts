import { z } from "zod";
import { clipSchema, editorMaxSeconds, newId, timelineSchema } from "../core/schema.js";
import { KitError } from "./errors.js";
import type { ProjectStore } from "./project-store.js";
import { measureQuietAudio } from "./silence.js";

export const narrationTakeOptionsSchema = z.object({
  startSeconds: z.number().min(0).max(3600).default(.5),
  trimEdges: z.object({
    thresholdDbfs: z.number().min(-38).max(-27).default(-32),
    minSilenceSeconds: z.number().min(.13).max(.22).default(.16),
  }).strict().optional(),
}).strict();

export async function appendNarrationTakes(
  store: ProjectStore, id: string, revision: number, assetIds: string[], trackId: string,
  gap: number, raw: z.input<typeof narrationTakeOptionsSchema>, signal?: AbortSignal,
) {
  const options = narrationTakeOptionsSchema.parse(raw), project = await store.get(id);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Read the current project revision.", 409);
  const track = project.timeline.tracks.find(t => t.id === trackId && t.kind === "audio" && !t.locked);
  if (!track) throw new KitError("INVALID_INPUT", "Choose an unlocked audio layer.");
  const existingEnd = Math.max(0, ...project.timeline.clips.filter(clip => clip.trackId === trackId).map(clip => clip.start + clip.duration));
  let start = existingEnd ? existingEnd + gap : options.startSeconds;
  const measured = new Map<string, { trimStart: number; duration: number }>();
  const clips = [];
  for (const assetId of assetIds) {
    const asset = project.assets.find(item => item.id === assetId);
    if (!asset || asset.kind !== "audio" || !asset.hasAudio || !asset.duration) throw new KitError("INVALID_INPUT", "Use owned audio takes with known durations.");
    let range = measured.get(assetId);
    if (!range) {
      const trim = options.trimEdges;
      const measurement = trim && await measureQuietAudio(await store.assetPath(project, assetId, true), 0, asset.duration, trim.thresholdDbfs, signal);
      if (measurement && !measurement.audibleSeconds) throw new KitError("INVALID_INPUT", `The take "${asset.name}" has no detected speech-range audio.`);
      const first = measurement && measurement.quietRanges[0];
      const last = measurement && measurement.quietRanges.at(-1);
      const trimStart = trim && first && first.start <= .001 && first.end >= trim.minSilenceSeconds ? first.end : 0;
      const end = trim && last && measurement && last.end >= measurement.analyzedDuration - .001 && last.end - last.start >= trim.minSilenceSeconds ? last.start : asset.duration;
      range = { trimStart, duration: end - trimStart };
      measured.set(assetId, range);
    }
    if (range.duration < .04 || start + range.duration > editorMaxSeconds(project.timeline) + .000001) throw new KitError("INVALID_INPUT", "The retained take is too short or the assembly exceeds the project limit.");
    clips.push(clipSchema.parse({ id: newId(), kind: "audio", trackId, assetId, name: asset.name, start, sourceDuration: asset.duration, ...range }));
    start += range.duration + gap;
  }
  signal?.throwIfAborted();
  const timeline = timelineSchema.parse({ ...project.timeline, clips: [...project.timeline.clips, ...clips] });
  return store.view(await store.update(id, revision, timeline));
}
