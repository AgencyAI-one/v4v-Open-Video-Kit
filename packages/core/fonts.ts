import manifest from "./font-manifest.js";
import { customFontFamily, type BrandFont } from "./brand-font.js";

export const EDITOR_FONT_IDS = ["sans", "impact", "serif", "mono", "inter", "montserrat", "manrope", "oswald", "rubik", "roboto-condensed", "unbounded", "nunito", "playfair-display", "roboto-slab", "jetbrains-mono", "comfortaa"] as const;
export type EditorFontId = typeof EDITOR_FONT_IDS[number];
const systemFonts = [
  { id: "sans", label: "System sans", family: "Arial, sans-serif" },
  { id: "impact", label: "System Impact", family: "Impact, Arial Black, sans-serif" },
  { id: "serif", label: "System serif", family: "Georgia, serif" },
  { id: "mono", label: "System mono", family: "Courier New, monospace" },
];
export const EDITOR_FONT_CATALOG = [
  ...manifest.map(font => ({ id: font.id as EditorFontId, label: font.label, family: `"${font.family}"`, weights: font.weights, bundled: true, scripts: font.scripts, license: font.license, licensePath: font.licensePath })),
  ...systemFonts.map(font => ({ ...font, id: font.id as EditorFontId, weights: [400, 900], bundled: false, scripts: ["system-dependent"], license: "System font", licensePath: null })),
];
export const TEXT_FONTS = Object.fromEntries(EDITOR_FONT_CATALOG.map(font => [font.id, font.family])) as Record<EditorFontId, string>;
export function editorFontWeight(id: EditorFontId, weight: number) {
  const range = EDITOR_FONT_CATALOG.find(font => font.id === id)!.weights;
  return Math.max(range[0], Math.min(range[1], weight));
}
export function editorFontCss(id: EditorFontId, weight: number, size: number, custom?: BrandFont | null) {
  return custom ? `${weight} ${size}px "${customFontFamily(custom)}"` : `${editorFontWeight(id, weight)} ${size}px ${TEXT_FONTS[id]}`;
}

const loaded = new Map<EditorFontId, Promise<void>>();
/** Shared by preview, style thumbnails and both export paths. Never export fallback glyphs. */
export function loadEditorFont(id: EditorFontId): Promise<void> {
  const entry = manifest.find(font => font.id === id);
  if (!entry || typeof document === "undefined" || typeof FontFace === "undefined") return Promise.resolve();
  const previous = loaded.get(id);
  if (previous) return previous;
  const faces = entry.faces.map(face => new FontFace(entry.family, `url("${face.path}")`, {
    weight: entry.weights.join(" "), unicodeRange: face.unicodeRange, display: "block",
  }));
  const pending = Promise.all(faces.map(face => face.load()))
    .then(() => { faces.forEach(face => document.fonts.add(face)); })
    .catch(() => {
      faces.forEach(face => document.fonts.delete(face));
      loaded.delete(id);
      throw new Error(`Could not load ${entry.label}. Check your connection and retry preview or export.`);
    });
  loaded.set(id, pending);
  return pending;
}
export async function loadEditorFonts(ids: EditorFontId[]) {
  await Promise.all([...new Set(ids)].map(loadEditorFont));
}
