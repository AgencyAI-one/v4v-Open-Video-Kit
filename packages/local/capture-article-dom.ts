export type ArticleBlock =
  | { kind: "paragraph" | "quote" | "code" | "callout"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; rows: string[][]; headerRows: number }
  | { kind: "image"; imageId: string };
export type ArticleSection = { id: string; heading: string | null; level: number; anchor: string | null; blocks: ArticleBlock[] };
export type ArticleImage = { id: string; sectionId: string | null; role: "hero" | "body" | "logo"; url: string; alt: string; caption: string; width: number; height: number };
export type ArticleDom = {
  metadata: { title: string; subtitle: string; author: string | null; publishedAt: string | null; updatedAt: string | null; readingTimeMinutes: number; readingTimeEstimated: boolean; canonicalUrl: string | null; language: string };
  sections: ArticleSection[];
  images: ArticleImage[];
  promotions: Array<{ sectionId: string; text: string }>;
  truncated: boolean;
};

/** Runs in the locked-down page. Return data only, and use local attributes to locate section frames. */
export function extractArticleDom(): ArticleDom {
  const normalize = (value: string | null | undefined) => (value || "").replace(/\s+/g, " ").trim();
  const text = (node: Element | null) => normalize((node as HTMLElement | null)?.innerText || node?.textContent);
  const meta = (...names: string[]) => names.map(name => normalize(document.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.getAttribute("content"))).find(Boolean) || "";
  const ignored = "nav,footer,form,dialog,[role=navigation],[role=dialog],script,style,template,[hidden],[aria-hidden=true],[data-ad],.advertisement";
  const promotion = "[data-cta],.cta,.promo,.newsletter,.subscribe,[class*=newsletter],[class*=signup]";
  const callout = "aside,[role=note],.callout,[data-callout]";
  for (const marker of document.querySelectorAll("[data-v4v-article-section]")) marker.removeAttribute("data-v4v-article-section");
  const root = document.querySelector("[itemprop=articleBody]") || [...document.querySelectorAll("article")].sort((a, b) => b.textContent!.length - a.textContent!.length)[0] ||
    [...document.querySelectorAll("main,[role=main]")].at(-1) || document.body;
  const layout = root.closest("article")?.parentElement || root;
  let truncated = false, characters = 0, visits = 0;
  const bounded = (value: string) => {
    const limit = Math.min(10_000, 72_000 - characters), result = value.slice(0, Math.max(0, limit));
    characters += result.length;
    if (result.length < value.length) truncated = true;
    return result;
  };
  const visible = (node: Element) => {
    const css = getComputedStyle(node);
    return css.display !== "none" && css.visibility !== "hidden" && !node.matches(ignored);
  };
  const url = (input: string | null | undefined) => {
    if (!input) return null;
    try { const parsed = new URL(input, document.baseURI); return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password && parsed.href.length <= 8192 ? parsed.href : null; }
    catch { return null; }
  };
  const h1 = root.querySelector("h1") || document.querySelector("main h1, h1");
  const title = (text(h1) || meta("og:title", "twitter:title") || document.title).slice(0, 500);
  const descriptor = h1?.nextElementSibling;
  const subtitle = (meta("description", "og:description") || (descriptor?.matches("p") ? text(descriptor) : "")).slice(0, 2000);
  let structured: Record<string, unknown> = {};
  const agenda: unknown[] = [];
  for (const script of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 12)) {
    if ((script.textContent?.length || 0) > 60_000) continue;
    try { agenda.push(JSON.parse(script.textContent || "")); } catch { /* Optional source metadata. */ }
  }
  for (let index = 0; index < agenda.length && index < 120; index++) {
    const value = agenda[index];
    if (!value || typeof value !== "object") continue;
    if (Array.isArray(value)) { agenda.push(...value.slice(0, 30)); continue; }
    const entry = value as Record<string, unknown>;
    if (Array.isArray(entry["@graph"])) agenda.push(...entry["@graph"].slice(0, 30));
    if ([entry["@type"]].flat().some(type => typeof type === "string" && /(?:^|\/)(?:BlogPosting|NewsArticle|Article)$/.test(type))) { structured = entry; break; }
  }
  const field = (value: unknown) => typeof value === "string" ? normalize(value) : "";
  const authors = [structured.author].flat().map(person => typeof person === "string" ? person : person && typeof person === "object" ? field((person as Record<string, unknown>).name) : "").filter(Boolean);
  const date = (value: string) => /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value) && !Number.isNaN(Date.parse(value)) ? value.slice(0, 80) : null;

  const sections: ArticleSection[] = [], images: ArticleImage[] = [], promotions: ArticleDom["promotions"] = [];
  let section: ArticleSection = { id: "intro", heading: null, level: 0, anchor: null, blocks: [] };
  const addImage = (image: HTMLImageElement | null, role: ArticleImage["role"], fallback?: string | null) => {
    const href = url(image?.currentSrc || image?.src) || url(fallback);
    if (!href) return;
    if (images.length >= 80) { truncated = true; return; }
    const id = `image-${images.length + 1}`;
    if (image) image.loading = "eager";
    images.push({ id, sectionId: role === "body" ? section.id : null, role, url: href,
      alt: (normalize(image?.alt) || (role === "hero" ? title : "")).slice(0, 500), caption: text(image?.closest("figure")?.querySelector("figcaption") || null).slice(0, 1000),
      width: image?.naturalWidth || image?.width || 0, height: image?.naturalHeight || image?.height || 0 });
    if (role === "body") section.blocks.push({ kind: "image", imageId: id });
  };
  const imagesNearArticle = [...layout.querySelectorAll<HTMLImageElement>("img")].filter(img => !root.contains(img) && visible(img));
  const declaredHero = meta("og:image", "twitter:image");
  const hero = imagesNearArticle.find(img => (img.alt && img.alt === title) || img.src === declaredHero);
  if (hero || declaredHero) addImage(hero || null, "hero", declaredHero);
  for (const image of [...document.images].filter(img => !root.contains(img) && /\blogo\b/i.test(`${img.alt} ${img.className} ${img.src}`)).slice(0, 4)) addImage(image, "logo");

  const visit = (node: Element) => {
    if (++visits > 2400 || characters >= 72_000) { truncated = true; return; }
    if (!visible(node)) return;
    const tag = node.tagName;
    // A container with one CTA link is promotional. Keep it separately from article claims.
    const directCta = node.matches("div,section,aside") && [...node.children].some(child => child.matches("a,button") && /\b(?:sign up|get started|try .*free|start .*trial|subscribe)\b/i.test(text(child))) && !node.querySelector("h2,h3,h4");
    if (node.matches(promotion) || directCta) {
      const copy = text(node);
      if (copy && promotions.length < 30) promotions.push({ sectionId: section.id, text: bounded(copy.slice(0, 2000)) });
      return;
    }
    if (/^H[2-6]$/.test(tag)) {
      const heading = text(node);
      if (!heading || /^(?:table of contents|share this article|related articles)$/i.test(heading)) return;
      if (sections.length >= 80) { truncated = true; return; }
      if (section.heading || section.blocks.length) sections.push(section);
      const level = Number(tag[1]);
      section = { id: `section-${sections.length + 1}`, heading: bounded(heading), level, anchor: node.id.slice(0, 300) || null, blocks: [] };
      if (level === 2) node.setAttribute("data-v4v-article-section", section.id);
    } else if (tag === "IMG") {
      const image = node as HTMLImageElement;
      if (!images.some(item => item.role === "hero" && item.url === url(image.currentSrc || image.src))) addImage(image, "body");
    } else if (tag === "UL" || tag === "OL") {
      const items = [...node.children].filter(item => item.matches("li") && visible(item)).map(item => bounded(text(item))).filter(Boolean);
      if (items.length) section.blocks.push({ kind: "list", ordered: tag === "OL", items });
      for (const image of node.querySelectorAll<HTMLImageElement>("img")) addImage(image, "body");
    } else if (tag === "TABLE") {
      const table = node as HTMLTableElement;
      if (table.rows.length > 100) truncated = true;
      const rows = [...table.rows].slice(0, 100).map(row => {
        if (row.cells.length > 24) truncated = true;
        return [...row.cells].slice(0, 24).map(cell => bounded(text(cell)));
      });
      if (rows.length) section.blocks.push({ kind: "table", rows, headerRows: table.tHead?.rows.length || (table.rows[0].querySelector("th") ? 1 : 0) });
    } else if (["P", "PRE", "BLOCKQUOTE"].includes(tag) || node.matches(callout)) {
      const copy = bounded(tag === "PRE" ? (node.textContent || "").trimEnd() : text(node));
      if (copy) section.blocks.push({ kind: tag === "P" ? "paragraph" : tag === "PRE" ? "code" : tag === "BLOCKQUOTE" ? "quote" : "callout", text: copy });
      for (const image of node.querySelectorAll<HTMLImageElement>("img")) addImage(image, "body");
    } else if (!["H1", "HEADER", "FIGCAPTION"].includes(tag)) {
      for (const child of node.children) visit(child);
      if (node.children.length === 0 && node.matches("div,section")) {
        const copy = bounded(text(node));
        if (copy) section.blocks.push({ kind: "paragraph", text: copy });
      }
    }
  };
  for (const child of root.children) visit(child);
  if (section.heading || section.blocks.length) sections.push(section);

  const words = sections.flatMap(item => item.blocks.flatMap(block =>
    "text" in block ? [block.text] : "items" in block ? block.items : "rows" in block ? block.rows.flat() : [])).join(" ").match(/\S+/g)?.length || 0;
  const headerCopy = text(h1?.closest("header") || document.querySelector("main time")?.parentElement || null);
  const statedReadingTime = headerCopy.match(/(\d{1,3})\s*(?:minutes?|mins?)\s*read\b/i);
  return {
    metadata: {
      title, subtitle, author: (meta("author", "article:author") || authors.join(", ") || text(document.querySelector("[rel=author],[itemprop=author]"))).slice(0, 400) || null,
      publishedAt: date(meta("article:published_time", "datePublished") || field(structured.datePublished) || document.querySelector("main time")?.getAttribute("datetime") || ""),
      updatedAt: date(meta("article:modified_time", "dateModified") || field(structured.dateModified)),
      readingTimeMinutes: Number(statedReadingTime?.[1]) || Math.max(1, Math.ceil(words / 220)),
      readingTimeEstimated: !statedReadingTime,
      canonicalUrl: url(document.querySelector('link[rel=canonical]')?.getAttribute("href")),
      language: (document.documentElement.lang || field(structured.inLanguage)).slice(0, 50),
    },
    sections, images, promotions, truncated,
  };
}
