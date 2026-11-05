import type { Page } from "playwright";
import { brandFontFormat, brandFontSchema, createBrandFont, type BrandFont } from "../core/brand-font.js";
import type { PublicResponse } from "./public-network.js";

/** Only reuse font responses already fetched by the bounded public capture transport. */
export async function capturedBrandFonts(page: Page, resources: Map<string, PublicResponse>) {
  const sheets = [...resources].filter(([, response]) => response.headers["content-type"]?.includes("text/css")).map(([url, response]) => ({ url, css: response.body.toString("utf8") }));
  const faces = await page.evaluate(sheets => {
    sheets.push(...[...document.querySelectorAll("style")].map(style => ({ url: document.baseURI, css: style.textContent || "" })));
    const result: Array<{ family: string; src: string; weight: string; style: string; unicodeRange: string; base: string }> = [];
    for (const source of sheets) {
      const sheet = new CSSStyleSheet();
      try { sheet.replaceSync(source.css); } catch { continue; }
      const visit = (rules: CSSRuleList) => {
        for (const rule of rules) {
          if (result.length >= 100) return;
          if (rule instanceof CSSFontFaceRule) {
            const css = rule.style;
            result.push({ family: css.getPropertyValue("font-family").trim().replace(/^["']|["']$/g, ""), src: css.getPropertyValue("src"), weight: css.getPropertyValue("font-weight") || "400", style: css.getPropertyValue("font-style") || "normal", unicodeRange: css.getPropertyValue("unicode-range"), base: source.url });
          } else if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules);
        }
      };
      visit(sheet.cssRules);
    }
    return result;
  }, sheets);
  const families = new Map<string, BrandFont>();
  for (const face of faces) {
    if (!face.family || families.size >= 4 && !families.has(face.family)) continue;
    for (const match of face.src.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) {
      try {
        const url = new URL(match[2], face.base).href, resource = resources.get(url);
        if (!resource || resource.status < 200 || resource.status >= 300) continue;
        brandFontFormat(resource.body);
        const font = await createBrandFont(resource.body, { family: face.family, source: page.url(), weight: face.weight === "normal" ? "400" : face.weight === "bold" ? "700" : face.weight, style: face.style as "normal" | "italic" | "oblique", ...(face.unicodeRange ? { unicodeRange: face.unicodeRange } : {}) });
        const prior = families.get(face.family);
        if (prior && !prior.faces.some(f => f.sha256 === font.faces[0].sha256 && f.weight === font.faces[0].weight && f.unicodeRange === font.faces[0].unicodeRange)) font.faces = [...prior.faces, ...font.faces];
        else if (prior) break;
        families.set(face.family, brandFontSchema.parse(font)); break;
      } catch { /* Unsupported, oversized or unfetched fonts remain observations only. */ }
    }
  }
  return [...families.values()];
}
