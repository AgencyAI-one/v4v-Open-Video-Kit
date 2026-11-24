import { z } from "zod";
import { textPreset, TEXT_PRESET_IDS } from "./text-style.js";
import type { Timeline } from "./schema.js";

export const videoLanguageSchema = z.string().trim().min(2).max(35).transform((value, ctx) => {
  try { return new Intl.Locale(value).toString(); }
  catch { ctx.addIssue({ code: "custom", message: "Use a BCP 47 language tag, such as en, uk or es-MX." }); return z.NEVER; }
});
const color = z.string().regex(/^#[\da-f]{6}$/i);
const identifier = z.string().trim().min(1).max(160);
export const productionDefaultsSchema = z.object({
  voice: z.object({ voice: identifier, delivery: z.string().trim().min(1).max(1000), model: identifier.optional() }).strict().optional(),
  musicTrackId: identifier.optional(),
  captions: z.object({ preset: z.enum(TEXT_PRESET_IDS), fontSize: z.number().min(8).max(240).optional(), color: color.optional(), backgroundColor: color.optional(), accentColor: color.optional() }).strict().optional(),
  avatarId: identifier.optional(),
  languages: z.array(videoLanguageSchema).min(1).max(16).optional(),
  tone: z.string().trim().min(1).max(1000).optional(),
  cta: z.string().trim().min(1).max(500).optional(),
  productLinks: z.array(z.string().url().max(2000).refine(value => {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  }, "Use an HTTP(S) link without credentials.")).max(12).optional(),
}).strict();
export type ProductionDefaults = z.infer<typeof productionDefaultsSchema>;

export function captionDefaultsStyle(caption: NonNullable<ProductionDefaults["captions"]>, canvas: { width: number; height: number }) {
  const { preset, fontSize, ...colors } = caption;
  const style = textPreset(preset, canvas);
  return { ...style, ...colors, ...(fontSize === undefined ? {} : { fontSize: Math.max(8, Math.min(240, fontSize * Math.min(canvas.width, canvas.height) / 1080)) }) };
}

export function applyProductionDefaults(timeline: Timeline, defaults: ProductionDefaults | undefined): Timeline {
  if (!defaults) return timeline;
  const captions = defaults.captions && captionDefaultsStyle(defaults.captions, timeline);
  const locked = new Set(timeline.tracks.filter(track => track.locked).map(track => track.id));
  return { ...timeline, version: 2, productionDefaults: { ...timeline.productionDefaults, ...defaults },
    language: timeline.language || defaults.languages?.[0],
    clips: captions ? timeline.clips.map(clip => clip.kind === "text" && clip.wordTimings.length && !clip.styleLocked && !locked.has(clip.trackId) ? { ...clip, ...captions } : clip) : timeline.clips };
}
