import { z } from "zod";

export const MAX_BRAND_FONT_BYTES = 2 * 1024 * 1024;
export const brandFontFaceSchema = z.object({
  format: z.enum(["woff2", "woff", "ttf", "otf"]),
  data: z.string().min(16).max(Math.ceil(MAX_BRAND_FONT_BYTES / 3) * 4).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  weight: z.string().regex(/^(?:[1-9]\d{0,2}|1000)(?: (?:[1-9]\d{0,2}|1000))?$/).default("400"),
  style: z.enum(["normal", "italic", "oblique"]).default("normal"),
  unicodeRange: z.string().max(2000).regex(/^[Uu+0-9a-fA-F?,\s-]+$/).optional(),
}).strict();
export const brandFontSchema = z.object({
  family: z.string().trim().min(1).max(160),
  faces: z.array(brandFontFaceSchema).min(1).max(12),
  source: z.string().max(8192), license: z.string().max(500).default("unknown"),
}).strict().superRefine((font, ctx) => {
  if (font.faces.reduce((sum, face) => sum + face.data.length * .75, 0) > MAX_BRAND_FONT_BYTES) ctx.addIssue({ code: "custom", message: "A portable brand font must fit within 2 MiB." });
});
export type BrandFont = z.infer<typeof brandFontSchema>;
export type BrandFontFace = z.infer<typeof brandFontFaceSchema>;
export const customFontFamily = (font: BrandFont) => `OVK-Brand-${font.faces.map(f => f.sha256).join("-")}`;
const digest = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer))].map(v => v.toString(16).padStart(2, "0")).join("");
export function brandFontFormat(bytes: Uint8Array): BrandFontFace["format"] {
  if (bytes.length < 12 || bytes.length > MAX_BRAND_FONT_BYTES) throw new Error("Choose a WOFF2, WOFF, TTF or OTF font under 2 MiB.");
  const magic = String.fromCharCode(...bytes.subarray(0, 4));
  if (magic === "wOF2") return "woff2";
  if (magic === "wOFF") return "woff";
  if (magic === "OTTO") return "otf";
  if (magic === "\u0000\u0001\u0000\u0000" || magic === "true") return "ttf";
  throw new Error("This file is not a supported font.");
}
export async function createBrandFont(bytes: Uint8Array, metadata: { family: string; source: string; license?: string; weight?: string; style?: BrandFontFace["style"]; unicodeRange?: string }): Promise<BrandFont> {
  const format = brandFontFormat(bytes); let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return brandFontSchema.parse({ family: metadata.family, source: metadata.source, license: metadata.license,
    faces: [{ format, data: btoa(binary), sha256: await digest(bytes), weight: metadata.weight || "100 900", style: metadata.style, unicodeRange: metadata.unicodeRange }],
  });
}
const loaded = new Map<string, Promise<void>>();
export async function validateBrandFont(raw: unknown) {
  const font = brandFontSchema.parse(raw);
  for (const face of font.faces) {
    const bytes = Uint8Array.from(atob(face.data), c => c.charCodeAt(0));
    if (brandFontFormat(bytes) !== face.format || await digest(bytes) !== face.sha256) throw new Error(`Brand font ${font.family} failed its integrity check.`);
  }
  return font;
}
export async function loadBrandFont(raw?: BrandFont | null) {
  if (!raw || typeof document === "undefined") return;
  const font = brandFontSchema.parse(raw), family = customFontFamily(font), key = JSON.stringify(font.faces);
  let pending = loaded.get(key);
  if (!pending) {
    pending = (async () => {
      const faces = await Promise.all(font.faces.map(async face => {
        const bytes = Uint8Array.from(atob(face.data), c => c.charCodeAt(0));
        if (brandFontFormat(bytes) !== face.format || await digest(bytes) !== face.sha256) throw new Error(`Brand font ${font.family} failed its integrity check.`);
        return new FontFace(family, bytes.buffer, { weight: face.weight, style: face.style, ...(face.unicodeRange ? { unicodeRange: face.unicodeRange } : {}) }).load();
      }));
      faces.forEach(face => document.fonts.add(face));
    })();
    loaded.set(key, pending); void pending.catch(() => loaded.delete(key));
  }
  await pending;
}
export function brandFontCss(font: BrandFont) {
  return font.faces.map(face => `@font-face{font-family:"${customFontFamily(font)}";font-weight:${face.weight};font-style:${face.style};src:url(data:font/${face.format};base64,${face.data}) format('${({ ttf: "truetype", otf: "opentype", woff: "woff", woff2: "woff2" })[face.format]}');${face.unicodeRange ? `unicode-range:${face.unicodeRange};` : ""}}`).join("\n");
}
