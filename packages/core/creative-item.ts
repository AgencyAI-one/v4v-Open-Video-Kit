import { clipMaskSchema } from "./clip-mask.js";
import { technique, techniquePrompt, techniquePromptSchema, getTechniqueGuide } from "./techniques.js";
import { techniqueExampleTimeline } from "./technique-example.js";
import { z } from "zod";
import { creativeLibrary, creativeStyle, type LibraryKind } from "./library.js";
import { styleGuidance } from "./style-guidance.js";
import { styleExampleTimeline, styleDefinitionSchema, stylePackManifestSchema } from "./style-pack.js";
import { motionPropsSchemas } from "./motion-blocks.js";
import { animationSchema, effectSchema, transitionSchema } from "./creative-schema.js";
import { TEXT_STYLE_PRESETS } from "./text-style.js";
import { htmlMotionPackage } from "./html-motion.js";
import { hyperframesScene } from "./hyperframes-scenes.js";
import { libraryRecipe, reviewedSource } from "./reviewed-libraries.js";
import { libraryScenePropsSchema } from "./library-scene-props.js";

export function getCreativeItem(kind: LibraryKind, id: string) {
  const item = creativeLibrary().find(item => item.kind === kind && item.id === id);
  if (!item) throw new Error(`Unknown ${kind}: ${id}. Search the installed library first.`);
  const common = { ...item, source: "V4V original", license: "Apache-2.0", attribution: "V4V Open Video Kit contributors", formats: ["9:16", "16:9", "1:1", "4:5"], fps: [24, 25, 30, 60], execution: "Reviewed bundled code only; timeline props never execute scripts." };
  const schema = (value: z.ZodType) => z.toJSONSchema(value, { io: "input", target: "draft-7" });
  const recipe = kind === "block" ? libraryRecipe(id) : undefined;
  if (recipe) return { ...common, source: reviewedSource(recipe.sourceId), recipe, schema: schema(libraryScenePropsSchema), operation: "plan_library_scene", example: { type: "add_clip", clip: { kind: "motion", trackId: "visual", start: 0, duration: 4, motion: { blockId: "library", props: { recipeId: recipe.id, title: "Your actual content", assetIds: [] } } } }, limits: ["Supply the recipe's required owned media; the example is not valid until those IDs are selected.", "Only bounded native nodes execute. No upstream scripts, installers, chat history or external API calls.", "Use genuine transcript timestamps for synchronized captions; visual tempo alone does not prove speech alignment."] };
  if (kind === "transition" && id.startsWith("hf-")) return { ...common, source: reviewedSource("hyperframes"), schema: schema(transitionSchema), operation: "set_transition", limits: ["Reviewed static shader only; WebGL support and output up to 4096 pixels per side required.", "Adjacent clips; held handles preserve source timing and audio. Custom shader strings are not accepted."] };
  if (kind === "technique") return { ...common, technique: technique(id), prompt: techniquePrompt(id), schema: schema(techniquePromptSchema), guide: getTechniqueGuide(),
    example: techniqueExampleTimeline(id), preview: `techniques/${id}/preview.mp4`, poster: `techniques/${id}/poster.png`, manifest: `techniques/${id}/manifest.json`,
    limits: ["An original geometric teaching study, not an AI model result or measured lens simulation.", "A motion study does not apply this effect to user footage. Use supported edit operations or a separately authorized generated shot.", "Factual product appearance, motion continuity and provider adherence need review."] };
  if (kind === "style") {
    const style = creativeStyle(id), guide = styleGuidance(id);
    return { ...common, style, guide, schema: schema(styleDefinitionSchema), manifestSchema: schema(stylePackManifestSchema),
      preview: `styles/${id}/preview.mp4`, poster: `styles/${id}/poster.png`, manifest: `styles/${id}/manifest.json`,
      example: styleExampleTimeline(id), exampleMedia: [{ id: "style-illustration", path: `styles/${id}/assets/illustration.png`, source: "Original fictional workshop illustration", license: "Apache-2.0" }],
      files: ["STYLE.md", "style.json", "props.schema.json", "prompt.md", "rubric.md", "review.json"].map(file => `styles/${id}/${file}`),
      limits: ["The 12-second preview is intentionally silent.", "Product footage and claims must be supplied and verified by the author.", "Only registered, reviewed packs can be applied; downloading a JSON file does not execute or register code."] };
  }
  if (kind === "block") { const html = htmlMotionPackage(id), blockId = html?.blockId || id; return { ...common, ...(html ? { html } : {}), schema: schema(hyperframesScene(id)?.schema || motionPropsSchemas[blockId as keyof typeof motionPropsSchemas]), example: { type: "add_clip", clip: { kind: "motion", trackId: "visual", start: 0, duration: hyperframesScene(id) ? 1.5 : 5, motion: { blockId, ...(html ? { htmlPackageId: id } : {}), props: { title: "Ваша історія" } } } } }; }
  if (kind === "effect" && id.startsWith("mask-")) return { ...common, schema: schema(clipMaskSchema), operation: "set_mask", example: { type: "set_mask", clipId: "your-clip-id", mask: clipMaskSchema.parse({ shape: id.slice(5) }) }, limits: ["One static mask per visual/text clip; normalized bounds inside the clip, before rotation/scale.", "Applied after effects and before transitions. No audio change. Clear with mask:null.", "No feathering, inversion, path animation or tracking. Inspect text for clipping."] };
  if (kind === "effect") return { ...common, schema: schema(effectSchema), operation: "set_effects", ranges: { brightness: [0, 2], contrast: [0, 3], saturation: [0, 3], grayscale: [0, 1], sepia: [0, 1], hue: [-360, 360], blur: [0, 40], vignette: [0, 1], grain: [0, 1], pixelate: [1, 80], halftone: [0,1], "paper-texture": [0,1], "rgb-split": [0,40], bloom: [0,1], "ink-outline": [0,1] }[id] };
  if (kind === "transition") return { ...common, schema: schema(transitionSchema), operation: "set_transition", limits: ["Adjacent visual clips on the same track; held symmetric handles; no ripple or audio retiming."] };
  if (kind === "caption") return { ...common, preset: TEXT_STYLE_PRESETS.find(p => p.id === id), limits: ["Word highlighting requires genuine source word timestamps; sentence cues remain untimed within the cue."] };
  return { ...common, schema: schema(animationSchema) };
}

export function getStyleFormatGuide() {
  return { version: 1, schema: z.toJSONSchema(stylePackManifestSchema, { io: "input", target: "draft-7" }), guide: "A style pack is data: tokens, five editable block examples, transition preset, 12-second silent preview, original media, UA/EN prompt and rubric, hashes and review evidence. Community contributions are validated and registered in the bundled core after review; arbitrary TS/JS/HTML is never loaded. Use get_creative_item(kind=style,id) for a particular pack. apply_style supports dry_run with the same revision and operation as commit. It preserves timing/media/text, respects locks and reports unsupported footage. Changing only the palette does not validate factual claims or voice quality." };
}
