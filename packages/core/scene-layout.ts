import { z } from "zod";
import { resolveSafeArea } from "./safe-area.js";
import type { EditorClip, Timeline } from "./schema.js";

const inset = z.number().finite().min(0).max(.95);
/** Explicit content geometry, independent of the project's non-rendering review guide. */
export const sceneLayoutSchema = z.object({
  version: z.literal(1),
  insets: z.object({ left: inset, right: inset, top: inset, bottom: inset }).strict().superRefine((area, ctx) => {
    if (area.left + area.right > .95 || area.top + area.bottom > .95) ctx.addIssue({ code: "custom", message: "A scene content area must retain at least 5% of each dimension." });
  }),
  minFontSize: z.number().finite().min(12).max(120),
}).strict();
export type SceneLayout = z.infer<typeof sceneLayoutSchema>;

export function resolveSceneLayout(clip: Pick<EditorClip, "motion"> & { scale?: number }, timeline: Pick<Timeline, "width" | "height">, width: number, height: number) {
  const layout = clip.motion?.layout;
  if (!layout) return { left: 0, top: 0, width, height, minFontSize: 0 };
  return { left: width * layout.insets.left, top: height * layout.insets.top, width: width * (1 - layout.insets.left - layout.insets.right), height: height * (1 - layout.insets.top - layout.insets.bottom), minFontSize: layout.minFontSize * Math.min(timeline.width, timeline.height) / 1080 / (clip.scale ?? 1) };
}

/** Plan only; the renderer must measure the resulting text before this is accepted. */
export function planSceneLayout(timeline: Timeline, clipId: string): SceneLayout {
  const clip = timeline.clips.find(c => c.id === clipId);
  if (!clip?.motion || clip.kind !== "motion") throw new Error("Select a motion or HTML scene.");
  if (timeline.tracks.find(t => t.id === clip.trackId)?.locked) throw new Error("Unlock this scene's layer before proposing a layout.");
  if (clip.rotation || clip.animations?.some(a => ["x", "y", "width", "height", "rotation", "scale"].includes(a.property))) throw new Error("Automatic scene layout supports static geometry. Adjust moving or rotated scenes manually and inspect their frames.");
  const profile = resolveSafeArea(timeline);
  if (!profile.aspectMatches) throw new Error("Select a safe-area profile matching the canvas before fitting a scene.");
  const { width, height, x: left, y: top } = clip;
  return sceneLayoutSchema.parse({ version: 1, minFontSize: profile.minFontSize, insets: {
    left: Math.max(0, (profile.safeArea.left - left) / width), right: Math.max(0, (left + width - (1 - profile.safeArea.right)) / width),
    top: Math.max(0, (profile.safeArea.top - top) / height), bottom: Math.max(0, (top + height - (1 - profile.safeArea.bottom)) / height),
  } });
}
