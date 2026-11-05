import { z } from "zod";
import { EDITOR_FONT_IDS } from "./fonts.js";
import { TRANSITION_IDS } from "./creative-schema.js";
import { TEXT_PRESET_IDS } from "./text-style.js";

const color = z.string().regex(/^#[a-f0-9]{6}$/i), text = z.string().trim().min(1).max(2000), hash = z.string().regex(/^[a-f0-9]{64}$/);
export const styleProfileTokensSchema = z.object({
  background: color, foreground: color, accent: color, muted: color,
  font: z.enum(EDITOR_FONT_IDS).refine(id => !["sans", "impact", "serif", "mono"].includes(id), "Use a bundled font for a portable style profile."),
  motif: z.enum(["plain", "grid", "paper", "pixels", "neon", "orbits", "stripes", "dots", "blueprint", "halftone", "glass", "waves", "frame", "film", "scanlines"]),
  layout: z.enum(["center", "editorial", "split", "poster", "terminal"]), radius: z.number().min(0).max(100),
  motion: z.enum(["reveal", "spring", "type", "drift", "cut"]), intensity: z.number().min(0).max(1),
  transition: z.enum(["cut", ...TRANSITION_IDS]), caption: z.enum(TEXT_PRESET_IDS),
}).strict();
/** Original private design data only. Reference frames, page text, URLs and code are never embedded in a portable timeline. */
export const styleProfileSchema = z.object({
  format: z.literal("v4v-style-profile"), version: z.literal(1),
  id: z.string().regex(/^profile-[a-z0-9][a-z0-9-]{0,79}$/), name: z.string().trim().min(1).max(120), nameUk: z.string().trim().min(1).max(120),
  tokens: styleProfileTokensSchema,
  rules: z.object({ typography: text, layout: text, motion: text, transitions: text, rhythm: text }).strict(),
  source: z.object({ analysisSha256: hash, referenceSha256: hash, kind: z.enum(["video", "image", "page", "recipe"]), observedAt: z.string().datetime() }).strict(),
  review: z.object({ reviewer: text, reviewedAt: z.string().datetime(), evidence: text, limitations: z.array(text).max(20) }).strict(),
}).strict();
export type StyleProfile = z.infer<typeof styleProfileSchema>;
