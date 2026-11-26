import { z } from "zod";
import { EDITOR_FONT_IDS } from "./fonts.js";
import { brandFontSchema } from "./brand-font.js";
export { TEXT_FONTS } from "./fonts.js";

const color = z.string().regex(/^#[\da-f]{6}$/i);
export const TEXT_ANIMATIONS = ["none", "fade", "slide", "pop", "float", "shake", "pulse", "color-cycle", "karaoke"] as const;
export const ACTIVE_WORD_EFFECTS = ["none", "color", "pop", "shake", "swing", "spin", "box", "underline", "glow"] as const;
export const textStyleSchema = z.object({
  color: color.default("#ffffff"),
  strokeColor: color.default("#000000"),
  strokeWidth: z.number().finite().min(0).max(24).default(0),
  fontFamily: z.enum(EDITOR_FONT_IDS).default("sans"),
  customFont: brandFontSchema.optional(),
  useBrandFont: z.boolean().optional(),
  fontWeight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700), z.literal(800), z.literal(900)]).default(700),
  letterSpacing: z.number().finite().min(-0.06).max(0.2).default(0),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  lineHeight: z.number().finite().min(0.9).max(1.8).default(1.25),
  textShadow: z.boolean().default(false),
  shadowColor: color.default("#000000"),
  shadowBlur: z.number().finite().min(0).max(40).default(12),
  shadowOffsetY: z.number().finite().min(0).max(20).default(3),
  backgroundFit: z.enum(["box", "text"]).default("box"),
  backgroundRadius: z.number().finite().min(0).max(80).default(0),
  activeWordColor: color.default("#101014"),
  textBackground: z.boolean().default(true),
  backgroundColor: color.default("#000000"),
  backgroundOpacity: z.number().finite().min(0).max(1).default(0.65),
  accentColor: color.default("#fde047"),
  textAnimation: z.enum(TEXT_ANIMATIONS).default("none"),
  activeWordEffect: z.enum(ACTIVE_WORD_EFFECTS).default("none"),
  textTransform: z.enum(["none", "uppercase"]).default("none"),
  animationIntensity: z.number().finite().min(0).max(1).default(0.5),
  audioReactive: z.boolean().default(false),
  audioSourceClipId: z.string().min(1).max(100).regex(/^[a-zA-Z0-9:_-]+$/).optional(),
}).strict();
export type TextStyle = z.infer<typeof textStyleSchema>;
export const TEXT_PRESET_IDS = ["classic", "cinema-gold", "creator-pop", "neon-pulse", "editorial", "kinetic", "karaoke", "word-pop", "word-shake", "word-swing", "word-spin", "caption-marker", "caption-underline", "caption-outline", "caption-soft", "caption-brand-pill", "title-clean", "title-condensed", "title-magazine", "title-tech", "title-sticker"] as const;
export type TextPresetId = typeof TEXT_PRESET_IDS[number];
export type TextPreset = { id: TextPresetId; label: string; category: "captions" | "titles"; use: string; supportsWordTiming: true; style: TextStyle & { fontSize: number } };
function caption(id: TextPresetId, label: string, use: string, settings: Partial<TextStyle> & { fontSize?: number } = {}): TextPreset {
  const { fontSize = 100, ...style } = settings;
  return { id, label, category: "captions", use, supportsWordTiming: true, style: {
    ...textStyleSchema.parse({ fontFamily: "montserrat", fontWeight: 900, color: "#ffffff", strokeWidth: 4, strokeColor: "#101014", textBackground: false, textShadow: true, lineHeight: 1.12, letterSpacing: -0.02, textTransform: "uppercase", activeWordEffect: "pop", accentColor: "#a3e635", animationIntensity: 0.6, ...style }), fontSize,
  } };
}
function title(id: TextPresetId, label: string, use: string, settings: Partial<TextStyle> & { fontSize?: number }): TextPreset {
  const { fontSize = 112, ...style } = settings;
  return { id, label, category: "titles", use, supportsWordTiming: true, style: {
    ...textStyleSchema.parse({ fontFamily: "inter", fontWeight: 700, textBackground: false, textShadow: true, lineHeight: 1.08, letterSpacing: -0.02, textAnimation: "fade", activeWordEffect: "color", accentColor: "#c4b5fd", animationIntensity: 0.4, ...style }), fontSize,
  } };
}
// Styles are copied into clips. Updating this catalogue never rewrites saved projects.
export const TEXT_STYLE_PRESETS: TextPreset[] = [
  caption("word-pop", "Creator punch", "Bold Montserrat, lime spoken-word lift. Reels, Shorts and talking-head hooks."),
  caption("caption-marker", "Lime marker", "Rubik with a lime marker following each spoken word. Tutorials and explainers.", { fontFamily: "rubik", fontWeight: 800, strokeWidth: 0, activeWordEffect: "box", accentColor: "#c5ff49", animationIntensity: 0.35 }),
  caption("classic", "Clean focus", "Crisp Inter and restrained gold word emphasis. Interviews and podcasts.", { fontFamily: "inter", fontWeight: 800, strokeWidth: 2, activeWordEffect: "color", accentColor: "#fde047" }),
  caption("creator-pop", "Yellow punch", "Heavy Montserrat with a yellow spoken-word pop. Social hooks and ads.", { strokeWidth: 6, accentColor: "#fde047" }),
  caption("caption-outline", "Bold outline", "Condensed lettering, strong black edge and cyan word lift. Busy footage.", { fontFamily: "roboto-condensed", strokeWidth: 8, accentColor: "#67e8f9", animationIntensity: 0.45 }),
  caption("caption-underline", "Underline", "Manrope with a warm moving underline. Clean educational videos.", { fontFamily: "manrope", fontWeight: 800, strokeWidth: 2, activeWordEffect: "underline", accentColor: "#fbbf24" }),
  caption("editorial", "Podcast panel", "A fitted charcoal panel with an ivory active-word marker. Long-form interviews.", { fontFamily: "manrope", fontWeight: 800, strokeWidth: 0, textBackground: true, backgroundColor: "#171923", backgroundOpacity: 0.9, backgroundFit: "text", backgroundRadius: 20, activeWordEffect: "box", accentColor: "#faf8f3", animationIntensity: 0.2 }),
  caption("caption-brand-pill", "Brand pill", "Compact dark captions with the spoken word in the brand accent.", { fontFamily: "inter", fontWeight: 700, fontSize: 60, strokeWidth: 0, textShadow: false, lineHeight: 1.12, textTransform: "none", textBackground: true, backgroundColor: "#101318", backgroundOpacity: .92, backgroundFit: "text", backgroundRadius: 80, activeWordEffect: "color", accentColor: "#fde047" }),
  caption("karaoke", "Lime focus", "Rounded Rubik and a clean lime word highlight. Readable everyday captions.", { fontFamily: "rubik", fontWeight: 800, strokeWidth: 3, textAnimation: "karaoke", activeWordEffect: "color" }),
  caption("neon-pulse", "Neon glow", "Wide Unbounded lettering with a cyan glow on the spoken word. Music and tech.", { fontFamily: "unbounded", fontWeight: 700, strokeWidth: 2, activeWordEffect: "glow", accentColor: "#67e8f9", textShadow: false }),
  caption("caption-soft", "Soft lilac", "Rounded Nunito with a lilac word marker. Lifestyle and friendly explainers.", { fontFamily: "nunito", strokeWidth: 0, activeWordEffect: "box", accentColor: "#ddd6fe", activeWordColor: "#2e1065", animationIntensity: 0.25 }),
  caption("kinetic", "Orange impact", "Condensed Oswald with a compact orange word pop. Sports and strong emphasis.", { fontFamily: "oswald", fontWeight: 700, strokeWidth: 3, accentColor: "#fb923c", animationIntensity: 0.7 }),
  caption("word-shake", "Electric shake", "Condensed Oswald; the spoken word shakes in yellow. Emphatic short hooks.", { fontFamily: "oswald", fontWeight: 700, strokeWidth: 3, activeWordEffect: "shake", accentColor: "#fde047", animationIntensity: 0.4 }),
  caption("word-swing", "Bubble swing", "Rounded Nunito; the spoken word rocks in pink. Playful stories.", { fontFamily: "nunito", activeWordEffect: "swing", accentColor: "#f9a8d4", animationIntensity: 0.45 }),
  caption("word-spin", "Word twist", "Wide Unbounded; the spoken word turns into place in lavender. Creative edits.", { fontFamily: "unbounded", fontWeight: 800, strokeWidth: 3, activeWordEffect: "spin", accentColor: "#c4b5fd", animationIntensity: 0.45 }),
  title("title-clean", "Modern title", "Tight Inter for clean opening titles and brand statements.", { fontWeight: 800, letterSpacing: -0.035, accentColor: "#93c5fd" }),
  title("title-condensed", "Big statement", "Tall Oswald for short, large opening hooks.", { fontFamily: "oswald", fontSize: 132, textTransform: "uppercase", textAnimation: "slide", accentColor: "#c5ff49" }),
  title("cinema-gold", "Cinema serif", "Warm Playfair Display for cinematic titles, travel and storytelling.", { fontFamily: "playfair-display", fontSize: 104, color: "#f5dfb3", activeWordEffect: "underline", accentColor: "#fbbf24" }),
  title("title-magazine", "Magazine", "Cream Playfair Display for fashion, editorial and lifestyle titles.", { fontFamily: "playfair-display", fontSize: 120, color: "#fff5e8", accentColor: "#f9a8d4" }),
  title("title-tech", "Mono label", "JetBrains Mono on a fitted dark panel. Tech, timestamps and chapter labels.", { fontFamily: "jetbrains-mono", fontSize: 96, textBackground: true, backgroundColor: "#111827", backgroundOpacity: 0.92, backgroundFit: "text", backgroundRadius: 10, activeWordEffect: "underline", accentColor: "#67e8f9", textAnimation: "slide" }),
  title("title-sticker", "Paper sticker", "Dark Unbounded on a fitted ivory label. Product names and short callouts.", { fontFamily: "unbounded", fontWeight: 800, fontSize: 108, color: "#18181b", textBackground: true, backgroundColor: "#fff8eb", backgroundOpacity: 1, backgroundFit: "text", backgroundRadius: 24, textShadow: false, textAnimation: "pop", activeWordEffect: "color", accentColor: "#6d28d9" }),
];
export const CAPTION_STYLE_PRESETS = TEXT_STYLE_PRESETS.filter(preset => preset.category === "captions");
/** Preset pixel dimensions use a 1080-pixel short edge. Existing saved clips are never rescaled. */
export function textPreset(id: TextPresetId, canvas?: { width: number; height: number; brand?: { accent?: string } }): TextStyle & { fontSize?: number } {
  const style = { ...TEXT_STYLE_PRESETS.find(preset => preset.id === id)!.style };
  if (!canvas) return style;
  if (![canvas.width, canvas.height].every(size => Number.isFinite(size) && size > 0)) throw new Error("Text presets need positive canvas dimensions.");
  const scale = Math.min(canvas.width, canvas.height) / 1080;
  return { ...style, ...(id === "caption-brand-pill" && canvas.brand?.accent ? { accentColor: canvas.brand.accent } : {}), fontSize: Math.max(8, Math.min(240, style.fontSize * scale)), strokeWidth: Math.min(24, style.strokeWidth * scale), shadowBlur: Math.min(40, style.shadowBlur * scale), shadowOffsetY: Math.min(20, style.shadowOffsetY * scale), backgroundRadius: Math.min(80, style.backgroundRadius * scale) };
}

/** Per-word animation uses real word time and is identical when seeking/exporting. */
export function activeWordMotion(effect: TextStyle["activeWordEffect"], elapsed: number, duration: number, intensity: number) {
  const progress = Math.min(1, Math.max(0, elapsed / Math.max(0.001, duration)));
  const envelope = Math.sin(progress * Math.PI);
  let x = 0, y = 0, scale = 1, rotation = 0;
  if (effect === "box") scale += envelope * 0.08 * intensity;
  if (effect === "pop") scale += envelope * 0.32 * intensity;
  if (effect === "shake") { x = Math.sin(elapsed * 65) * envelope * 0.12 * intensity; y = Math.sin(elapsed * 49) * envelope * 0.07 * intensity; }
  if (effect === "swing") rotation = Math.sin(progress * Math.PI * 3) * envelope * 0.22 * intensity;
  if (effect === "spin") { rotation = -((1 - progress) ** 3) * Math.PI * 0.25 * intensity; scale += envelope * 0.15 * intensity; }
  return { x, y, scale, rotation };
}

/** Pure timeline-time evaluation, shared by preview, seeking and both export paths. */
export function textMotion(style: TextStyle, local: number, duration: number, audioLevel = 0) {
  const intensity = style.animationIntensity;
  const envelope = Math.min(1, Math.max(0, local / 0.22), Math.max(0, (duration - local) / 0.18));
  const enter = 1 - Math.pow(1 - Math.min(1, Math.max(0, local / 0.3)), 3);
  const energy = style.audioReactive ? Math.max(0, Math.min(1, audioLevel)) : 1;
  let x = 0, y = 0, scale = 1, alpha = 1, colorMix = 0;
  switch (style.textAnimation) {
    case "fade": alpha = envelope; break;
    case "slide": alpha = envelope; y = (1 - enter) * 0.6 * intensity; break;
    case "pop": scale = 1 + Math.sin(Math.min(1, local / 0.35) * Math.PI) * 0.25 * intensity; break;
    case "float": y = Math.sin(local * 2.5) * 0.16 * intensity * energy; break;
    case "shake": x = Math.sin(local * 57) * 0.14 * intensity * energy; y = Math.sin(local * 73) * 0.08 * intensity * energy; break;
    case "pulse": scale = 1 + (style.audioReactive ? energy : (1 + Math.sin(local * Math.PI * 4)) / 2) * 0.14 * intensity; break;
    case "color-cycle": colorMix = (style.audioReactive ? energy : (1 + Math.sin(local * 3)) / 2) * intensity; break;
  }
  // Sound reaction can also add a restrained pulse to static or entry-only styles.
  if (style.audioReactive && !["pulse", "shake", "float", "color-cycle"].includes(style.textAnimation)) scale *= 1 + energy * intensity * 0.1;
  return { x, y, scale, alpha, colorMix };
}

export function mixTextColor(base: string, accent: string, amount: number) {
  const mix = Math.max(0, Math.min(1, amount));
  return "#" + [1, 3, 5].map(index => Math.round(parseInt(base.slice(index, index + 2), 16) * (1 - mix) + parseInt(accent.slice(index, index + 2), 16) * mix).toString(16).padStart(2, "0")).join("");
}
