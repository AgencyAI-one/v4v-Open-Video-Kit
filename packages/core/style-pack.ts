import { z } from "zod";
import { creativeStyle } from "./library.js";
import { styleGuidance } from "./style-guidance.js";
import { EDITOR_FONT_IDS } from "./fonts.js";
import { STYLE_VERSION, TRANSITION_IDS } from "./creative-schema.js";
import { TEXT_STYLE_PRESETS } from "./text-style.js";
import { clipSchema, emptyTimeline, timelineSchema, type Timeline } from "./schema.js";
import { ASPECTS, applyTemplateSceneLayout } from "./templates.js";
import { applyEditorOperations } from "./operations.js";
import type { BrandOverride } from "./creative-schema.js";

export const styleDefinitionSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), name: z.string().min(1).max(120), nameUk: z.string().min(1).max(120),
  category: z.enum(["motion", "product", "era"]), description: z.string().min(20).max(2000), descriptionUk: z.string().min(20).max(2000),
  version: z.literal(STYLE_VERSION), license: z.literal("Apache-2.0"), source: z.string().min(1).max(2000),
  tokens: z.object({
    background: z.string().regex(/^#[a-f\d]{6}$/i), foreground: z.string().regex(/^#[a-f\d]{6}$/i), accent: z.string().regex(/^#[a-f\d]{6}$/i), muted: z.string().regex(/^#[a-f\d]{6}$/i),
    font: z.enum(EDITOR_FONT_IDS), motif: z.enum(["plain", "grid", "paper", "pixels", "neon", "orbits", "stripes", "dots", "blueprint", "halftone", "glass", "waves", "frame", "film", "scanlines"]),
    layout: z.enum(["center", "editorial", "split", "poster", "terminal"]), radius: z.number().min(0).max(100), motion: z.enum(["reveal", "spring", "type", "drift", "cut"]), intensity: z.number().min(0).max(1),
    transition: z.enum(TRANSITION_IDS), caption: z.enum(TEXT_STYLE_PRESETS.map(p => p.id) as [string, ...string[]]),
  }).strict(), formats: z.array(z.enum(["9:16", "16:9", "1:1", "4:5"])).min(1).max(4), tags: z.array(z.string().min(1).max(60)).max(20),
}).strict();
const packPath = z.string().max(200).regex(/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/).refine(value => value.split("/").every(part => part !== "." && part !== ".." && part !== ""), "Use a relative, traversal-free pack path.");
export const stylePackManifestSchema = z.object({
  formatVersion: z.literal(1), kind: z.literal("style"), id: styleDefinitionSchema.shape.id, version: z.literal(STYLE_VERSION),
  status: z.enum(["candidate", "verified", "reference-only", "deprecated"]),
  compatibility: z.object({ timelineVersions: z.tuple([z.literal(2)]), fps: z.tuple([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]), aspects: z.array(z.enum(["9:16", "16:9", "1:1", "4:5"])).length(4), runtime: z.literal("reviewed-native-blocks") }).strict(),
  attribution: z.string().min(1).max(2000), license: z.literal("Apache-2.0"), dependencies: z.object({ font: z.enum(EDITOR_FONT_IDS), fontLicense: z.enum(["OFL-1.1", "Apache-2.0"]), blocks: z.array(z.enum(["title", "list", "counter", "browser", "end-card"])).length(5) }).strict(),
  example: z.literal("example.json"), preview: z.literal("preview.mp4"), poster: z.literal("poster.png"),
  previewInfo: z.object({ width: z.literal(540), height: z.literal(960), fps: z.literal(30), duration: z.literal(12), audio: z.literal("silent") }).strict(),
  assets: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), file: packPath, source: z.string().min(1).max(2000), license: z.literal("Apache-2.0"), sha256: z.string().regex(/^[a-f\d]{64}$/) }).strict()).max(10),
  files: z.array(z.object({ path: packPath, sha256: z.string().regex(/^[a-f\d]{64}$/), bytes: z.number().int().positive().max(25 * 1024 ** 2) }).strict()).min(10).max(40),
  verification: z.object({ review: z.literal("review.json"), rendererVersion: z.string().max(40), rendererSha256: z.string().regex(/^[a-f\d]{64}$/), source: z.literal("original editable fixture; no AI generation or third-party media") }).strict(),
}).strict();
export type StylePackManifest = z.infer<typeof stylePackManifestSchema>;

export function styleExampleTimeline(id: string, aspect: keyof typeof ASPECTS = "9:16"): Timeline {
  const style = creativeStyle(id), brief = styleGuidance(id), [width, height] = ASPECTS[aspect];
  const scenes = [
    { blockId: "title", props: { title: brief.example.headline, subtitle: brief.example.supporting } },
    { blockId: "list", props: { title: "Три орієнтири", items: brief.example.items } },
    { blockId: "browser", mediaAssetId: "style-illustration", props: { title: "Авторська майстерня", url: "workshop.example", subtitle: "Навчальний макет · вигаданий інтерфейс" } },
    { blockId: "counter", props: { title: "Від задуму до результату", value: 3, subtitle: "Три пункти з попередньої сцени" } },
    { blockId: "end-card", props: { title: brief.example.cta, cta: "Створіть власну версію" } },
  ];
  return applyTemplateSceneLayout(applyEditorOperations(timelineSchema.parse({ ...emptyTimeline(), version: 2, width, height, title: `${style.nameUk} · авторський приклад`, clips: scenes.map((scene, index) => clipSchema.parse({ id: `scene-${index + 1}`, trackId: "visual", kind: "motion", name: scene.blockId, start: index * 2.4, duration: 2.4, motion: { ...scene, seed: index + 1, props: { ...scene.props, label: style.nameUk } } })), transitions: scenes.slice(1).map((_, index) => ({ id: `join-${index + 1}`, fromClipId: `scene-${index + 1}`, toClipId: `scene-${index + 2}`, kind: style.tokens.transition, duration: .36 })) }), [{ type: "apply_style", styleId: id }]), aspect);
}

/** Same operation as commit; previewing never mutates the supplied timeline. */
export function planStyleApplication(timeline: Timeline, styleId: string, options: { clipIds?: string[]; overrides?: BrandOverride } = {}) {
  const next = applyEditorOperations(timeline, [{ type: "apply_style", styleId, ...options }]);
  const scope = timeline.clips.filter(c => !options.clipIds || options.clipIds.includes(c.id));
  return {
    style: creativeStyle(styleId, timeline.styleProfiles), timeline: next,
    changedClipIds: timeline.clips.filter((c, i) => !c.styleLocked && !timeline.tracks.find(t => t.id === c.trackId)?.locked && JSON.stringify(c) !== JSON.stringify(next.clips[i])).map(c => c.id),
    preservedClipIds: scope.filter(c => c.styleLocked || timeline.tracks.find(t => t.id === c.trackId)?.locked).map(c => c.id),
    unsupportedClipIds: scope.filter(c => !c.motion && c.kind !== "text" && c.kind !== "audio").map(c => c.id),
    transitions: [...new Set([...(timeline.transitions || []).filter(t => JSON.stringify(t) !== JSON.stringify(next.transitions?.find(after => after.id === t.id))).map(t => t.id), ...(next.transitions || []).filter(t => JSON.stringify(t) !== JSON.stringify(timeline.transitions?.find(before => before.id === t.id))).map(t => t.id)])],
    preserves: ["clip start/duration", "source trim/speed", "text", "media", "audio timing", "manual effects/keyframes"],
    note: "Media footage is not recolored automatically. Brand overrides and locked clips retain their precedence. One operation creates one undo step.",
  };
}
