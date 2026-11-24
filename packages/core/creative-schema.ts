import { techniqueIdSchema } from "./techniques.js";
import { z } from "zod";
import { EDITOR_FONT_IDS } from "./fonts.js";
import { MOTION_BLOCK_IDS, motionPropsSchemas } from "./motion-blocks.js";
import { clipMaskSchema } from "./clip-mask.js";
import { sceneLayoutSchema } from "./scene-layout.js";
import { hyperframesScene } from "./hyperframes-scenes.js";
import { brandFontSchema } from "./brand-font.js";
import { libraryNodeSchema, libraryScenePropsSchema } from "./library-scene-props.js";
import { EDITORIAL_RECIPES, editorialSettingsSchema } from "./editorial-scenes.js";
import { REVIEWED_SHADER_IDS } from "./reviewed-libraries-data.js";
export { MOTION_BLOCK_IDS } from "./motion-blocks.js";

export const STYLE_VERSION = "1.0.0";
export const TRANSITION_IDS = ["dissolve", "dip-black", "dip-white", "wipe-left", "wipe-right", "wipe-up", "wipe-down", "slide-left", "slide-right", "slide-up", "slide-down", "iris-open", "iris-close", "zoom-in", "zoom-out", "blur", "pixelate", "diagonal", "clock", "split", "whip-left", "whip-right", "zoom-through", ...REVIEWED_SHADER_IDS, "brush-wipe", "paper-tear"] as const;
export const EASING_IDS = ["linear", "ease-in", "ease-out", "ease-in-out", "back-out", "step"] as const;
export const EFFECT_IDS = ["brightness", "contrast", "saturation", "grayscale", "sepia", "hue", "blur", "vignette", "grain", "pixelate", "halftone", "paper-texture", "rgb-split", "bloom", "ink-outline"] as const;
export const ANIMATION_PROPERTIES = ["x", "y", "width", "height", "rotation", "opacity", "scale"] as const;
const identifier = z.string().min(1).max(100).regex(/^[a-zA-Z0-9:_-]+$/);
const hex = z.string().regex(/^#[\da-f]{6}$/i);
const value = z.union([z.string().max(4000), z.number().finite(), z.boolean(), z.array(z.string().max(500)).max(30), z.array(z.number().finite()).max(100), z.array(libraryNodeSchema).max(64), editorialSettingsSchema]);

export const effectSchema = z.object({
  id: z.enum(EFFECT_IDS),
  amount: z.number().finite().min(-360).max(360),
  enabled: z.boolean().default(true),
}).strict().superRefine((effect, ctx) => {
  const ranges: Record<typeof effect.id, [number, number]> = { brightness: [0, 2], contrast: [0, 3], saturation: [0, 3], grayscale: [0, 1], sepia: [0, 1], hue: [-360, 360], blur: [0, 40], vignette: [0, 1], grain: [0, 1], pixelate: [1, 80], halftone: [0,1], "paper-texture": [0,1], "rgb-split": [0,40], bloom: [0,1], "ink-outline": [0,1] };
  const [min, max] = ranges[effect.id];
  if (effect.amount < min || effect.amount > max) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${effect.id} amount must be between ${min} and ${max}.` });
});

export const keyframeSchema = z.object({
  time: z.number().finite().nonnegative(),
  value: z.number().finite().min(-10000).max(10000),
  easing: z.enum(EASING_IDS).default("linear"),
}).strict();
export const animationSchema = z.object({
  property: z.enum(ANIMATION_PROPERTIES),
  keyframes: z.array(keyframeSchema).min(1).max(200),
  timeOffset: z.number().finite().nonnegative().optional(),
  sourceDuration: z.number().finite().positive().optional(),
}).strict().superRefine((animation, ctx) => {
  const ranges: Record<typeof animation.property, [number, number]> = { x: [-1, 2], y: [-1, 2], width: [0.01, 3], height: [0.01, 3], rotation: [-360, 360], opacity: [0, 1], scale: [0.01, 10] };
  const [min, max] = ranges[animation.property];
  animation.keyframes.forEach((key, index) => {
    if (index && key.time <= animation.keyframes[index - 1].time) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Keyframes must have strictly increasing times." });
    if (key.value < min || key.value > max) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${animation.property} keyframe must be between ${min} and ${max}.` });
  });
});

export const brandSchema = z.object({
  name: z.string().max(160).default(""),
  background: hex.optional(), foreground: hex.optional(), accent: hex.optional(),
  font: z.enum(EDITOR_FONT_IDS).optional(), logoAssetId: identifier.optional(),
  customFont: brandFontSchema.optional(),
}).strict();
// Overrides must not fill an omitted name with "" and erase the existing brand.
export const brandOverrideSchema = brandSchema.extend({ name: z.string().max(160).optional(), customFont: brandFontSchema.nullable().optional() });

export const styleColorsSchema = z.enum(["style", "brand"]);

export const motionSchema = z.object({
  blockId: z.enum(MOTION_BLOCK_IDS),
  version: z.literal(1).default(1),
  seed: z.number().int().min(0).max(2147483647).default(1),
  props: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), value).default({}),
  styleId: identifier.optional(),
  styleColors: styleColorsSchema.optional(),
  styleOverrides: brandOverrideSchema.optional(),
  layout: sceneLayoutSchema.optional(),
  timeOffset: z.number().finite().nonnegative().optional(),
  sourceDuration: z.number().finite().positive().max(7200).optional(),
  mediaAssetId: identifier.optional(),
  /** Installed, trusted HTML package, resolved by the host; never inline remote code. */
  htmlPackageId: identifier.optional(),
}).strict().superRefine((motion, ctx) => {
  const result = (motion.blockId === "library" ? libraryScenePropsSchema : hyperframesScene(motion.htmlPackageId)?.schema || motionPropsSchemas[motion.blockId]).safeParse(motion.props);
  if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: "custom", message: `${motion.blockId}: ${issue.message}`, path: ["props", ...issue.path] });
  if (result.success && motion.blockId === "library") {
    const props = libraryScenePropsSchema.parse(motion.props);
    const editorial = EDITORIAL_RECIPES.find(recipe => recipe.id === props.recipeId);
    const count = props.assetIds.length || Number(Boolean(motion.mediaAssetId));
    if (editorial && (count < editorial.minMedia || count > editorial.maxMedia)) ctx.addIssue({ code: "custom", path: ["props", "assetIds"], message: `Supply ${editorial.minMedia}–${editorial.maxMedia} owned media IDs.` });
    const settings = props.editorial;
    if (settings && [...settings.marks, ...settings.dimensions, ...settings.windows, ...settings.icons].some(entry => entry.wordIndex !== undefined)) {
      ctx.addIssue({ code: "custom", path: ["props", "editorial"], message: "Resolve narration word indices with plan_library_scene before saving." });
    }
  }
});
export const shotSchema = z.object({
  prompt: z.string().trim().min(1).max(10000),
  techniqueId: techniqueIdSchema.optional(),
  model: z.string().max(200).optional(),
  status: z.enum(["planned", "queued", "completed", "failed"]).default("planned"),
  taskId: z.string().max(200).optional(),
  resultAssetId: identifier.optional(),
  provenance: z.string().max(2000).optional(),
}).strict();
export const captureSchema = z.object({
  url: z.string().url().max(8192),
  capturedAt: z.string().datetime(),
  sourceId: identifier,
  viewport: z.object({ width: z.number().int().min(128).max(7680), height: z.number().int().min(128).max(7680) }).strict(),
}).strict();
export const transitionSchema = z.object({
  id: identifier,
  fromClipId: identifier,
  toClipId: identifier,
  kind: z.enum(TRANSITION_IDS),
  duration: z.number().finite().min(0.04).max(3),
  easing: z.enum(EASING_IDS).default("ease-in-out"),
  handles: z.literal("hold").default("hold"),
  accent: hex.optional(),
}).strict();
export const styleBindingSchema = z.object({ id: identifier, version: z.literal(STYLE_VERSION), colors: styleColorsSchema.optional(), overrides: brandOverrideSchema.optional() }).strict();
export const creativeClipFields = {
  motion: motionSchema.optional(), shot: shotSchema.optional(), capture: captureSchema.optional(),
  mask: clipMaskSchema.optional(),
  effects: z.array(effectSchema).max(16).optional(),
  animations: z.array(animationSchema).max(7).optional(),
  styleLocked: z.boolean().optional(),
};
export type ClipAnimation = z.infer<typeof animationSchema>;
export type ClipEffect = z.infer<typeof effectSchema>;
export type EditorTransition = z.infer<typeof transitionSchema>;
export type Brand = z.infer<typeof brandSchema>;
export type BrandOverride = z.infer<typeof brandOverrideSchema>;
export type Motion = z.infer<typeof motionSchema>;
