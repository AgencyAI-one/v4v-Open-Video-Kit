import { z } from "zod";
import type { MotionField } from "./motion-blocks.js";

const title: MotionField = { key: "title", label: "Heading", type: "text" };
const subtitle: MotionField = { key: "subtitle", label: "Supporting text", type: "paragraph" };
const label: MotionField = { key: "label", label: "Label", type: "text" };
const number = (key: string, label: string, placeholder: string): MotionField => ({ key, label, type: "number", placeholder });
const text = z.string().max(4000).optional(), unit = z.number().finite().min(0).max(1).optional();
const common = { title: text, subtitle: text, label: z.string().max(200).optional(), price: text, emptyLabel: text };
const ordinary = z.object(common).strict();
const focus = z.object({ ...common, cropX: unit, cropY: unit, cropWidth: z.number().min(.01).max(1).optional(), cropHeight: z.number().min(.01).max(1).optional(), highlightX: unit, highlightY: unit, highlightWidth: unit, highlightHeight: unit, dim: unit }).strict().superRefine((p, ctx) => {
  for (const [x, w, fallbackX, fallbackW] of [["cropX", "cropWidth", .15, .7], ["cropY", "cropHeight", .2, .35], ["highlightX", "highlightWidth", .05, .9], ["highlightY", "highlightHeight", .1, .8]] as const) {
    if ((p[x] ?? fallbackX) + (p[w] ?? fallbackW) > 1.000001) ctx.addIssue({ code: "custom", path: [w], message: "The region must fit inside its image." });
  }
});
const camera = z.object({ ...common, fromX: unit, fromY: unit, targetX: unit, targetY: unit, fromZoom: z.number().min(1).max(8).optional(), zoom: z.number().min(1).max(8).optional(), moveSeconds: z.number().min(.1).max(10).optional() }).strict();
const hook = z.object({ ...common, dim: unit, wordTimes: z.array(z.number().finite().nonnegative()).max(100).optional() }).strict().superRefine((p, ctx) => {
  if (p.wordTimes && (p.wordTimes.length !== (p.title?.trim().split(/\s+/).filter(Boolean).length || 0) || p.wordTimes.some((t, i) => i > 0 && t <= p.wordTimes![i - 1]))) ctx.addIssue({ code: "custom", path: ["wordTimes"], message: "Supply one increasing reveal time per heading word." });
});
const outro = z.object({ ...common, items: z.array(z.string().max(60)).max(6).optional(), cta: z.string().max(120).optional(), glow: unit }).strict();
type SceneDefinition = { fields: readonly MotionField[]; schema: z.ZodType; media?: boolean; requiredMedia?: boolean; optionalHeading?: boolean };
export const HYPERFRAMES_SCENES: Record<string, SceneDefinition> = {
  "hf-type-reveal": { fields: [title, subtitle, label], schema: ordinary },
  "hf-product-stage": { fields: [title, { key: "price", label: "Verified price or supporting text", type: "text" }, label], schema: ordinary, media: true },
  "hf-orbit-card": { fields: [title, { key: "price", label: "Verified price or supporting text", type: "text" }, label], schema: ordinary, media: true },
  "hf-screen-focus": { fields: [title, subtitle, number("cropX", "Detail left (0–1)", "0.15"), number("cropY", "Detail top (0–1)", "0.2"), number("cropWidth", "Detail width (0–1)", "0.7"), number("cropHeight", "Detail height (0–1)", "0.35"), number("highlightX", "Outline left within detail (0–1)", "0.05"), number("highlightY", "Outline top within detail (0–1)", "0.1"), number("highlightWidth", "Outline width (0–1)", "0.9"), number("highlightHeight", "Outline height (0–1)", "0.8"), number("dim", "Background dimming (0–1)", "0.65")], schema: focus, media: true, requiredMedia: true, optionalHeading: true },
  "hf-image-camera": { fields: [title, subtitle, number("fromX", "Start point X (0–1)", "0.5"), number("fromY", "Start point Y (0–1)", "0.5"), number("targetX", "Target point X (0–1)", "0.5"), number("targetY", "Target point Y (0–1)", "0.5"), number("fromZoom", "Starting zoom", "1"), number("zoom", "Target zoom", "2.5"), number("moveSeconds", "Camera move, seconds", "0.8")], schema: camera, media: true, requiredMedia: true, optionalHeading: true },
  "hf-media-hook": { fields: [title, subtitle, label, number("dim", "Background dimming (0–1)", "0.55"), { key: "wordTimes", label: "Word reveal times, seconds (optional)", type: "values" }], schema: hook, media: true, requiredMedia: true },
  "hf-color-card": { fields: [title, subtitle, label], schema: ordinary },
  "hf-brand-outro": { fields: [title, { key: "items", label: "Tags, one per line", type: "items" }, { key: "cta", label: "Button text", type: "text" }, subtitle, number("glow", "Logo glow (0–1)", "0.5")], schema: outro, media: true, optionalHeading: true },
};
export const hyperframesScene = (id?: string) => id ? HYPERFRAMES_SCENES[id] : undefined;
