import { techniqueIdSchema } from "./techniques.js";
import { LIBRARY_RECIPES } from "./reviewed-libraries-data.js";
import { z } from "zod";

export type MotionField = { key: string; label: string; type: "text" | "paragraph" | "items" | "number" | "values" | "select" | "boolean"; options?: readonly { value: string; label: string }[]; placeholder?: string };
const headingSize: MotionField = { key: "titleSize", label: "Heading size (fraction of short edge)", type: "number" };
const alignment: MotionField = { key: "align", label: "Text alignment", type: "select", options: [{ value: "left", label: "Left" }, { value: "center", label: "Centre" }] };
const title: MotionField = { key: "title", label: "Heading", type: "text" }, subtitle: MotionField = { key: "subtitle", label: "Supporting text", type: "paragraph" }, items: MotionField = { key: "items", label: "Items, one per line", type: "items" };
export const MOTION_BLOCK_DEFINITIONS = [
  { id: "title", name: "Opening title", description: "An editable headline with a supporting line.", fields: [title, headingSize, alignment, subtitle] },
  { id: "list", name: "Step list", description: "Reveal short ideas in sequence.", fields: [title, items] },
  { id: "counter", name: "Counter", description: "Animate a supplied, verified number.", fields: [title, headingSize, alignment, { key: "value", label: "Verified value", type: "number" }, { key: "counterFrom", label: "Count from", type: "number" }, { key: "counterDuration", label: "Counter duration, seconds (0 = fixed value)", type: "number" }, { key: "counterDecimals", label: "Decimal places", type: "number" }, { key: "suffix", label: "Unit or suffix", type: "text" }, subtitle] },
  { id: "comparison", name: "Comparison", description: "Two equally weighted positions or states.", fields: [title, { key: "left", label: "Left side", type: "paragraph" }, { key: "right", label: "Right side", type: "paragraph" }] },
  { id: "chart", name: "Bar chart", description: "Visualize supplied values; never invent statistics.", fields: [title, { key: "values", label: "Verified values, separated by commas", type: "values" }, { key: "source", label: "Source of values", type: "text" }] },
  { id: "browser", name: "Browser frame", description: "Frame a real capture, or an explicitly illustrative interface.", media: true, fields: [title, { key: "url", label: "Displayed address", type: "text" }, items, subtitle] },
  { id: "callout", name: "Detail callout", description: "Point to a detail in your image.", media: true, fields: [title] },
  { id: "end-card", name: "Call to action", description: "Close with one clear next step.", fields: [title, { key: "cta", label: "Call to action", type: "text" }] },
  { id: "background", name: "Motion background", description: "A quiet animated surface for other timeline layers.", fields: [] },
  { id: "quote", name: "Quotation", description: "A quote with its actual author or attribution.", fields: [{ key: "quote", label: "Quotation", type: "paragraph" }, { key: "author", label: "Attribution", type: "text" }] },
  { id: "product", name: "Product focus", description: "Your product image, a heading and an optional price.", media: true, fields: [title, { key: "price", label: "Verified price or supporting text", type: "text" }] },
  { id: "code", name: "Code excerpt", description: "A short, editable code excerpt.", fields: [title, { key: "code", label: "Code", type: "paragraph" }] },
  { id: "timeline", name: "Milestones", description: "Reveal an ordered sequence of milestones.", fields: [title, items] },
  { id: "device", name: "Phone frame", description: "Present a capture in a portrait device frame.", media: true, fields: [title, { key: "url", label: "Displayed address", type: "text" }, items, subtitle] },
  { id: "technique", name: "Technique study", description: "An editable composition for a library technique.", fields: [title, subtitle, { key: "techniqueId", label: "Registered technique ID", type: "text" }, { key: "strength", label: "Motion range (0–1)", type: "number" }] },
  { id: "library", name: "Creative library scene", description: "Reviewed native composition with your content and owned media.", media: true, fields: [{ key: "recipeId", label: "Composition", type: "select", options: LIBRARY_RECIPES.map(recipe => ({ value: recipe.id, label: recipe.name })) }, title, subtitle, items, { key: "tempo", label: "Visual tempo, BPM", type: "number" }] },
] as const satisfies ReadonlyArray<{ id: string; name: string; description: string; media?: boolean; fields: ReadonlyArray<MotionField> }>;
export const MOTION_BLOCK_IDS = ["title", "list", "counter", "comparison", "chart", "browser", "callout", "end-card", "background", "quote", "product", "code", "timeline", "device", "technique", "library"] as const;
const text = z.string().max(4000).optional();
const common = { title: text, subtitle: text, label: z.string().max(200).optional(), emptyLabel: text };
export const motionPropsSchemas = Object.fromEntries(MOTION_BLOCK_DEFINITIONS.map(block => {
  const shape: Record<string, z.ZodType> = { ...common };
  for (const field of block.fields) shape[field.key] = field.type === "number" ? z.number().finite().min(-1e9).max(1e9).optional() : field.type === "values" ? z.array(z.number().finite().nonnegative().max(1e9)).max(12).optional() : field.type === "items" ? z.array(z.string().max(500)).max(12).optional() : text;
  if (block.id === "title" || block.id === "counter") {
    shape.titleSize = z.number().min(.04).max(.4).optional();
    shape.align = z.enum(["left", "center"]).optional();
  }
  if (block.id === "counter") {
    shape.counterDuration = z.number().min(0).max(600).optional();
    shape.counterDecimals = z.number().int().min(0).max(4).optional();
  }
  if (block.id === "technique") { shape.techniqueId = techniqueIdSchema.optional(); shape.strength = z.number().min(0).max(1).optional(); }
  return [block.id, z.object(shape).strict()];
})) as Record<typeof MOTION_BLOCK_IDS[number], z.ZodObject<Record<string, z.ZodType>>>;
export function motionBlockDefaults(id: typeof MOTION_BLOCK_IDS[number]) {
  const base: Record<string, string | number | string[] | number[]> = { title: "Your next idea" };
  if (id === "library") base.recipeId = "editorial-collage";
  if (["list", "timeline", "browser", "device"].includes(id)) base.items = ["First step", "Make it clear", "Share your story"];
  if (id === "technique") { base.techniqueId = "dolly-in"; base.title = "Наїзд"; base.subtitle = "Навчальна схема · не результат AI-моделі"; base.strength = 1; }
  if (id === "title") base.subtitle = "Tell a story that matters.";
  if (id === "counter") { base.value = 3; base.counterDuration = 0; base.subtitle = "Replace with your verified number"; }
  if (id === "comparison") { base.left = "Before"; base.right = "After"; }
  if (id === "end-card") base.cta = "Get started";
  if (id === "quote") { base.quote = "Add a real quotation."; base.author = "Add the source"; }
  return base;
}

export function formatCounterValue(value: number, decimals: number, language?: "en" | "uk") {
  return value.toLocaleString(language === "uk" ? "uk-UA" : "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
