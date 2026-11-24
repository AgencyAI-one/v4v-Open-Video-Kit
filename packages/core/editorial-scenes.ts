import { z } from "zod";

export const EDITORIAL_RECIPES = [
  { id: "editorial-photo", name: "Product photo", nameUk: "Фото товару", minMedia: 1, maxMedia: 1, description: "Full-bleed product photo with a focal push-in, image-anchored marks, dimension lines and swatches or tags." },
  { id: "kinetic-words", name: "Kinetic words", nameUk: "Кінетичні слова", minMedia: 0, maxMedia: 1, description: "Brand-font headline with rising word entrances, over a photo, in a solid scene or as a transparent overlay." },
  { id: "phone-feature", name: "Phone and pop-out card", nameUk: "Телефон і збільшена картка", minMedia: 1, maxMedia: 1, description: "A phone rises into view as a supplied screen crop lifts out, with an optional draw-on mark." },
  { id: "media-cascade", name: "Image or video cascade", nameUk: "Каскад фото або відео", minMedia: 1, maxMedia: 3, description: "Three staggered, tilted windows with optional crop and frame colour per window. Video continues playing inside each window." },
  { id: "phone-rows", name: "Phone and sliding rows", nameUk: "Телефон і рухомі рядки", minMedia: 1, maxMedia: 4, description: "A tilted phone beside staggered UI rows. Bind row entrances to genuine spoken words." },
  { id: "chart-chips", name: "Chart and value chips", nameUk: "Графік і позначки значень", minMedia: 1, maxMedia: 1, description: "A real chart crop swings into view with value chips supplied as text." },
  { id: "paired-phones", name: "Paired phones", nameUk: "Пара телефонів", minMedia: 2, maxMedia: 2, description: "Two inward-tilted phones, text labels and a pulsing sync dot." },
  { id: "checked-cards", name: "Card stack with checks", nameUk: "Стос карток із позначками", minMedia: 0, maxMedia: 3, description: "Two or three cards enter from alternating sides, with a check and your copy on each." },
  { id: "progress-marks", name: "Drawn progress and frames", nameUk: "Промальовані кільця й рамки", minMedia: 1, maxMedia: 1, description: "Draw rings and frames over precise positions on a supplied screen." },
  { id: "crossed-grid", name: "Crossed-out grid", nameUk: "Перекреслена таблиця", minMedia: 0, maxMedia: 0, description: "An animated table grid with a two-stroke red cross." },
  { id: "kinetic-outro", name: "Kinetic brand outro", nameUk: "Кінетичний фінал бренду", minMedia: 0, maxMedia: 1, description: "An optional glowing icon, rising brand name and pill CTA." },
  { id: "overview-lens", name: "Screenshot overview and lens", nameUk: "Огляд екрана зі збільшенням", minMedia: 1, maxMedia: 1, description: "A dimmed overview with the selected area outlined, the same area enlarged below, and your caption." },
  { id: "lesson-icons", name: "Lesson icons", nameUk: "Піктограми уроку", minMedia: 0, maxMedia: 0, description: "Brand-tinted original icons placed in named zones with configurable spring entrances and narration cues." },
] as const;

export const EDITORIAL_SCENE_IDS = EDITORIAL_RECIPES.map(scene => scene.id);
export const LESSON_ICONS = ["slide", "spark", "chip", "plug", "gear", "play", "coin", "check", "cross", "question", "cup", "bars", "bricks", "prompt", "doc", "laptop", "eye", "clock", "circle", "square", "triangle", "diamond", "hexagon", "plus", "arrow"] as const;
export const ICON_ZONES = ["B", "T", "L", "R", "TR", "k1", "k2", "k3", "k4", "s0", "s1", "s2", "s3", "s4", "s5", "t50", "t51", "t52", "t53", "t54"] as const;

const unit = z.number().finite().min(0).max(1);
const colour = z.string().regex(/^#[a-f\d]{6}$/i);
const seconds = z.number().finite().min(0).max(7200);
const delay = z.number().finite().min(.04).max(10);
const point = z.tuple([unit, unit]);
const crop = z.tuple([unit, unit, unit, unit]).refine(([x, y, w, h]) => w > 0 && h > 0 && x + w <= 1.000001 && y + h <= 1.000001, "Choose a positive rectangle inside the source.");
const cue = { at: seconds.optional(), wordIndex: z.number().int().min(0).max(19999).optional() };

export const editorialSettingsSchema = z.object({
  camera: z.object({ focal: point.default([.5, .5]), zoom: z.number().min(1).max(1.1).default(1.08), hold: z.boolean().default(false) }).strict().optional(),
  marks: z.array(z.object({
    kind: z.enum(["ring", "double-ring", "dot", "pin", "arrow", "frame"]),
    point, size: z.number().min(.01).max(.5).default(.07), region: crop.optional(),
    color: colour.optional(), duration: delay.default(.45), ...cue,
  }).strict().refine(mark => mark.kind !== "frame" || Boolean(mark.region), "A frame needs an image-coordinate region.")).max(12).default([]),
  dimensions: z.array(z.object({
    from: point, to: point, label: z.string().trim().min(1).max(80), duration: delay.default(.65), ...cue,
    counter: z.object({ from: z.number().min(-1e6).max(1e6).default(0), to: z.number().min(-1e6).max(1e6), suffix: z.string().max(25).default(""), decimals: z.number().int().min(0).max(2).default(0) }).strict().optional(),
  }).strict().refine(line => line.from.some((coordinate, index) => coordinate !== line.to[index]), "Use distinct dimension endpoints.")).max(6).default([]),
  words: z.object({ stagger: z.number().min(.08).max(.12).default(.1), highlightWord: z.number().int().min(0).max(79).optional(), position: z.enum(["top", "center", "bottom"]).default("top") }).strict().optional(),
  list: z.enum(["swatches", "checks", "numbered", "chips"]).optional(),
  swatches: z.array(colour).max(8).default([]),
  windows: z.array(z.object({ crop: crop.optional(), color: colour.optional(), ...cue }).strict()).max(3).default([]),
  detailCrop: crop.optional(),
  icons: z.array(z.object({
    icon: z.enum(LESSON_ICONS), zone: z.enum(ICON_ZONES), enter: z.enum(["pop", "right", "top", "left"]).default("pop"),
    ...cue,
  }).strict()).max(12).default([]),
}).strict().superRefine((settings, ctx) => {
  for (const key of ["marks", "dimensions", "windows", "icons"] as const) {
    settings[key].forEach((entry, index) => {
      if (entry.at !== undefined && entry.wordIndex !== undefined) ctx.addIssue({ code: "custom", path: [key, index], message: "Choose resolved seconds or a narration word index." });
    });
  }
});

export type EditorialSettings = z.infer<typeof editorialSettingsSchema>;
