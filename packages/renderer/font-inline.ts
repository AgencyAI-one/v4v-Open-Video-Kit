import manifest from "../core/font-manifest.js";
import type { EditorFontId } from "../core/fonts.js";
import { brandFontCss, loadBrandFont, type BrandFont } from "../core/brand-font.js";
const fontStyles = new Map<EditorFontId, Promise<string>>();
export async function inlineFont(id: EditorFontId, custom?: BrandFont | null) {
  if (custom) { await loadBrandFont(custom); return brandFontCss(custom); }
  let pending = fontStyles.get(id);
  if (!pending) {
    pending = (async () => {
      const font = manifest.find(font => font.id === id); if (!font) return "";
      return (await Promise.all(font.faces.map(async face => {
        const response = await fetch(face.path); if (!response.ok) throw new Error(`Cannot load ${font.label} for an HTML raster proxy.`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(value => value.toString(16).padStart(2, "0")).join("");
        if (digest !== face.sha256) throw new Error(`Bundled font ${font.label} failed its integrity check.`);
        let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return `@font-face{font-family:${JSON.stringify(font.family)};font-weight:${font.weights.join(" ")};font-style:normal;src:url(data:font/woff2;base64,${btoa(binary)}) format('woff2');unicode-range:${face.unicodeRange}}`;
      }))).join("\n");
    })();
    fontStyles.set(id, pending); void pending.catch(() => { if (fontStyles.get(id) === pending) fontStyles.delete(id); });
  }
  return pending;
}

