import { z } from "zod";
import { TEXT_PRESET_IDS, textPreset } from "./text-style.js";
import { audioSettingsSchema } from "./audio-settings.js";
import { legibleInk, resolveMotionStyle, styleBrand } from "./product-style.js";
import { brandSchema, brandOverrideSchema, styleColorsSchema, transitionSchema, animationSchema, effectSchema, STYLE_VERSION } from "./creative-schema.js";
import { librarySceneAssetIds } from "./library-scene-props.js";
import { creativeStyle } from "./library.js";
import { styleProfileSchema } from "./style-profile.js";
import { safeAreaProfileSchema } from "./safe-area.js";
import { sceneLayoutSchema } from "./scene-layout.js";
import { removeTimeRanges, removalRangesSchema } from "./time-removal.js";
import { clipMaskSchema } from "./clip-mask.js";
import { audioEnvelopeSchema } from "./audio-envelope.js";
import {
  addCaptions,
  reflowCaptionLayer,
  captionSchema,
  clipSchema,
  splitClip,
  timelineSchema,
  trackSchema,
  type EditorClip,
  type Timeline,
} from "./schema.js";

type WithoutDefault<T extends z.ZodType> = T extends z.ZodDefault<infer Inner> ? Inner : T;
function patchSchema<Shape extends Record<string, z.ZodType>>(schema: z.ZodObject<Shape>) {
  // Zod 4 applies defaults inside optional fields. A partial edit must never reset
  // unspecified speed, gain, styling or track locks to their creation defaults.
  const shape = Object.fromEntries(Object.entries(schema.shape).map(([key, field]) => [key,
    z.optional(field instanceof z.ZodDefault ? field.removeDefault() : field),
  ])) as { [Key in keyof Shape]: z.ZodOptional<WithoutDefault<Shape[Key]>> };
  return z.object(shape).strict();
}

export const editorOperationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set_mask"), clipId: z.string(), mask: clipMaskSchema.nullable() }).strict(),
  z.object({ type: z.literal("set_audio_envelope"), clipId: z.string(), envelope: audioEnvelopeSchema.nullable() }).strict(),
  z.object({ type: z.literal("remove_time_ranges"), ranges: removalRangesSchema }).strict(),
  z.object({ type: z.literal("set_safe_area_profile"), profile: safeAreaProfileSchema.nullable() }).strict(),
  z.object({ type: z.literal("set_scene_layout"), clipId: z.string(), layout: sceneLayoutSchema.nullable() }).strict(),
  z.object({ type: z.literal("add_style_profile"), profile: styleProfileSchema }).strict(),
  z.object({ type: z.literal("apply_style"), styleId: z.string(), colors: styleColorsSchema.optional(), clipIds: z.array(z.string()).min(1).max(500).optional(), overrides: brandOverrideSchema.optional() }).strict(),
  z.object({ type: z.literal("set_brand"), brand: brandOverrideSchema.extend({ font: brandSchema.shape.font.unwrap().nullable().optional() }), replace: z.boolean().optional() }).strict(),
  z.object({ type: z.literal("set_transition"), transition: transitionSchema }).strict(),
  z.object({ type: z.literal("remove_transition"), transitionId: z.string() }).strict(),
  z.object({ type: z.literal("set_animations"), clipId: z.string(), animations: z.array(animationSchema).max(7) }).strict(),
  z.object({ type: z.literal("set_effects"), clipId: z.string(), effects: z.array(effectSchema).max(16) }).strict(),
  z.object({ type: z.literal("set_audio_settings"), settings: audioSettingsSchema, mode: z.enum(["video", "audiobook"]).optional() }).strict(),
  z.object({ type: z.literal("reflow_captions"), trackId: z.string(), maxWordsPerCaption: z.number().int().min(1).max(8).default(3) }).strict(),
  z.object({ type: z.literal("apply_text_style"), clipIds: z.array(z.string()).min(1).max(500), stylePreset: z.enum(TEXT_PRESET_IDS) }).strict(),
  z.object({ type: z.literal("add_clip"), clip: clipSchema }).strict(),
  z
    .object({
      type: z.literal("update_clip"),
      clipId: z.string(),
      changes: patchSchema(clipSchema.omit({ id: true })),
    })
    .strict(),
  z.object({ type: z.literal("remove_clip"), clipId: z.string() }).strict(),
  z
    .object({
      type: z.literal("split_clip"),
      clipId: z.string(),
      time: z.number().finite(),
      newClipId: z.string().optional(),
    })
    .strict(),
  z.object({ type: z.literal("add_track"), track: trackSchema }).strict(),
  z
    .object({
      type: z.literal("update_track"),
      trackId: z.string(),
      changes: patchSchema(trackSchema.omit({ id: true })),
    })
    .strict(),
  z.object({ type: z.literal("remove_track"), trackId: z.string() }).strict(),
  z
    .object({
      type: z.literal("reorder_tracks"),
      trackIds: z.array(z.string()),
    })
    .strict(),
  z
    .object({
      type: z.literal("add_captions"),
      cues: z.array(captionSchema).min(1).max(400),
      sourceClipId: z.string().optional(),
      stylePreset: z.enum(TEXT_PRESET_IDS).optional(),
      maxWordsPerCaption: z.number().int().min(1).max(8).default(3),
    })
    .strict(),
]);
function needsMediaTextPanel(text: EditorClip, textIndex: number, media: { clip: EditorClip; index: number }[], layers: ReadonlyMap<string, number>) {
  const layer = layers.get(text.trackId) ?? -1;
  return media.some(({ clip, index }) => {
    const mediaLayer = layers.get(clip.trackId) ?? -1;
    if (mediaLayer > layer || mediaLayer === layer && index >= textIndex) return false;
    if (clip.start >= text.start + text.duration || text.start >= clip.start + clip.duration) return false;
    // Animated or rotated boxes can cross otherwise disjoint static bounds.
    if (clip.rotation || text.rotation || clip.animations?.length || text.animations?.length) return true;
    return text.x < clip.x + clip.width && clip.x < text.x + text.width
      && text.y < clip.y + clip.height && clip.y < text.y + text.height;
  });
}

export function applyEditorOperations(input: Timeline, raw: unknown): Timeline {
  const operations = z.array(editorOperationSchema).min(1).max(100).parse(raw);
  let timeline = structuredClone(input);
  for (const op of operations) {
    if (op.type === "add_clip" || op.type === "update_clip") {
      const changes = op.type === "add_clip" ? op.clip : op.changes;
      if (changes.motion || changes.shot || changes.capture || changes.mask || changes.effects || changes.animations || changes.audioEnvelope || changes.styleLocked !== undefined || changes.kind && ["motion", "shot", "capture"].includes(changes.kind)) timeline.version = 2;
    }
    if ("clipId" in op) {
      const clip = timeline.clips.find((c) => c.id === op.clipId);
      if (!clip) throw new Error(`Clip ${op.clipId} was not found.`);
      if (timeline.tracks.find((t) => t.id === clip.trackId)?.locked)
        throw new Error("Unlock the clip's layer first.");
    }
    switch (op.type) {
      case "set_mask": {
        const clip = timeline.clips.find(c => c.id === op.clipId)!;
        if (clip.kind === "audio") throw new Error("Select a visual or text clip for a mask.");
        if (op.mask) { timeline.version = 2; clip.mask = op.mask; }
        else delete clip.mask;
        break;
      }
      case "set_audio_envelope": {
        const clip = timeline.clips.find(c => c.id === op.clipId)!;
        if (!["audio", "video", "shot"].includes(clip.kind)) throw new Error("Audio automation requires an audio/video clip.");
        if (op.envelope) { timeline.version = 2; clip.audioEnvelope = op.envelope; }
        else delete clip.audioEnvelope;
        break;
      }
      case "remove_time_ranges":
        timeline = removeTimeRanges(timeline, op.ranges).timeline;
        break;
      case "set_safe_area_profile": {
        if (op.profile) { timeline.version = 2; timeline.safeAreaProfile = op.profile; }
        else delete timeline.safeAreaProfile;
        break;
      }
      case "set_scene_layout": {
        const clip = timeline.clips.find(c => c.id === op.clipId)!;
        if (clip.kind !== "motion" || !clip.motion) throw new Error("Select a motion or HTML scene.");
        if (op.layout) clip.motion.layout = op.layout;
        else delete clip.motion.layout;
        timeline.version = 2;
        break;
      }
      case "add_style_profile": {
        const existing = timeline.styleProfiles?.find(profile => profile.id === op.profile.id);
        if (existing && JSON.stringify(existing) !== JSON.stringify(op.profile)) throw new Error("Style profiles are immutable. Use a new profile ID for a revised design.");
        timeline.version = 2;
        if (!existing) timeline.styleProfiles = [...(timeline.styleProfiles || []), op.profile];
        break;
      }
      case "apply_style": {
        const style = creativeStyle(op.styleId, timeline.styleProfiles);
        const colors = op.colors || "brand";
        const brand = { ...styleBrand(timeline.brand, colors), ...op.overrides };
        if (op.clipIds?.some(id => !timeline.clips.some(c => c.id === id))) throw new Error("A style target clip was not found.");
        timeline.version = 2;
        if (!op.clipIds) {
          timeline = freezeLockedMotionStyles(timeline);
          timeline.style = { id: style.id, version: STYLE_VERSION, colors, ...(op.overrides ? { overrides: op.overrides } : {}) };
          timeline.background = brand.background || style.tokens.background;
        }
        timeline.transitions = timeline.transitions?.flatMap(t => {
          const clip = timeline.clips.find(c => c.id === t.toClipId)!;
          return clip.styleLocked || timeline.tracks.find(track => track.id === clip.trackId)?.locked || op.clipIds && !op.clipIds.includes(clip.id) ? [t] : style.tokens.transition === "cut" ? [] : [{ ...t, kind: style.tokens.transition, ...(colors === "style" ? { accent: style.tokens.accent } : {}) }];
        });
        const layerOrder = new Map(timeline.tracks.flatMap((track, index) => track.hidden || track.kind === "audio" ? [] : [[track.id, index] as const]));
        const visibleMedia = timeline.clips.flatMap((clip, index) => layerOrder.has(clip.trackId) && clip.opacity > 0
          && clip.kind !== "audio" && clip.kind !== "text"
          && (clip.assetId || clip.shot?.resultAssetId || clip.motion?.mediaAssetId || clip.motion?.blockId === "library" && librarySceneAssetIds(clip.motion.props).length > 0) ? [{ clip, index }] : []);
        timeline.clips = timeline.clips.map((clip, index) => {
          if (clip.styleLocked || timeline.tracks.find(t => t.id === clip.trackId)?.locked || op.clipIds && !op.clipIds.includes(clip.id)) return clip;
          if (clip.motion) return { ...clip, motion: { ...clip.motion, styleId: style.id, styleColors: colors, styleOverrides: op.clipIds && op.overrides ? { ...clip.motion.styleOverrides, ...op.overrides } : clip.motion.styleOverrides } };
          if (clip.kind === "text") {
            const caption = clip.wordTimings.length > 0;
            const needsPanel = caption || clip.textBackground || needsMediaTextPanel(clip, index, visibleMedia, layerOrder);
            const fontFamily = brand.font || style.tokens.font;
            const foreground = brand.foreground || style.tokens.foreground, accent = brand.accent || style.tokens.accent;
            const backgroundColor = brand.background || style.tokens.background;
            return {
              ...clip, ...textPreset(caption ? style.tokens.caption : "title-clean", timeline),
              ...(brand.customFont ? { useBrandFont: true, customFont: undefined } : { useBrandFont: undefined }),
              fontSize: clip.fontSize, fontFamily,
              color: needsPanel ? legibleInk(backgroundColor, foreground) : foreground,
              accentColor: needsPanel ? legibleInk(backgroundColor, accent) : accent,
              ...(needsPanel ? { textBackground: true, backgroundColor, backgroundOpacity: 1 } : {}),
              ...(!caption && needsPanel ? {
                backgroundFit: clip.textBackground ? clip.backgroundFit : "text" as const,
                ...(clip.textBackground ? { backgroundRadius: clip.backgroundRadius } : {}),
              } : {}),
            };
          }
          return clip;
        });
        break;
      }
      case "set_brand": {
        timeline = freezeLockedMotionStyles(timeline);
        const patch = Object.fromEntries(Object.entries(op.brand)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => [key, value ?? undefined]));
        timeline.version = 2;
        timeline.brand = brandSchema.parse({ ...(op.replace ? {} : timeline.brand), ...patch });
        if (timeline.style) timeline.style = { ...timeline.style, overrides: undefined };
        const appliedBrand = styleBrand(timeline.brand, timeline.style?.colors);
        timeline.background = appliedBrand.background || (timeline.style ? creativeStyle(timeline.style.id, timeline.styleProfiles).tokens.background : timeline.background);
        timeline.clips = timeline.clips.map(c => {
          if (c.kind !== "text" || c.styleLocked || timeline.tracks.find(t => t.id === c.trackId)?.locked) return c;
          const tokens = timeline.style ? creativeStyle(timeline.style.id, timeline.styleProfiles).tokens : undefined;
          return { ...c, ...(appliedBrand.customFont ? { useBrandFont: true, customFont: undefined } : c.useBrandFont ? { useBrandFont: undefined } : {}), fontFamily: appliedBrand.font || tokens?.font || c.fontFamily, color: c.textBackground && c.backgroundOpacity === 1 ? legibleInk(c.backgroundColor, appliedBrand.foreground || tokens?.foreground || c.color) : appliedBrand.foreground || tokens?.foreground || c.color,
            accentColor: c.textBackground && c.backgroundOpacity === 1 ? legibleInk(c.backgroundColor, appliedBrand.accent || tokens?.accent || c.accentColor) : appliedBrand.accent || tokens?.accent || c.accentColor };
        });
        break;
      }
      case "set_effects":
        timeline.version = 2; timeline.clips = timeline.clips.map(c => c.id === op.clipId ? { ...c, effects: op.effects } : c);
        break;
      case "set_animations":
        timeline.version = 2; timeline.clips = timeline.clips.map(c => c.id === op.clipId ? { ...c, animations: op.animations } : c);
        break;
      case "set_transition": {
        for (const id of [op.transition.fromClipId, op.transition.toClipId]) {
          const clip = timeline.clips.find(c => c.id === id);
          if (!clip || timeline.tracks.find(t => t.id === clip.trackId)?.locked) throw new Error("Choose two unlocked visual clips.");
        }
        timeline.version = 2;
        timeline.transitions = [...(timeline.transitions || []).filter(t => t.id !== op.transition.id && t.toClipId !== op.transition.toClipId), op.transition];
        break;
      }
      case "remove_transition": {
        const transition = timeline.transitions?.find(t => t.id === op.transitionId);
        if (!transition) throw new Error("Transition not found.");
        const clip = timeline.clips.find(c => c.id === transition.toClipId);
        if (timeline.tracks.find(t => t.id === clip?.trackId)?.locked) throw new Error("Unlock the transition's layer first.");
        timeline.transitions = timeline.transitions!.filter(t => t.id !== op.transitionId);
        break;
      }
      case "set_audio_settings":
        timeline.audioSettings = op.settings;
        if (op.mode) timeline.mode = op.mode;
        break;
      case "reflow_captions":
        timeline = reflowCaptionLayer(timeline, op.trackId, op.maxWordsPerCaption);
        break;
      case "apply_text_style": {
        const targets = op.clipIds.map(id => timeline.clips.find(clip => clip.id === id));
        if (targets.some(clip => !clip || clip.kind !== "text")) throw new Error("Choose existing text or caption clips.");
        if (targets.some(clip => timeline.tracks.find(track => track.id === clip!.trackId)?.locked)) throw new Error("Unlock the text layer first.");
        timeline.clips = timeline.clips.map(clip => op.clipIds.includes(clip.id) ? { ...clip, ...textPreset(op.stylePreset, timeline) } : clip);
        break;
      }
      case "add_clip":
        if (timeline.tracks.find((t) => t.id === op.clip.trackId)?.locked)
          throw new Error("Unlock the destination layer first.");
        timeline.clips.push(op.clip);
        break;
      case "update_clip":
        if (timeline.tracks.find((t) => t.id === op.changes.trackId)?.locked)
          throw new Error("Unlock the destination layer first.");
        timeline.clips = timeline.clips.map((c) =>
          c.id === op.clipId ? { ...c, ...op.changes } : c,
        );
        break;
      case "remove_clip":
        timeline.clips = timeline.clips.filter((c) => c.id !== op.clipId);
        if (timeline.transitions) timeline.transitions = timeline.transitions.filter(t => t.fromClipId !== op.clipId && t.toClipId !== op.clipId);
        break;
      case "split_clip":
        timeline = splitClip(timeline, op.clipId, op.time, op.newClipId);
        break;
      case "add_track":
        timeline.tracks.push(op.track);
        break;
      case "update_track":
        if (!timeline.tracks.some((t) => t.id === op.trackId))
          throw new Error("Layer not found.");
        timeline.tracks = timeline.tracks.map((t) =>
          t.id === op.trackId ? { ...t, ...op.changes } : t,
        );
        break;
      case "remove_track":
        if (timeline.tracks.find((t) => t.id === op.trackId)?.locked)
          throw new Error("Unlock the layer first.");
        timeline.tracks = timeline.tracks.filter((t) => t.id !== op.trackId);
        timeline.clips = timeline.clips.filter((c) => c.trackId !== op.trackId);
        if (timeline.transitions) timeline.transitions = timeline.transitions.filter(t => timeline.clips.some(c => c.id === t.fromClipId) && timeline.clips.some(c => c.id === t.toClipId));
        break;
      case "reorder_tracks":
        if (
          op.trackIds.length !== timeline.tracks.length ||
          new Set(op.trackIds).size !== timeline.tracks.length ||
          op.trackIds.some((id) => !timeline.tracks.some((t) => t.id === id))
        )
          throw new Error("Include every layer exactly once.");
        timeline.tracks = op.trackIds.map(
          (id) => timeline.tracks.find((t) => t.id === id)!,
        );
        break;
      case "add_captions":
        timeline = addCaptions(timeline, op.cues, op.sourceClipId, op.stylePreset, op.maxWordsPerCaption);
        break;
    }
  }
  return timelineSchema.parse(timeline);
}

/** Freeze inherited values before changing the global theme, preserving locked clips' appearance. */
function freezeLockedMotionStyles(timeline: Timeline): Timeline {
  return { ...timeline, clips: timeline.clips.map(clip => {
    if (clip.kind === "text" && clip.useBrandFont && (clip.styleLocked || timeline.tracks.find(t => t.id === clip.trackId)?.locked)) return { ...clip, useBrandFont: undefined, customFont: timeline.brand?.customFont };
    if (!clip.motion || !(clip.styleLocked || timeline.tracks.find(t => t.id === clip.trackId)?.locked)) return clip;
    const { style, colors, brand } = resolveMotionStyle(clip.motion, timeline), { tokens } = style;
    const styleOverrides = { name: "", background: tokens.background, foreground: tokens.foreground, accent: tokens.accent, font: tokens.font, customFont: null, ...brand };
    return { ...clip, motion: { ...clip.motion, styleId: style.id, styleColors: colors, styleOverrides } };
  }) };
}

export type EditorOperation = z.infer<typeof editorOperationSchema>;
