import { CLIP_MASK_SHAPES } from "./clip-mask.js";
import { LIBRARY_RECIPES } from "./reviewed-libraries-data.js";
import { TECHNIQUES } from "./techniques.js";
import { HTML_MOTION_PACKAGES } from "./html-motion.js";
import { STYLE_VERSION, TRANSITION_IDS, EFFECT_IDS, MOTION_BLOCK_IDS } from "./creative-schema.js";
import { TEXT_STYLE_PRESETS, type TextPresetId } from "./text-style.js";
import type { EditorFontId } from "./fonts.js";
import { styleGuidance } from "./style-guidance.js";
import type { StyleProfile } from "./style-profile.js";

export type StyleCategory = "motion" | "product" | "era";
export type StyleMotif = "plain" | "grid" | "paper" | "pixels" | "neon" | "orbits" | "stripes" | "dots" | "blueprint" | "halftone" | "glass" | "waves" | "frame" | "film" | "scanlines";
export type StyleLayout = "center" | "editorial" | "split" | "poster" | "terminal";
export type CreativeStyle = {
  id: string; name: string; nameUk: string; category: StyleCategory; description: string; descriptionUk: string;
  version: typeof STYLE_VERSION; license: "Apache-2.0" | "private"; source: string;
  tokens: { background: string; foreground: string; accent: string; muted: string; font: EditorFontId; motif: StyleMotif; layout: StyleLayout; radius: number; motion: "reveal" | "spring" | "type" | "drift" | "cut"; intensity: number; transition: typeof TRANSITION_IDS[number] | "cut"; caption: TextPresetId };
  formats: string[]; tags: string[];
};
type StyleInput = [string, string, string, StyleCategory, string, string, string, EditorFontId, StyleMotif, StyleLayout, CreativeStyle["tokens"]["motion"], CreativeStyle["tokens"]["transition"], string];

// Original, task-oriented art directions. Each has its own layout/movement vocabulary.
const styleInputs: StyleInput[] = [
  ["signal-type", "Signal Type", "Слова в русі", "motion", "#101522", "#f2f5fb", "#b4f34d", "inter", "plain", "poster", "reveal", "wipe-up", "Large type, short statements and decisive vertical reveals. Use for hooks and announcements."],
  ["blueprint-lines", "Blueprint Lines", "Креслення", "motion", "#112c46", "#e0f2fe", "#54d7ff", "jetbrains-mono", "blueprint", "terminal", "type", "wipe-right", "Fine grids, measured callouts and sequential labels explain how a system works."],
  ["paper-notes", "Paper Notes", "Редакторські нотатки", "motion", "#f4eedf", "#27221e", "#b73531", "playfair-display", "paper", "editorial", "reveal", "diagonal", "Warm paper, serif headings and restrained annotations for thoughtful explanations."],
  ["pixel-workshop", "Pixel Workshop", "Піксельна майстерня", "motion", "#171a30", "#fff2d6", "#f5af44", "jetbrains-mono", "pixels", "poster", "cut", "pixelate", "Stepped shapes, snapped motion and monospace numbers for playful technical stories."],
  ["night-current", "Night Current", "Нічний струм", "motion", "#100e25", "#f9f3ff", "#f16ad8", "unbounded", "neon", "center", "drift", "zoom-in", "Soft luminous contours and slow depth changes for music or future-facing ideas."],
  ["orbital-study", "Orbital Study", "Орбітальні схеми", "motion", "#eef1f5", "#152338", "#2864dc", "manrope", "orbits", "center", "drift", "iris-open", "Circular paths connect a central idea to supporting facts and measured counters."],
  ["cut-paper", "Cut Paper", "Шари паперу", "motion", "#efdfc2", "#2b392b", "#b84e2e", "rubik", "paper", "split", "spring", "slide-left", "Offset paper shapes, hard silhouettes and elastic arrivals create a tactile story."],
  ["metric-grid", "Metric Grid", "Сітка даних", "motion", "#f5f6f7", "#162332", "#df4939", "inter", "grid", "editorial", "reveal", "split", "Aligned columns, compact rules and numerical hierarchy make comparisons readable."],
  ["soft-spectrum", "Soft Spectrum", "М'який спектр", "motion", "#e9e7f6", "#302247", "#7860c8", "nunito", "waves", "center", "drift", "dissolve", "Low-contrast wave fields and generous spacing for calm, welcoming explainers."],
  ["broadcast-pulse", "Broadcast Pulse", "Ритм ефіру", "motion", "#171717", "#fafafa", "#f7c948", "oswald", "stripes", "poster", "cut", "slide-up", "Condensed headings and diagonal beats give short updates an editorial rhythm."],
  ["comic-proof", "Comic Proof", "Історія в панелях", "motion", "#fff2ce", "#251f2a", "#c74466", "rubik", "halftone", "split", "spring", "iris-close", "Bold panels and halftone accents turn a sequence of ideas into a visual conversation."],
  ["glass-index", "Glass Index", "Прозорі шари", "motion", "#101e2d", "#eff9ff", "#6ce5cd", "manrope", "glass", "editorial", "reveal", "blur", "Translucent planes and fine outlines separate dense information without visual noise."],
  ["dot-process", "Dot Process", "Процес у точках", "motion", "#f4f1e9", "#1f3534", "#d15b2c", "comfortaa", "dots", "center", "spring", "clock", "Connected dots and rounded labels reveal steps in a friendly, ordered process."],
  ["terminal-story", "Terminal Story", "Історія в терміналі", "motion", "#0d1916", "#d2f5df", "#67d89d", "jetbrains-mono", "scanlines", "terminal", "type", "wipe-down", "Typed lines, cursor cues and code panels for developer-facing demonstrations."],
  ["frame-studies", "Frame Studies", "Композиційні етюди", "motion", "#f0ece4", "#202024", "#4661c8", "roboto-slab", "frame", "editorial", "reveal", "zoom-out", "Framed evidence, asymmetrical captions and slow reveals suit analytical visual essays."],
  ["product-focus", "Product Focus", "Товар у центрі", "product", "#ece9e1", "#282521", "#98764e", "manrope", "plain", "center", "drift", "dissolve", "Give a real product photograph room to breathe; reveal one benefit at a time."],
  ["interface-tour", "Interface Tour", "Огляд інтерфейсу", "product", "#eef3fa", "#16253b", "#386ad7", "inter", "grid", "split", "reveal", "slide-left", "Real captured screens, browser frames and timed callouts demonstrate a product feature."],
  ["offer-sequence", "Offer Sequence", "Пропозиція кроками", "product", "#172722", "#f4eddd", "#eeb951", "oswald", "stripes", "poster", "spring", "wipe-left", "Present the product, verified offer and next step as separate readable beats."],
  ["honest-review", "Honest Review", "Огляд із доказами", "product", "#f8f5ed", "#292722", "#5a8067", "nunito", "paper", "editorial", "reveal", "dissolve", "Quoted user evidence and real footage support a measured product review."],
  ["unbox-details", "Unbox Details", "Деталі розпакування", "product", "#e8ded0", "#2e2722", "#9d533c", "playfair-display", "frame", "split", "drift", "iris-open", "Close product details, numbered reveals and generous pauses guide an unboxing sequence."],
  ["before-after", "Before / After", "До і після", "product", "#f4f6f8", "#253240", "#2c8a83", "inter", "plain", "split", "reveal", "split", "Matched frames compare an actual before and after with labels and evidence."],
  ["founder-note", "Founder Note", "Слово засновника", "product", "#e9eadf", "#273a30", "#b45938", "roboto-slab", "paper", "editorial", "drift", "dip-black", "A person's real recording leads; supporting facts appear as quiet margin notes."],
  ["catalog-pages", "Catalog Pages", "Сторінки каталогу", "product", "#f6f3ed", "#312c28", "#786756", "playfair-display", "grid", "editorial", "reveal", "slide-right", "Consistent product tiles, real names and prices form a paced catalog presentation."],
  ["creator-demo", "Creator Demo", "Демонстрація автора", "product", "#171c26", "#fffaf1", "#eda06c", "rubik", "frame", "poster", "spring", "zoom-in", "Portrait footage, direct captions and brief proof inserts make an approachable demonstration."],
  ["price-window", "Price Window", "Цінова пропозиція", "product", "#f5ebd9", "#3b2c21", "#b84532", "oswald", "dots", "poster", "cut", "wipe-up", "One verified price, its validity and a clear CTA; no invented discounts or scarcity."],
  ["amber-film", "Amber Film", "Тепла плівка", "era", "#3b2c20", "#f3e5c7", "#eab176", "playfair-display", "film", "center", "drift", "dip-black", "Warm restrained color, subtle grain and leisurely titles evoke analog travel films."],
  ["tape-diary", "Tape Diary", "Щоденник на касеті", "era", "#1c252d", "#e6f0e6", "#74c9b2", "jetbrains-mono", "scanlines", "editorial", "cut", "dip-white", "Timestamp-like labels and gentle scan lines frame personal documentary footage."],
  ["silver-shadow", "Silver Shadow", "Срібні тіні", "era", "#111113", "#e9e8e5", "#a6a4a0", "roboto-condensed", "film", "poster", "reveal", "iris-close", "Monochrome contrast, strong negative space and deliberate framing evoke noir tension."],
  ["street-journal", "Street Journal", "Вуличний щоденник", "era", "#f2eee5", "#20252a", "#b4423c", "playfair-display", "frame", "editorial", "cut", "dissolve", "Loose chapter cards and observational real footage support an intimate essay film."],
  ["balanced-world", "Balanced World", "Світ симетрії", "era", "#dfbd9d", "#394447", "#a14c42", "roboto-slab", "stripes", "center", "reveal", "wipe-right", "Centered tableaux, paired geometry and muted colors make carefully staged scenes."],
  ["editorial-halftone", "Editorial Halftone", "Редакційний растр", "motion", "#f4e8c9", "#29232c", "#d94c3d", "playfair-display", "halftone", "poster", "spring", "paper-tear", "Paper hierarchy, halftone emphasis and deliberate cutout arrivals."],
  ["continuous-stage", "Continuous Stage", "Безперервна сцена", "motion", "#132238", "#f1f3e9", "#78d9c5", "manrope", "grid", "editorial", "drift", "zoom-through", "Persistent panels and continuous camera movement connect the story."],
  ["elastic-lab", "Elastic Lab", "Пружна лабораторія", "motion", "#edf3ef", "#173a36", "#e97848", "rubik", "dots", "split", "spring", "whip-left", "Controlled elastic arrivals and connected visual elements."],
  ["painted-story", "Painted Story", "Мальована історія", "motion", "#f5e8cd", "#43322d", "#d87759", "nunito", "paper", "center", "spring", "brush-wipe", "Warm painted surfaces and expressive character staging."],
  ["rhythm-notes", "Rhythm Notes", "Нотатки в ритмі", "motion", "#201a31", "#fff3d5", "#eebc56", "jetbrains-mono", "stripes", "terminal", "type", "wipe-left", "Readable text responds to a declared visual tempo without executing code."],
  ["presenter-frame", "Presenter Frame", "Кадр ведучого", "product", "#e9eff3", "#16293e", "#3d85b4", "inter", "frame", "split", "reveal", "dissolve", "A real portrait or recording stays primary alongside clear supporting text."],
  ["documentary-collage", "Documentary Collage", "Документальний колаж", "motion", "#ece8df", "#22282e", "#c5503f", "oswald", "paper", "editorial", "reveal", "paper-tear", "Owned images, sourced labels and restrained documentary cutouts."],
  ["product-cinema", "Product Cinema", "Продукт у русі", "product", "#151d2a", "#f4f6fb", "#88b9f0", "manrope", "glass", "center", "drift", "zoom-through", "Actual product media, careful depth and a continuous visual hierarchy."],
  ["launch-grid", "Launch Grid", "Сітка презентації", "product", "#20201e", "#f8f3e6", "#a8d471", "unbounded", "grid", "poster", "reveal", "whip-right", "Large statements and ordered feature beats for a supplied launch story."],
  ["aurora-depth", "Aurora Depth", "Глибина сяйва", "motion", "#111c2c", "#eef8ff", "#6fdfc4", "comfortaa", "waves", "center", "drift", "dissolve", "Layered light fields and measured foreground depth."],
];

export const CREATIVE_STYLES: CreativeStyle[] = styleInputs.map(([id, name, nameUk, category, background, foreground, accent, font, motif, layout, motion, transition, description]) => ({
  id, name, nameUk, category, description, descriptionUk: styleGuidance(id).descriptionUk, version: STYLE_VERSION, license: "Apache-2.0", source: "V4V original",
  tokens: { background, foreground, accent, muted: accent, font, motif, layout, radius: motif === "glass" ? 28 : motif === "dots" ? 40 : 4, motion, intensity: motion === "spring" ? 0.7 : motion === "drift" ? 0.25 : 0.5, transition, caption: font === "oswald" ? "kinetic" : font === "nunito" ? "caption-soft" : layout === "editorial" ? "editorial" : "classic" },
  formats: ["9:16", "16:9", "1:1", "4:5"], tags: [category, motif, layout, motion],
}));

export function profileCreativeStyle(profile: StyleProfile): CreativeStyle {
  return { id: profile.id, name: profile.name, nameUk: profile.nameUk, category: "motion", description: profile.rules.layout, descriptionUk: profile.rules.typography, version: STYLE_VERSION, license: "private", source: `Reviewed private profile; reference SHA-256 ${profile.source.referenceSha256}`, tokens: profile.tokens, formats: ["9:16", "16:9", "1:1", "4:5"], tags: ["private-profile", profile.tokens.layout, profile.tokens.motion] };
}
export function creativeStyle(id: string, profiles: readonly StyleProfile[] = []): CreativeStyle {
  const profile = profiles.find(item => item.id === id);
  if (profile) return profileCreativeStyle(profile);
  const style = CREATIVE_STYLES.find(style => style.id === id);
  if (!style) throw new Error(`Unknown style ${id}. Search the creative library first.`);
  return style;
}
export type LibraryKind = "style" | "transition" | "effect" | "animation" | "block" | "caption" | "technique";
export type LibraryItem = { id: string; kind: LibraryKind; name: string; description: string; version: string; tags: string[] };
export function creativeLibrary(): LibraryItem[] {
  return [
    ...LIBRARY_RECIPES.map(recipe => ({ id: recipe.id, kind: "block" as const, name: recipe.name, description: `${recipe.nameUk}. ${recipe.description} Use blockId=library and props.recipeId=${recipe.id}.`, version: "1", tags: ["reviewed-library", "native", recipe.sourceId, recipe.renderer] })),
    ...TECHNIQUES.map(t => ({ id: t.id, kind: "technique" as const, name: t.name, description: `${t.nameUk}. ${t.definitionUk} ${t.useUk} ${t.direction}`, version: t.version, tags: [t.category, "schematic", "original"] })),
    ...HTML_MOTION_PACKAGES.map(pack => ({ id: pack.id, kind: "block" as const, name: pack.name, description: `${pack.description} Use motion.htmlPackageId=${pack.id} and blockId=${pack.blockId}. Supports DOM preview and Canvas raster export.`, version: String(pack.version), tags: ["html", "motion", "editable", pack.blockId] })),
    ...CREATIVE_STYLES.map(s => ({ id: s.id, kind: "style" as const, name: s.name, description: `${s.nameUk}. ${s.descriptionUk} ${s.description}`, version: s.version, tags: s.tags })),
    ...TRANSITION_IDS.map(id => ({ id, kind: "transition" as const, name: id, description: `A ${id} transition between adjacent visual clips; symmetric held handles preserve edit timing.`, version: STYLE_VERSION, tags: ["transition", "native"] })),
    ...CLIP_MASK_SHAPES.map(shape => ({ id: `mask-${shape}`, kind: "effect" as const, name: `${shape} mask`, description: "Clip to an editable geometric shape after visual effects. Use set_mask; native and HTML.", version: STYLE_VERSION, tags: ["mask", "effect", "native", "html"] })),
    ...EFFECT_IDS.map(id => ({ id, kind: "effect" as const, name: id, description: `Adjust ${id} on a visual clip. Read the effect schema for its supported range.`, version: STYLE_VERSION, tags: ["effect", "native"] })),
    ...MOTION_BLOCK_IDS.map(id => ({ id, kind: "block" as const, name: id, description: `Editable ${id} scene; inherits the project's style tokens.`, version: STYLE_VERSION, tags: ["motion", "editable"] })),
    ...TEXT_STYLE_PRESETS.map(p => ({ id: p.id, kind: "caption" as const, name: p.label, description: p.use, version: STYLE_VERSION, tags: [p.category, "text"] })),
  ];
}
export function searchCreativeLibrary(query = "", kind?: LibraryKind, limit = 20) {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return creativeLibrary().filter(item => !kind || item.kind === kind).map(item => ({ item, score: words.reduce((n, word) => n + Number(`${item.id} ${item.name} ${item.description} ${item.tags.join(" ")}`.toLocaleLowerCase().includes(word)), 0) })).filter(r => !words.length || r.score > 0).sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id)).slice(0, Math.max(1, Math.min(100, limit))).map(r => r.item);
}
