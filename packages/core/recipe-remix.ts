import { z } from "zod";
import { productRecipeSchema, recipeIdSchema, RECIPE_COPY_KEYS, recipePresentationSchema, type ProductRecipe, type RecipeBeat, type RecipeCopyKey } from "./product-recipe.js";
import { clipSchema, newId, type EditorClip, type EditorMedia, type Timeline } from "./schema.js";
import { applyEditorOperations, editorOperationSchema } from "./operations.js";
import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";
import { hyperframesScene } from "./hyperframes-scenes.js";
import { buildKeywordScenes } from "./keyword-scenes.js";
import { styleProfileSchema } from "./style-profile.js";

const copy = z.string().trim().min(1).max(300), assetId = z.string().min(1).max(100);
export const recipeRemixInputSchema = z.object({
  trackId: z.string().min(1).max(100).default("visual"), start: z.number().min(0).max(7200).default(0),
  duration: z.number().min(3).max(600).optional(), language: z.enum(["en", "uk"]).default("en"),
  values: z.partialRecord(z.enum(RECIPE_COPY_KEYS), copy),
  facts: z.array(z.object({ key: z.enum(["proof", "price"]), value: copy, source: z.string().trim().min(1).max(1000), verified: z.literal(true) }).strict()).max(2).default([]),
  defaultMediaAssetId: assetId.optional(), voiceClipId: assetId.optional(),
  beats: z.array(z.object({ beatId: recipeIdSchema, headline: copy.optional(), mediaAssetId: assetId.optional(), mediaStart: z.number().min(0).max(7200).default(0), wordIndex: z.number().int().nonnegative().optional(), presentation: recipePresentationSchema.optional(), continueCard: z.boolean().optional() }).strict()).max(40).default([]),
}).strict();
export type RecipeRemixInput = z.input<typeof recipeRemixInputSchema>;
export type RecipeMedia = Pick<EditorMedia, "id" | "kind" | "duration"> & { hasAudio?: boolean };
type Operation = z.infer<typeof editorOperationSchema>;

export async function productRecipeHash(recipe: ProductRecipe) {
  const bytes = new TextEncoder().encode(JSON.stringify(productRecipeSchema.parse(recipe)));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("");
}
export function recipeSceneProps(beat: Pick<RecipeBeat, "sceneId">, title: string, presentation: RecipeBeat["presentation"]) {
  const props: Record<string, string | number | number[]> = { title };
  if (presentation.crop) [props.cropX, props.cropY, props.cropWidth, props.cropHeight] = presentation.crop;
  if (presentation.highlight) [props.highlightX, props.highlightY, props.highlightWidth, props.highlightHeight] = presentation.highlight;
  if (presentation.backgroundCrop) props[beat.sceneId === "hf-media-hook" ? "mediaCrop" : "backgroundCrop"] = presentation.backgroundCrop;
  if (presentation.from) [props.fromX, props.fromY] = presentation.from;
  if (presentation.target) [props.targetX, props.targetY] = presentation.target;
  for (const key of ["zoom", "titleSize", "titleY"] as const) if (presentation[key] !== undefined) props[key] = presentation[key];
  return props;
}

/** Pure proposal: bindings contain the user's own copy and media, never reference pixels. */
export async function planRecipeRemix(timeline: Timeline, rawRecipe: ProductRecipe, raw: RecipeRemixInput, media: readonly RecipeMedia[]) {
  const recipe = productRecipeSchema.parse(rawRecipe), input = recipeRemixInputSchema.parse(raw), recipeHash = await productRecipeHash(recipe);
  const track = timeline.tracks.find(t => t.id === input.trackId);
  if (!track || track.kind !== "visual" || track.locked || track.hidden) throw new Error("Choose an unlocked, visible visual layer.");
  if (new Set(input.beats.map(b => b.beatId)).size !== input.beats.length || input.beats.some(b => !recipe.beats.some(r => r.id === b.beatId))) throw new Error("Use each existing recipe beat ID at most once.");
  if (new Set(input.facts.map(f => f.key)).size !== input.facts.length) throw new Error("Supply one verified value for each fact.");
  const material = recipe.beats.map(beat => {
    const binding = input.beats.find(b => b.beatId === beat.id), keys = [...beat.textTemplate.matchAll(/\{\{([a-z]+)\}\}/g)].map(match => match[1] as RecipeCopyKey);
    const values = Object.fromEntries(keys.map(key => {
      const value = input.values[key]; if (!value) throw new Error(`Supply your own ${key} for beat ${beat.id}.`);
      if (["proof", "price"].includes(key) && !input.facts.some(fact => fact.key === key && fact.value === value)) throw new Error(`Verify the exact ${key} value and cite its source before using this claim.`);
      return [key, value];
    }));
    const title = binding?.headline || beat.textTemplate.replace(/\{\{([a-z]+)\}\}/g, (_, key: string) => values[key]);
    if (binding?.headline && keys.some(key => ["proof", "price"].includes(key) && !title.includes(values[key]))) throw new Error("A custom claim heading must retain its verified value.");
    const mediaAssetId = binding?.mediaAssetId || (beat.visual === "brand" ? timeline.brand?.logoAssetId : input.defaultMediaAssetId);
    const asset = mediaAssetId ? media.find(a => a.id === mediaAssetId) : undefined;
    if (mediaAssetId && (!asset || asset.kind === "audio")) throw new Error(`Import the owned image/video ${mediaAssetId} before remixing.`);
    if (hyperframesScene(beat.sceneId)?.requiredMedia && !asset) throw new Error(`Beat ${beat.id} needs your image or video.`);
    if (["video", "presenter"].includes(beat.visual) && asset?.kind !== "video") throw new Error(`Beat ${beat.id} needs your actual video recording.`);
    // Validate overrides against both the recipe's controls and the real scene schema.
    const presentation = { ...beat.presentation, ...binding?.presentation };
    const props = recipeSceneProps(beat, title, presentation); hyperframesScene(beat.sceneId)!.schema.parse(props);
    return { beat, binding, props, mediaAssetId, asset };
  });
  let operations: Operation[], timing: string, warnings: string[] = [];
  if (input.voiceClipId) {
    if (input.start !== 0 || input.duration !== undefined) throw new Error("With narration, use its saved start/trim/speed/duration instead of overriding recipe timing.");
    const voice = timeline.clips.find(c => c.id === input.voiceClipId), voiceAsset = media.find(a => a.id === voice?.assetId);
    if (!voice || !["audio", "video"].includes(voice.kind) || !voiceAsset?.hasAudio) throw new Error("Choose the saved narration clip with an actual audio stream.");
    const retained = voice.wordTimings.map((word, index) => ({ word, index })).filter(({ word }) => word.start >= voice.trimStart && word.start < voice.trimStart + voice.duration * voice.speed);
    if (retained.length < recipe.beats.length) throw new Error("The narration needs enough genuine retained word timings for this recipe. Transcribe or select a shorter structure.");
    let previous = -1;
    const beats = material.map((item, i) => {
      const target = voice.trimStart + item.beat.start * voice.duration * voice.speed;
      const candidates = retained.filter((entry, j) => entry.index > previous && j <= retained.length - (material.length - i));
      const selected = item.binding?.wordIndex !== undefined ? candidates.find(c => c.index === item.binding!.wordIndex) : candidates.reduce<typeof candidates[number] | undefined>((best, c) => !best || Math.abs(c.word.start - target) < Math.abs(best.word.start - target) ? c : best, undefined);
      if (!selected) throw new Error("Keyword selections must follow genuine retained words and leave a word for every remaining beat."); previous = selected.index;
      return { wordIndex: selected.index, sceneId: item.beat.sceneId, props: item.props, mediaAssetId: item.mediaAssetId, transition: item.beat.transition, continueCard: item.binding?.continueCard };
    });
    const built = buildKeywordScenes(timeline, { voiceClipId: voice.id, trackId: input.trackId, beats }); operations = built.operations; timing = built.timing; warnings = built.warnings;
  } else {
    if (input.beats.some(b => b.wordIndex !== undefined || b.continueCard)) throw new Error("Keyword indices and continueCard need a saved narration clip and genuine word timings.");
    const duration = input.duration ?? recipe.durationSeconds, startFrame = Math.round(input.start * timeline.fps), totalFrames = Math.round(duration * timeline.fps);
    const clips = material.map(item => {
      const start = (startFrame + Math.round(item.beat.start * totalFrames)) / timeline.fps, end = (startFrame + Math.round(item.beat.end * totalFrames)) / timeline.fps;
      if ((end - start) * timeline.fps < Math.ceil(.04 * timeline.fps) - 1e-8) throw new Error("The chosen duration makes recipe beats too short. Increase duration or use fewer beats.");
      return clipSchema.parse({ id: newId(), name: `${recipe.name[input.language]} · ${item.beat.role}`, kind: "motion", trackId: input.trackId, start, duration: end - start, motion: { blockId: HYPERFRAMES_PACKAGES.find(p => p.id === item.beat.sceneId)!.blockId, htmlPackageId: item.beat.sceneId, mediaAssetId: item.mediaAssetId, props: item.props } });
    });
    for (const clip of clips) if (timeline.clips.some(c => c.trackId === clip.trackId && c.start < clip.start + clip.duration - 1e-8 && c.start + c.duration > clip.start + 1e-8)) throw new Error("Recipe beats overlap existing clips. Choose an empty layer or an explicit empty range.");
    operations = clips.map(clip => ({ type: "add_clip", clip }));
    for (let i = 1; i < clips.length; i++) {
      const transition = recipe.beats[i].transition; if (!transition) continue;
      const duration = Math.floor(Math.min(transition.duration, clips[i - 1].duration, clips[i].duration) * timeline.fps + 1e-8) / timeline.fps;
      if (duration < .04) throw new Error("The transition is too short at the chosen frame rate.");
      operations.push({ type: "set_transition", transition: { ...transition, id: newId(), fromClipId: clips[i - 1].id, toClipId: clips[i].id, duration, easing: "ease-in-out", handles: "hold" } });
    }
    timing = "recipe-relative frame cuts; no speech synchronization is claimed";
  }
  const profile = styleProfileSchema.parse({ format: "v4v-style-profile", version: 1, id: `profile-recipe-${recipeHash.slice(0, 32)}`, name: recipe.name.en, nameUk: recipe.name.uk, tokens: recipe.style,
    rules: { typography: `Bundled ${recipe.style.font}; keep the user's brand font when present.`, layout: `${recipe.style.layout} editable scene composition.`, motion: `${recipe.style.motion} motion at ${recipe.style.intensity} intensity.`, transitions: "Use the recipe beat transitions with bounded handles.", rhythm: "Relative recipe beats, aligned to genuine narration words when supplied." },
    source: { analysisSha256: recipeHash, referenceSha256: recipeHash, kind: "recipe", observedAt: recipe.origin.kind === "reviewed-reference" ? recipe.origin.reviewedAt : "2026-11-05T00:00:00.000Z" },
    review: { reviewer: "Recipe parameters", reviewedAt: recipe.origin.kind === "reviewed-reference" ? recipe.origin.reviewedAt : "2026-11-05T00:00:00.000Z", evidence: "Portable recipe parameters; this is not approval of the resulting film.", limitations: ["Inspect actual frames, claims, source regions, motion and audio before export acceptance."] } });
  let index = 0, previousClip: EditorClip | undefined;
  for (const op of operations) if (op.type === "add_clip") {
    const item = material[index++]; op.clip.name = `${recipe.name[input.language]} · ${item.beat.role}`; op.clip.motion!.styleId = profile.id;
    if (item.binding?.continueCard && item.binding.mediaStart) throw new Error("A continued card inherits source time; do not set mediaStart on that beat.");
    if (item.binding?.continueCard) op.clip.trimStart = previousClip!.trimStart + previousClip!.duration * previousClip!.speed;
    else op.clip.trimStart = item.binding?.mediaStart ?? 0;
    if (item.asset?.kind === "video" && op.clip.trimStart + op.clip.duration * op.clip.speed > item.asset.duration + 1e-6) throw new Error(`Video for ${item.beat.id} is too short for its retained source range.`);
    previousClip = op.clip;
  }
  operations.unshift({ type: "add_style_profile", profile });
  applyEditorOperations(timeline, operations);
  return { recipeId: recipe.id, recipeHash, sceneClipIds: operations.flatMap(op => op.type === "add_clip" ? [op.clip.id] : []), operations, timing, warnings, factSources: input.facts.map(({ key, source }) => ({ key, source })), reviewRequired: true as const };
}
