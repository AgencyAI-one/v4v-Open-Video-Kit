import { z } from "zod";
import { editorialCropWarnings } from "./editorial-photo.js";
import { librarySceneAssetIds, libraryScenePropsSchema } from "./library-scene-props.js";
import { libraryRecipe, reviewedSource, getLibraryReference } from "./reviewed-libraries.js";
import { clipSchema, trackSchema, type Timeline } from "./schema.js";
import { editorOperationSchema } from "./operations.js";

export const libraryScenePlanSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9:_-]{1,80}$/), start: z.number().finite().min(0).max(7200), duration: z.number().finite().min(.1).max(600),
  placement: z.enum(["full", "upper-right", "lower-left", "lower-third"]).default("full"),
  props: libraryScenePropsSchema,
  voiceClipId: z.string().min(1).max(100).optional(),
  referenceId: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
}).strict();
export function isLibraryLandscapeOnly(id: unknown) {
  const recipe = typeof id === "string" ? libraryRecipe(id) : undefined;
  return Boolean(recipe && "requiredAspect" in recipe);
}
export function isLibraryLandscape(width: number, height: number) {
  return Math.abs(width * 9 - height * 16) <= 16;
}
export function planLibraryScene(timeline: Timeline, raw: z.input<typeof libraryScenePlanSchema>, media: { id: string; kind: string; duration?: number; width?: number; height?: number }[]) {
  const input = libraryScenePlanSchema.parse(raw), recipe = libraryRecipe(input.props.recipeId)!;
  if (isLibraryLandscapeOnly(recipe.id) && !isLibraryLandscape(timeline.width, timeline.height)) {
    throw new z.ZodError([{ code: "custom", path: ["props", "recipeId"], message: `${recipe.id} requires a 16:9 canvas. Choose a different scene for ${timeline.width}×${timeline.height}.` }]);
  }
  const reference = input.referenceId ? getLibraryReference(input.referenceId) : undefined;
  if (timeline.clips.some(clip => clip.id === input.id)) throw new Error("This scene ID already exists; edit it at the current revision.");
  if (input.start + input.duration > 7200) throw new Error("Keep the scene within the timeline limit.");
  const editorial = input.props.editorial;
  if (editorial) {
    const voice = timeline.clips.find(clip => clip.id === input.voiceClipId);
    for (const key of ["marks", "dimensions", "windows", "icons"] as const) {
      for (const entry of editorial[key]) {
        if (entry.wordIndex !== undefined) {
          const word = voice?.wordTimings[entry.wordIndex];
          if (!voice || !["audio", "video"].includes(voice.kind) || !word || word.end <= word.start || word.start < voice.trimStart || word.start >= voice.trimStart + voice.duration * voice.speed) {
            throw new Error("Use an existing retained narration word and supply voiceClipId.");
          }
          const time = voice.start + (word.start - voice.trimStart) / voice.speed - input.start;
          entry.at = Math.abs(time) < 1e-8 ? 0 : time;
          delete entry.wordIndex;
        }
        if (entry.at !== undefined && (entry.at < 0 || entry.at >= input.duration)) throw new Error("An editorial cue must fall inside the planned scene.");
      }
    }
  }
  const ids = librarySceneAssetIds(input.props), visualIds = new Set(media.filter(item => item.kind === "image" || item.kind === "video").map(item => item.id));
  if (ids.some(id => !visualIds.has(id))) throw new Error("Use actual image/video IDs from this project. Paths, URLs and other accounts' files are not accepted.");
  if (input.props.assetIds.length < recipe.minMedia || input.props.assetIds.length > recipe.maxMedia) throw new Error(`${recipe.name} needs ${recipe.minMedia}–${recipe.maxMedia} owned media files.`);
  for (const id of ids) {
    const file = media.find(item => item.id === id)!;
    if (file.kind === "video" && file.duration && input.duration > file.duration + .05) throw new Error("A scene cannot exceed the actual video source duration. Use a shorter scene or an image.");
  }
  if (!["aurora-background", "kinetic-particles", "living-painting"].includes(recipe.id) && !input.props.title.trim() && !input.props.items.length && !ids.length && !input.props.nodes.length && !editorial?.icons.length) throw new Error("Supply your content; this does not insert a demonstration film.");
  const trackId = "reviewed-graphics", track = timeline.tracks.find(item => item.id === trackId);
  if (track?.hidden || track?.locked) throw new Error("Unlock the reviewed graphics track or choose a visible project.");
  const operations: z.infer<typeof editorOperationSchema>[] = track ? [] : [{ type: "add_track", track: trackSchema.parse({ id: trackId, name: "Creative libraries", kind: "visual" }) }];
  const box = input.placement === "full" ? { x: 0, y: 0, width: 1, height: 1 } : input.placement === "lower-third" ? { x: .06, y: .68, width: .88, height: .25 } : { x: input.placement === "upper-right" ? .56 : .06, y: input.placement === "upper-right" ? .08 : .52, width: .38, height: .38 };
  const clip = clipSchema.parse({ id: input.id, trackId, kind: "motion", name: input.props.title || recipe.name, start: input.start, duration: input.duration, ...box,
    motion: { blockId: "library", seed: 7, props: input.props }, volume: 0 });
  operations.push({ type: "add_clip", clip });
  const warnings = editorialCropWarnings(timeline, clip, input.props, media.find(item => item.id === input.props.assetIds[0]));
  return { recipe, warnings, source: reviewedSource(recipe.sourceId), ...(reference ? { reference } : {}), operations, preserves: ["existing clips and their timing", "source audio", "manual edits", "existing spending approval"], guide: "v4v://reviewed-libraries" };
}
