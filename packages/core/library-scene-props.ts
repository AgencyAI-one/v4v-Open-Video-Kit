import { z } from "zod";
import { EDITORIAL_SCENE_IDS, editorialSettingsSchema } from "./editorial-scenes.js";
import { LIBRARY_RECIPE_IDS } from "./reviewed-libraries-data.js";

export const PAINTED_EMOTIONS = ["neutral", "happy", "excited", "laugh", "love", "shy", "proud", "smug", "relieved", "sad", "cry", "angry", "furious", "scared", "surprised", "confused", "thinking", "idea", "determined", "sleepy", "bored", "nervous", "suspicious", "disgusted", "dizzy", "cool", "starstruck", "ko", "playful", "mischief", "hopeful"] as const;
const identifier = z.string().regex(/^[a-zA-Z0-9:_-]{1,100}$/);
const color = z.string().regex(/^#[a-f\d]{6}(?:[a-f\d]{2})?$/i);
/** A drawing vocabulary, never a JavaScript/HTML/shader interpreter. */
export const libraryNodeSchema = z.object({
  kind: z.enum(["rect", "ellipse", "line", "text", "image", "polygon"]),
  x: z.number().finite().min(-2).max(2).default(0), y: z.number().finite().min(-2).max(2).default(0),
  width: z.number().finite().min(.001).max(3).default(.2), height: z.number().finite().min(.001).max(3).default(.2),
  rotation: z.number().finite().min(-360).max(360).default(0), opacity: z.number().finite().min(0).max(1).default(1),
  fill: color.default("#ffffff"), stroke: color.optional(), strokeWidth: z.number().finite().min(0).max(20).default(0),
  radius: z.number().finite().min(0).max(.5).default(.02),
  text: z.string().max(800).optional(), assetId: identifier.optional(),
  points: z.array(z.number().finite().min(-2).max(2)).min(6).max(96).optional(),
  motion: z.enum(["still", "reveal", "spring", "float", "orbit", "pulse", "pan"]).default("reveal"),
  delay: z.number().finite().min(0).max(600).default(0), period: z.number().finite().min(.2).max(60).default(2),
  amount: z.number().finite().min(0).max(1).default(.1),
}).strict().superRefine((node, ctx) => {
  if (node.kind === "image" && !node.assetId) ctx.addIssue({ code: "custom", path: ["assetId"], message: "Image nodes require an owned media ID." });
  if (node.kind === "text" && !node.text?.trim()) ctx.addIssue({ code: "custom", path: ["text"], message: "Text nodes require your text." });
  if (node.kind === "polygon" && (!node.points || node.points.length % 2)) ctx.addIssue({ code: "custom", path: ["points"], message: "Polygons require bounded coordinate pairs." });
});
export type LibraryNode = z.infer<typeof libraryNodeSchema>;
export const libraryScenePropsSchema = z.object({
  recipeId: z.enum(LIBRARY_RECIPE_IDS), title: z.string().max(160).default(""), subtitle: z.string().max(600).default(""),
  items: z.array(z.string().max(240)).max(12).default([]),
  assetIds: z.array(identifier).max(8).default([]),
  values: z.array(z.number().finite().min(0).max(1e9)).max(12).optional(), source: z.string().max(240).optional(),
  emotion: z.enum(PAINTED_EMOTIONS).default("happy"), emotion2: z.enum(PAINTED_EMOTIONS).default("thinking"),
  tempo: z.number().finite().min(40).max(240).default(108), intensity: z.number().finite().min(0).max(1).default(.7),
  transparent: z.boolean().default(false), accent: color.optional(), background: color.optional(), foreground: color.optional(),
  editorial: editorialSettingsSchema.optional(),
  nodes: z.array(libraryNodeSchema).max(64).default([]),
}).strict().superRefine((props, ctx) => {
  if (new Set([...props.assetIds,...props.nodes.flatMap(node=>node.assetId?[node.assetId]:[])]).size > 8) ctx.addIssue({code:"custom",path:["nodes"],message:"Use at most eight distinct owned media files per scene."});
  if (props.editorial && !EDITORIAL_SCENE_IDS.some(id => id === props.recipeId)) ctx.addIssue({ code: "custom", path: ["editorial"], message: "Choose an editorial composition for these settings." });
  if (props.recipeId === "data-story" && (!props.values?.length || !props.source?.trim())) ctx.addIssue({ code: "custom", path: ["values"], message: "Data scenes require supplied values and their source." });
});
export type LibrarySceneProps = z.infer<typeof libraryScenePropsSchema>;
export function librarySceneAssetIds(props: Record<string, unknown>): string[] {
  const result = libraryScenePropsSchema.safeParse(props);
  return result.success ? [...new Set([...result.data.assetIds, ...result.data.nodes.flatMap(node => node.assetId ? [node.assetId] : [])])] : [];
}
