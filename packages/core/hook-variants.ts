import { z } from "zod";
import { clipSchema, timelineSchema, timelineDuration, trackSchema, newId, type Timeline } from "./schema.js";
import { getProductHook, fillHookFormula } from "./product-hooks.js";
import { recipeRemixInputSchema, recipeSceneProps, type RecipeMedia } from "./recipe-remix.js";
import { recipePresentationSchema } from "./product-recipe.js";
import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";
import { hyperframesScene } from "./hyperframes-scenes.js";
import { videoLanguageSchema } from "./production-defaults.js";

export const hookVariantsInputSchema = z.object({
  language: videoLanguageSchema.default("en"),
  openingSeconds: z.number().min(.5).max(3).default(1.5),
  values: recipeRemixInputSchema.shape.values,
  facts: recipeRemixInputSchema.shape.facts,
  variants: z.array(z.object({
    hookId: z.string().min(1).max(80), mediaAssetId: z.string().min(1).max(100).optional(),
    mediaStart: z.number().min(0).max(86400).default(0), presentation: recipePresentationSchema.optional(),
    localized: z.object({ name: z.string().trim().min(1).max(100), formula: z.string().trim().min(1).max(500) }).strict().optional(),
  }).strict()).length(3),
}).strict();
export type HookVariantsInput = z.input<typeof hookVariantsInputSchema>;

/** Add an opaque opening layer. Original timing, transitions, motion and audio stay intact. */
export function planHookVariants(rawTimeline: Timeline, raw: HookVariantsInput, media: readonly RecipeMedia[]) {
  const timeline = timelineSchema.parse(rawTimeline), input = hookVariantsInputSchema.parse(raw);
  if (timeline.mode === "audiobook") throw new Error("Hook variants require a video project.");
  const openingFrames = Math.round(input.openingSeconds * timeline.fps), openingSeconds = openingFrames / timeline.fps;
  const totalFrames = Math.ceil(timelineDuration(timeline) * timeline.fps);
  if (totalFrames <= openingFrames) throw new Error("Keep a body after the hook; the project must be longer than the opening.");
  if (new Set(input.variants.map(v => v.hookId)).size !== 3) throw new Error("Choose three different hooks.");
  if (new Set(input.facts.map(f => f.key)).size !== input.facts.length) throw new Error("Supply one verified value per fact.");
  const variants = input.variants.map(binding => {
    const hook = getProductHook(binding.hookId), language = new Intl.Locale(input.language).language;
    if (language !== "en" && language !== "uk" && !binding.localized) throw new Error(`Supply a localized name and formula for hook ${hook.id} in ${input.language}, preserving its placeholders.`);
    const base = language === "uk" ? "uk" : "en";
    const title = fillHookFormula(hook, base, input.values, input.facts, binding.localized?.formula);
    const name = binding.localized?.name || hook.name[base];
    const asset = binding.mediaAssetId ? media.find(a => a.id === binding.mediaAssetId) : undefined;
    if (binding.mediaAssetId && (!asset || asset.kind === "audio")) throw new Error("Import your own image or video before creating hooks.");
    if (hyperframesScene(hook.firstFrame.sceneId)!.requiredMedia && !asset) throw new Error(`Hook ${hook.id} needs your product image or video.`);
    if (asset?.kind === "video" && binding.mediaStart + openingSeconds > asset.duration + 1e-6) throw new Error("The hook extends past its video source.");
    const presentation = { ...hook.firstFrame.presentation, ...binding.presentation };
    const props = recipeSceneProps(hook.firstFrame, title, presentation);
    // Finish all word reveals within the opening, even with longer supplied copy.
    if (hook.firstFrame.sceneId === "hf-media-hook") {
      const words = title.trim().split(/\s+/u).length;
      props.wordTimes = Array.from({ length: words }, (_, i) => i * Math.min(hook.timing.revealEnd, openingSeconds - .2) / Math.max(1, words - 1));
    }
    hyperframesScene(hook.firstFrame.sceneId)!.schema.parse(props);
    const track = trackSchema.parse({ id: newId(), name: `Hook · ${name}`.slice(0, 80), kind: "visual" });
    const clip = clipSchema.parse({ id: newId(), trackId: track.id, kind: "motion", name, start: 0, duration: openingSeconds,
      trimStart: binding.mediaStart, sourceDuration: asset?.kind === "video" ? asset.duration : undefined,
      motion: { blockId: HYPERFRAMES_PACKAGES.find(p => p.id === hook.firstFrame.sceneId)!.blockId, htmlPackageId: hook.firstFrame.sceneId, mediaAssetId: binding.mediaAssetId, props } });
    const variant = timelineSchema.parse({ ...timeline, version: 2, title: `${timeline.title} · ${name}`.slice(0, 160), tracks: [...timeline.tracks, track], clips: [...timeline.clips, clip] });
    return { hookId: hook.id, title, openingClipId: clip.id, timeline: variant };
  });
  return { openingFrames, openingSeconds, totalFrames, variants, factSources: input.facts,
    audio: "Original audio is identical in every version. These are on-screen hooks; no new speech is generated.",
    warnings: ["Review the opening against the existing narration and the frame at the cut. The original intro remains editable underneath the opaque hook layer."], reviewRequired: true as const };
}

/** Refuse body reuse after edits to anything except the opaque opening. */
export function assertSharedHookBody(source: Timeline, variant: Timeline, openingClipId: string, openingFrames: number) {
  const opening = variant.clips.find(c => c.id === openingClipId);
  if (!opening || opening.start !== 0 || Math.abs(opening.duration * source.fps - openingFrames) > 1e-6 || !isOpaqueHookLayer(opening)) throw new Error("The hook must remain a full-frame opaque opening of the agreed duration.");
  if (variant.tracks.at(-1)?.id !== opening.trackId || variant.tracks.at(-1)?.hidden || variant.tracks.at(-1)?.kind !== "visual") throw new Error("The hook must remain on the highest visible visual layer.");
  const restored = { ...variant, version: source.version, title: source.title, tracks: variant.tracks.slice(0, -1), clips: variant.clips.filter(c => c.id !== openingClipId) };
  if (JSON.stringify(restored) !== JSON.stringify(source)) throw new Error("The body changed. Rebuild hook variants from the current project before reusing a body render.");
}

export function isOpaqueHookLayer(clip: Timeline["clips"][number]) {
  return clip.kind === "motion" && ["hf-media-hook", "hf-screen-focus", "hf-color-card"].includes(clip.motion?.htmlPackageId || "") &&
    clip.x === 0 && clip.y === 0 && clip.width === 1 && clip.height === 1 && clip.rotation === 0 && clip.opacity === 1 &&
    !clip.fadeIn && !clip.fadeOut && !clip.mask && !clip.animations?.length && !clip.effects?.length && !clip.audioReactive;
}
