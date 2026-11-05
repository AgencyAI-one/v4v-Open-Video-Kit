import { z } from "zod";
import { styleProfileTokensSchema } from "./style-profile.js";
import { techniqueIdSchema } from "./techniques.js";
import { TRANSITION_IDS } from "./creative-schema.js";

export const PRODUCT_TYPES = ["app", "website", "physical-product", "service", "personal-brand"] as const;
export const RECIPE_ROLES = ["hook", "problem", "demo", "benefit", "proof", "cta"] as const;
export const RECIPE_COPY_KEYS = ["product", "audience", "problem", "action", "benefit", "proof", "cta", "before", "after", "price"] as const;
// Recipes contain our template vocabulary, never reference OCR or a source script.
export const RECIPE_TEXT_TEMPLATES = ["{{product}}", "{{problem}}", "{{action}}", "{{benefit}}", "{{proof}}", "{{cta}}", "{{before}}", "{{after}}", "{{price}}", "{{audience}}", "{{product}} · {{benefit}}", "{{action}} → {{benefit}}"] as const;
export const RECIPE_SCENES = ["hf-screen-focus", "hf-image-camera", "hf-media-hook", "hf-color-card", "hf-brand-outro", "hf-product-stage", "hf-type-reveal", "hf-orbit-card"] as const;
export const recipeIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const unit = z.number().finite().min(0).max(1), hash = z.string().regex(/^[a-f0-9]{64}$/);
const label = z.string().trim().min(1).max(160);
export const localizedRecipeTextSchema = z.object({ en: label, uk: label }).strict();
export const recipeRegionSchema = z.tuple([unit, unit, unit, unit]).refine(([x, y, w, h]) => w > 0 && h > 0 && x + w <= 1.000001 && y + h <= 1.000001, "Choose a positive region inside the original source.");
export const recipePresentationSchema = z.object({
  crop: recipeRegionSchema.optional(), backgroundCrop: recipeRegionSchema.optional(), highlight: recipeRegionSchema.optional(),
  from: z.tuple([unit, unit]).optional(), target: z.tuple([unit, unit]).optional(), zoom: z.number().min(1).max(8).optional(),
  titleSize: z.number().min(.04).max(.4).optional(), titleY: unit.optional(),
}).strict();
export const recipeBeatSchema = z.object({
  id: recipeIdSchema, start: unit, end: unit, role: z.enum(RECIPE_ROLES),
  visual: z.enum(["ui", "image", "video", "presenter", "slogan", "number", "brand"]),
  sceneId: z.enum(RECIPE_SCENES), textTemplate: z.enum(RECIPE_TEXT_TEMPLATES),
  techniqueIds: z.array(techniqueIdSchema).max(3).default([]), presentation: recipePresentationSchema.default({}),
  transition: z.object({ kind: z.enum(TRANSITION_IDS), duration: z.number().min(.04).max(2) }).strict().optional(),
}).strict();
export const productRecipeSchema = z.object({
  format: z.literal("v4v-product-recipe"), version: z.literal(1), id: recipeIdSchema,
  name: localizedRecipeTextSchema, description: localizedRecipeTextSchema,
  productTypes: z.array(z.enum(PRODUCT_TYPES)).min(1).max(5), durationSeconds: z.number().min(3).max(600),
  aspectRatios: z.array(z.enum(["9:16", "16:9", "1:1", "4:5"])).min(1).max(4),
  beats: z.array(recipeBeatSchema).min(2).max(40), style: styleProfileTokensSchema,
  hookCategory: z.enum(["pain", "question", "myth", "result", "before-after", "price", "pov", "demo", "social-proof", "curiosity", "visual"]),
  music: z.object({ energy: z.enum(["quiet", "steady", "fast"]), bpm: z.number().min(30).max(240).nullable(), confidence: z.enum(["unknown", "low", "medium", "high"]) }).strict(),
  origin: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("original-library"), license: z.literal("Apache-2.0"), author: z.literal("V4V") }).strict(),
    z.object({ kind: z.literal("reviewed-reference"), referenceSha256: hash, analysisSha256: hash, reviewSha256: hash, reviewedAt: z.string().datetime() }).strict(),
  ]),
}).strict().superRefine((recipe, ctx) => {
  const seen = new Set<string>();
  recipe.beats.forEach((beat, i) => {
    if (seen.has(beat.id)) ctx.addIssue({ code: "custom", path: ["beats", i, "id"], message: "Beat IDs must be unique." }); seen.add(beat.id);
    if (beat.end <= beat.start || Math.abs(beat.start - (i ? recipe.beats[i - 1].end : 0)) > 1e-8) ctx.addIssue({ code: "custom", path: ["beats", i], message: "Recipe beats must be positive, ordered and contiguous from zero." });
    if (beat.role === "proof" && !["{{proof}}", "{{price}}"].includes(beat.textTemplate)) ctx.addIssue({ code: "custom", path: ["beats", i, "textTemplate"], message: "A proof beat needs supplied, verified proof or price." });
    const p = beat.presentation;
    if (p.highlight && beat.sceneId !== "hf-screen-focus" || p.crop && beat.sceneId !== "hf-screen-focus") ctx.addIssue({ code: "custom", path: ["beats", i, "presentation"], message: "Detail crops and highlights belong to screen-focus scenes." });
    if ((p.target || p.from || p.zoom !== undefined) && beat.sceneId !== "hf-image-camera") ctx.addIssue({ code: "custom", path: ["beats", i, "presentation"], message: "Camera points belong to image-camera scenes." });
    if (p.backgroundCrop && !["hf-screen-focus", "hf-image-camera", "hf-media-hook"].includes(beat.sceneId)) ctx.addIssue({ code: "custom", path: ["beats", i, "presentation"], message: "This scene does not expose a source backdrop crop." });
    if ((p.titleSize !== undefined || p.titleY !== undefined) && !["hf-media-hook", "hf-color-card", "hf-brand-outro"].includes(beat.sceneId)) ctx.addIssue({ code: "custom", path: ["beats", i, "presentation"], message: "This scene does not expose heading size/position controls." });
  });
  if (Math.abs(recipe.beats.at(-1)!.end - 1) > 1e-8) ctx.addIssue({ code: "custom", path: ["beats"], message: "The last beat must end at one." });
  if (recipe.beats[0].role !== "hook" || recipe.beats.at(-1)!.role !== "cta") ctx.addIssue({ code: "custom", path: ["beats"], message: "A product recipe starts with a hook and ends with a call to action." });
  if (recipe.music.bpm === null && recipe.music.confidence !== "unknown" || recipe.music.bpm !== null && recipe.music.confidence === "unknown") ctx.addIssue({ code: "custom", path: ["music"], message: "Unknown tempo must have null BPM; estimates need an explicit confidence." });
});
export type ProductRecipe = z.infer<typeof productRecipeSchema>;
export type RecipeBeat = z.infer<typeof recipeBeatSchema>;
export type RecipeCopyKey = typeof RECIPE_COPY_KEYS[number];

export function recipeRequiredCopy(recipe: ProductRecipe): RecipeCopyKey[] {
  return [...new Set(recipe.beats.flatMap(beat => [...beat.textTemplate.matchAll(/\{\{([a-z]+)\}\}/g)].map(match => match[1] as RecipeCopyKey)))];
}
