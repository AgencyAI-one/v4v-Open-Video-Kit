import { z } from "zod";
import { librarySceneAssetIds, libraryScenePropsSchema } from "./library-scene-props.js";
import { creativeClipFields, transitionSchema, brandSchema, styleBindingSchema } from "./creative-schema.js";
import { sliceAnimations } from "./animation.js";
import { textStyleSchema, textPreset, type TextPresetId } from "./text-style.js";
import { audioSettingsSchema } from "./audio-settings.js";
import { styleProfileSchema } from "./style-profile.js";
import { safeAreaProfileSchema } from "./safe-area.js";
import { audioEnvelopeSchema, sliceAudioEnvelope } from "./audio-envelope.js";
import { captionDefaultsStyle, productionDefaultsSchema, videoLanguageSchema } from "./production-defaults.js";

export const EDITOR_MAX_SECONDS = 3600;
export const EDITOR_AUDIO_MAX_SECONDS = 7200;
export const editorMaxSeconds = (timeline: { mode?: string }) => timeline.mode === "audiobook" ? EDITOR_AUDIO_MAX_SECONDS : EDITOR_MAX_SECONDS;
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9:_-]+$/);
const seconds = z.number().finite().min(0).max(EDITOR_AUDIO_MAX_SECONDS);
const color = z.string().regex(/^#[\da-f]{6}$/i);
export const trackSchema = z
  .object({
    id,
    name: z.string().min(1).max(80),
    kind: z.enum(["visual", "audio", "text"]),
    muted: z.boolean().default(false),
    hidden: z.boolean().default(false),
    locked: z.boolean().default(false),
  })
  .strict();
const speakerId = z.string().max(200).optional();
export const captionWordSchema = z.object({ text: z.string().min(1).max(200), start: z.number().finite().min(0).max(86400), end: z.number().finite().min(0).max(86400), speaker_id: speakerId }).strict().refine(word => word.end >= word.start, "Word end must not precede start.");
export const clipSchema = z
  .object({
    id,
    trackId: id,
    kind: z.enum(["video", "image", "audio", "text", "motion", "shot", "capture"]),
    name: z.string().max(160).default("Clip"),
    assetId: id.optional(),
    start: seconds,
    duration: z.number().finite().min(0.04).max(EDITOR_AUDIO_MAX_SECONDS),
    trimStart: z.number().finite().min(0).max(86400).default(0),
    sourceDuration: z.number().finite().positive().max(86400).optional(),
    speed: z.number().finite().min(0.25).max(4).default(1),
    volume: z.number().finite().min(0).max(2).default(1),
    audioEnvelope: audioEnvelopeSchema.optional(),
    fadeIn: seconds.default(0),
    fadeOut: seconds.default(0),
    opacity: z.number().finite().min(0).max(1).default(1),
    x: z.number().finite().min(-1).max(2).default(0),
    y: z.number().finite().min(-1).max(2).default(0),
    width: z.number().finite().min(0.01).max(3).default(1),
    height: z.number().finite().min(0.01).max(3).default(1),
    rotation: z.number().finite().min(-360).max(360).default(0),
    fit: z.enum(["contain", "cover", "contain-blur"]).default("contain"),
    text: z.string().max(4000).default(""),
    fontSize: z.number().finite().min(8).max(240).default(56),
    ...textStyleSchema.shape,
    ...creativeClipFields,
    wordTimings: z.array(captionWordSchema).max(500).default([]),
    review: z.enum(["unreviewed", "keep", "replace"]).default("unreviewed"),
    note: z.string().max(2000).default(""),
  })
  .strict();
export const timelineSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(2)]),
    title: z.string().trim().min(1).max(160),
    mode: z.enum(["video", "audiobook"]).optional(),
    language: videoLanguageSchema.optional(),
    productionDefaults: productionDefaultsSchema.optional(),
    derivedUi: z.array(z.object({
      assetId: z.string().min(1).max(120), sourceAssetId: z.string().min(1).max(120),
    }).strict()).max(100).optional(),
    audioSettings: audioSettingsSchema.optional(),
    safeAreaProfile: safeAreaProfileSchema.optional(),
    width: z.number().int().min(128).max(1920).multipleOf(2),
    height: z.number().int().min(128).max(1920).multipleOf(2),
    fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]),
    background: color,
    style: styleBindingSchema.optional(),
    styleProfiles: z.array(styleProfileSchema).max(20).optional(),
    brand: brandSchema.optional(),
    transitions: z.array(transitionSchema).max(500).optional(),
    tracks: z.array(trackSchema).min(1).max(24),
    clips: z.array(clipSchema).max(1000),
  })
  .strict()
  .superRefine((timeline, ctx) => {
    const fail = (message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (timeline.safeAreaProfile && timeline.version !== 2) fail("A saved safe-area profile requires timeline version 2.");
    if (
      new Set(timeline.tracks.map((t) => t.id)).size !== timeline.tracks.length
    )
      fail("Track IDs must be unique.");
    if (new Set(timeline.clips.map((c) => c.id)).size !== timeline.clips.length)
      fail("Clip IDs must be unique.");
    if (timeline.styleProfiles && new Set(timeline.styleProfiles.map(profile => profile.id)).size !== timeline.styleProfiles.length) fail("Style profile IDs must be unique.");

    if (timeline.version === 1 && (timeline.fps === 60 || timeline.style || timeline.styleProfiles || timeline.brand || timeline.transitions || timeline.clips.some(c => c.motion || c.shot || c.capture || c.mask || c.effects || c.animations || c.styleLocked !== undefined || ["motion", "shot", "capture"].includes(c.kind)))) fail("Creative features and 60 fps require timeline version 2.");
    for (const clip of timeline.clips) {
      if (clip.audioEnvelope) {
        if (timeline.version !== 2) fail("Audio automation requires timeline version 2.");
        if (!["audio", "video", "shot"].includes(clip.kind)) fail(`Audio automation requires an audio/video source: ${clip.id}.`);
        if (clip.audioEnvelope.timeOffset + clip.duration > clip.audioEnvelope.sourceDuration + .001) fail(`Audio automation ends before clip ${clip.id}. Recalculate or clear it before extending the clip.`);
      }
      if (clip.kind === "audio" && (clip.mask || clip.effects?.length || clip.animations?.length)) fail(`Visual masks, effects and geometry keyframes cannot be applied to audio clip ${clip.id}.`);
      if (clip.kind === "motion" && !clip.motion) fail(`Motion clip ${clip.id} needs its block specification.`);
      if (clip.kind === "shot" && !clip.shot) fail(`Shot ${clip.id} needs a prompt specification.`);
      if (clip.kind === "capture" && !clip.capture) fail(`Capture ${clip.id} needs its source metadata.`);
      if (clip.motion && clip.kind !== "motion") fail(`Motion data belongs on a motion clip: ${clip.id}.`);
      if (clip.motion && (clip.motion.timeOffset || 0) + clip.duration > (clip.motion.sourceDuration || clip.duration) + 0.001) fail(`Motion timing exceeds clip ${clip.id}'s source duration.`);
      if (clip.shot && !["shot", "video"].includes(clip.kind)) fail(`Shot data belongs on a planned or generated video clip: ${clip.id}.`);
      if (clip.shot?.status === "completed" && !(clip.assetId || clip.shot.resultAssetId)) fail(`Completed shot ${clip.id} needs its result asset.`);
      if (new Set(clip.animations?.map(a => a.property)).size !== (clip.animations?.length || 0)) fail(`Duplicate animation properties on ${clip.id}.`);
      if (clip.animations?.some(a => a.keyframes.some(k => k.time > (a.sourceDuration || clip.duration) + 0.001) || (a.timeOffset || 0) + clip.duration > (a.sourceDuration || clip.duration) + 0.001)) fail(`Keyframes exceed clip ${clip.id}'s duration.`);
      const track = timeline.tracks.find((t) => t.id === clip.trackId);
      if (
        !track ||
        track.kind !==
          (clip.kind === "text"
            ? "text"
            : clip.kind === "audio"
              ? "audio"
              : "visual")
      )
        fail(`Clip ${clip.id} needs a matching track.`);
      if (["video", "image", "audio", "capture"].includes(clip.kind) && !clip.assetId)
        fail(`Clip ${clip.id} needs an assetId.`);
      if (clip.start + clip.duration > editorMaxSeconds(timeline) + 0.001)
        fail(timeline.mode === "audiobook" ? "Audiobooks support up to two hours." : "Video timelines support up to one hour.");
      if (clip.fadeIn + clip.fadeOut > clip.duration + 0.001)
        fail(`Fades exceed clip ${clip.id}'s duration.`);
      if (
        (["video", "audio", "shot"].includes(clip.kind) || Boolean(clip.motion?.mediaAssetId)) &&
        clip.sourceDuration &&
        clip.trimStart + clip.duration * clip.speed > clip.sourceDuration + 0.05
      )
        fail(`Clip ${clip.id} extends beyond its source.`);
    }
    if (timeline.transitions) {
      if (new Set(timeline.transitions.map(t => t.id)).size !== timeline.transitions.length) fail("Transition IDs must be unique.");
      if (new Set(timeline.transitions.map(t => t.toClipId)).size !== timeline.transitions.length) fail("Only one incoming transition is allowed per clip.");
      if (new Set(timeline.transitions.map(t => t.fromClipId)).size !== timeline.transitions.length) fail("Only one outgoing transition is allowed per clip.");
      for (const clip of timeline.clips) {
        const incoming = timeline.transitions.find(t => t.toClipId === clip.id);
        const outgoing = timeline.transitions.find(t => t.fromClipId === clip.id);
        if (incoming && outgoing && (incoming.duration + outgoing.duration) / 2 > clip.duration + 0.001) fail(`Transition windows overlap on clip ${clip.id}. Shorten a transition.`);
      }
      for (const transition of timeline.transitions) {
        const a = timeline.clips.find(c => c.id === transition.fromClipId), b = timeline.clips.find(c => c.id === transition.toClipId);
        if (!a || !b || a.id === b.id || ["text", "audio"].includes(a.kind) || ["text", "audio"].includes(b.kind)) {
          fail(`Transition "${transition.id}" requires two different visual clips.`); continue;
        }
        if (a.trackId !== b.trackId) {
          fail(`Transition "${transition.id}" joins "${a.id}" and "${b.id}" on different tracks. Move both clips to the same visual track.`); continue;
        }
        if (Math.abs(a.start + a.duration - b.start) > 0.001) fail(`Transition "${transition.id}" requires adjacent clips. Trim or move the clips first.`);
        if (transition.duration / 2 > Math.min(a.duration, b.duration)) fail(`Transition "${transition.id}" exceeds the clip handles. Shorten the transition.`);
      }
    }
  });
export type Timeline = z.infer<typeof timelineSchema>;
export type EditorClip = z.infer<typeof clipSchema>;
export type EditorTrack = z.infer<typeof trackSchema>;
export type EditorMedia = {
  id: string;
  kind: "video" | "image" | "audio";
  name: string;
  url: string;
  duration: number;
  width?: number;
  height?: number;
  thumbnailUrl?: string;
};
export type EditorProject = {
  id: string;
  access?: "owner" | "read" | "write";
  revision: number;
  timeline: Timeline;
  updatedAt: string;
  media: EditorMedia[];
};
export const newId = (): string => crypto.randomUUID();
export function emptyTimeline(mode: "video" | "audiobook" = "video"): Timeline {
  return timelineSchema.parse({
    version: 1,
    title: mode === "audiobook" ? "Untitled audiobook" : "Untitled film",
    ...(mode === "audiobook" ? { mode, audioSettings: { metadata: { genre: "Audiobook" } } } : {}),
    width: 1080,
    height: 1920,
    fps: 30,
    background: "#101014",
    tracks: [
      { id: "visual", name: "Video", kind: "visual" },
      { id: "overlay", name: "Overlays", kind: "visual" },
      { id: "titles", name: "Titles & captions", kind: "text" },
      { id: "voice", name: "Voiceover", kind: "audio" },
      { id: "music", name: "Music", kind: "audio" },
    ],
    clips: [],
  });
}
export const timelineDuration = (timeline: Timeline) =>
  Math.max(0, ...timeline.clips.map((c) => c.start + c.duration));
export const timelineMediaIds = (timeline: Timeline) => [...new Set([
  ...timeline.clips.flatMap(clip => clip.motion?.blockId === "library" ? librarySceneAssetIds(clip.motion.props) : []),
  ...timeline.clips.flatMap(clip => clip.assetId ? [clip.assetId] : []),
  ...timeline.clips.flatMap(clip => [clip.motion?.mediaAssetId, clip.motion?.styleOverrides?.logoAssetId, clip.shot?.resultAssetId].filter((id): id is string => Boolean(id))),
  ...(timeline.derivedUi || []).flatMap(item => [item.assetId, item.sourceAssetId]),
  ...(timeline.brand?.logoAssetId ? [timeline.brand.logoAssetId] : []),
  ...(timeline.style?.overrides?.logoAssetId ? [timeline.style.overrides.logoAssetId] : []),
  ...(timeline.audioSettings?.coverAssetId ? [timeline.audioSettings.coverAssetId] : []),
])];
export const roundTime = (value: number, fps = 30) =>
  Math.round(value * fps) / fps;
/** Remap every media reference when moving a project between storage providers. */
export function remapTimelineMedia(timeline: Timeline, ids: ReadonlyMap<string, string>): Timeline {
  const result = structuredClone(timeline);
  const replace = (id: string) => { const mapped = ids.get(id); if (!mapped) throw new Error(`Missing imported media: ${id}`); return mapped; };
  for (const clip of result.clips) {
    if (clip.assetId) clip.assetId = replace(clip.assetId);
    if (clip.motion?.mediaAssetId) clip.motion.mediaAssetId = replace(clip.motion.mediaAssetId);
    if (clip.motion?.blockId === "library") {
      const props = libraryScenePropsSchema.parse(clip.motion.props);
      clip.motion.props.assetIds = props.assetIds.map(replace);
      clip.motion.props.nodes = props.nodes.map(node => node.assetId ? { ...node, assetId: replace(node.assetId) } : node);
    }
    if (clip.motion?.styleOverrides?.logoAssetId) clip.motion.styleOverrides.logoAssetId = replace(clip.motion.styleOverrides.logoAssetId);
    if (clip.shot?.resultAssetId) clip.shot.resultAssetId = replace(clip.shot.resultAssetId);
  }
  if (result.derivedUi) result.derivedUi = result.derivedUi.map(item => ({ assetId: replace(item.assetId), sourceAssetId: replace(item.sourceAssetId) }));
  if (result.brand?.logoAssetId) result.brand.logoAssetId = replace(result.brand.logoAssetId);
  if (result.style?.overrides?.logoAssetId) result.style.overrides.logoAssetId = replace(result.style.overrides.logoAssetId);
  if (result.audioSettings?.coverAssetId) result.audioSettings.coverAssetId = replace(result.audioSettings.coverAssetId);
  return timelineSchema.parse(result);
}
export function clipGain(clip: EditorClip, localTime: number) {
  return Math.max(
    0,
    Math.min(
      1,
      clip.fadeIn ? localTime / clip.fadeIn : 1,
      clip.fadeOut ? (clip.duration - localTime) / clip.fadeOut : 1,
    ),
  );
}
export function splitClip(
  timeline: Timeline,
  clipId: string,
  time: number,
  nextId = newId(),
): Timeline {
  const clip = timeline.clips.find((c) => c.id === clipId);
  if (!clip || timeline.tracks.find((t) => t.id === clip.trackId)?.locked)
    throw new Error("Select an unlocked clip.");
  const leftDuration = roundTime(time - clip.start, timeline.fps);
  if (
    leftDuration < 1 / timeline.fps + 0.01 ||
    clip.duration - leftDuration < 1 / timeline.fps + 0.01
  )
    throw new Error("Place the playhead inside the clip to split it.");
  const timedText = clip.kind === "text" && clip.wordTimings.length > 0 && clip.wordTimings.map(word => word.text).join(" ") === clip.text.trim().replace(/\s+/g, " ");
  const left = {
    ...clip,
    ...(timedText ? { text: clip.wordTimings.filter(word => word.start < leftDuration).map(word => word.text).join(" ") } : {}),
    duration: leftDuration,
    ...(clip.motion ? { motion: { ...clip.motion, sourceDuration: clip.motion.sourceDuration || clip.duration } } : {}),
    ...(clip.animations ? { animations: sliceAnimations(clip.animations, 0, clip.duration) } : {}),
    wordTimings: clip.wordTimings.filter(word => word.start < leftDuration).map(word => ({ ...word, end: Math.min(word.end, leftDuration) })),
    fadeIn: Math.min(clip.fadeIn, leftDuration),
    fadeOut: 0,
  };
  const right = {
    ...clip,
    ...(timedText ? { text: clip.wordTimings.filter(word => word.end > leftDuration || word.start === leftDuration).map(word => word.text).join(" ") } : {}),
    id: nextId,
    start: clip.start + leftDuration,
    wordTimings: clip.wordTimings.filter(word => word.end > leftDuration || word.start === leftDuration).map(word => ({ ...word, start: Math.max(0, word.start - leftDuration), end: word.end - leftDuration })),
    duration: clip.duration - leftDuration,
    ...(clip.motion ? { motion: { ...clip.motion, timeOffset: (clip.motion.timeOffset || 0) + leftDuration, sourceDuration: clip.motion.sourceDuration || clip.duration } } : {}),
    ...(clip.animations ? { animations: sliceAnimations(clip.animations, leftDuration, clip.duration) } : {}),
    ...(clip.audioEnvelope ? { audioEnvelope: sliceAudioEnvelope(clip.audioEnvelope, leftDuration) } : {}),
    trimStart:
      clip.trimStart +
      (["video", "audio", "shot"].includes(clip.kind) || clip.motion?.mediaAssetId
        ? leftDuration * clip.speed
        : 0),
    fadeIn: 0,
    fadeOut: Math.min(clip.fadeOut, clip.duration - leftDuration),
  };
  return timelineSchema.parse({
    ...timeline,
    clips: timeline.clips.flatMap((c) =>
      c.id === clipId ? [left, right] : [c],
    ),
    ...(timeline.transitions ? { transitions: timeline.transitions.map(t => t.fromClipId === clipId ? { ...t, fromClipId: nextId } : t) } : {}),
  });
}
export function addMediaClip(
  timeline: Timeline,
  media: EditorMedia,
  start: number,
  trackId?: string,
): Timeline {
  const kind = media.kind === "audio" ? "audio" : "visual";
  const track =
    timeline.tracks.find(
      (t) => t.id === trackId && t.kind === kind && !t.locked,
    ) || timeline.tracks.find((t) => t.kind === kind && !t.locked);
  if (!track) throw new Error(`Add an unlocked ${kind} layer first.`);
  const duration = media.kind === "image" ? 5 : media.duration;
  if (!duration || !Number.isFinite(duration))
    throw new Error("Could not read media duration. Try another file.");
  const clip = clipSchema.parse({
    id: newId(),
    trackId: track.id,
    kind: media.kind,
    name: media.name,
    assetId: media.id,
    start: media.kind === "audio" ? start : roundTime(start, timeline.fps),
    duration: Math.min(duration, editorMaxSeconds(timeline) - start),
    ...(media.kind !== "image" ? { sourceDuration: duration } : {}),
  });
  return timelineSchema.parse({
    ...timeline,
    clips: [...timeline.clips, clip],
  });
}

/** Append in the caller's order; keep other voices/layers and pauses intact. */
export function appendAudioClips(timeline: Timeline, media: EditorMedia[], trackId: string, gap = 0): Timeline {
  z.number().finite().min(0).max(60).parse(gap);
  const track = timeline.tracks.find(track => track.id === trackId);
  if (!track || track.kind !== "audio" || track.locked) throw new Error("Choose an unlocked audio layer.");
  let next = timeline;
  let start = Math.max(0, ...timeline.clips.filter(clip => clip.trackId === trackId).map(clip => clip.start + clip.duration));
  for (const item of media) {
    if (item.kind !== "audio" || !Number.isFinite(item.duration) || item.duration <= 0) throw new Error("Choose audio files with a known duration.");
    if (next.clips.some(clip => clip.trackId === trackId)) start += gap;
    if (start + item.duration > editorMaxSeconds(timeline)) throw new Error("These audio clips exceed the project duration limit. Split the book into parts.");
    next = addMediaClip(next, item, start, trackId);
    start = next.clips.at(-1)!.start + next.clips.at(-1)!.duration;
  }
  return next;
}

export const captionSchema = z
  .object({
    start: z.number().finite().min(0).max(86400),
    end: z.number().finite().min(0).max(86400),
    text: z.string().trim().min(1).max(1000),
    speaker_id: speakerId,
    words: z.array(captionWordSchema).max(500).optional(),
  })
  .strict()
  .refine((c) => c.end > c.start, "Caption end must follow start.");
export type Caption = z.infer<typeof captionSchema>;

/** Re-group only genuine timed words. Untimed SRT lines keep their original timing. */
export function groupTimedCaption(cue: Caption, maxWords = 3): Caption[] {
  const words = cue.words;
  if (!words?.length || words.length <= maxWords || words.map(word => word.text).join(" ") !== cue.text.trim().replace(/\s+/g, " ") ||
    words.some((word, i) => i > 0 && word.start < words[i - 1].start)) return [cue];
  const groups: Caption[] = [];
  let from = 0;
  while (from < words.length) {
    let to = Math.min(words.length, from + maxWords);
    const start = from === 0 ? cue.start : Math.max(cue.start, words[from].start);
    // Point-timed words stay attached to a visible phrase, never receive invented times.
    while (to < words.length && words[to].start - start < 0.04) to++;
    const end = to === words.length ? cue.end : Math.min(cue.end, words[to].start);
    const group = words.slice(from, to);
    if (end - start < 0.04 && groups.length) {
      const previous = groups[groups.length - 1];
      previous.words = [...previous.words!, ...group]; previous.text = previous.words.map(word => word.text).join(" "); previous.end = cue.end;
    } else groups.push({ start, end, text: group.map(word => word.text).join(" "), words: group });
    from = to;
  }
  return groups;
}

export function reflowCaptionLayer(timeline: Timeline, trackId: string, maxWords = 3): Timeline {
  z.number().int().min(1).max(8).parse(maxWords);
  const track = timeline.tracks.find(track => track.id === trackId);
  if (!track || track.kind !== "text") throw new Error("Choose a caption layer.");
  if (track.locked) throw new Error("Unlock the caption layer first.");
  if (!timeline.clips.some(clip => clip.trackId === trackId && clip.wordTimings.length)) throw new Error("Short phrases need word timings. Import JSON or transcribe the source first.");
  const clips = timeline.clips.flatMap(clip => {
    if (clip.trackId !== trackId || !clip.wordTimings.length) return [clip];
    const groups = groupTimedCaption({ start: 0, end: clip.duration, text: clip.text, words: clip.wordTimings }, maxWords);
    return groups.map((cue, index) => ({ ...clip, id: index === 0 ? clip.id : newId(), start: clip.start + cue.start, duration: cue.end - cue.start,
      text: cue.text, wordTimings: cue.words!.map(word => ({ ...word, start: word.start - cue.start, end: word.end - cue.start })),
      fadeIn: index === 0 ? Math.min(clip.fadeIn, cue.end - cue.start) : 0,
      fadeOut: index === groups.length - 1 ? Math.min(clip.fadeOut, cue.end - cue.start) : 0 }));
  });
  return timelineSchema.parse({ ...timeline, clips });
}

export function addCaptions(
  timeline: Timeline,
  cues: Caption[],
  sourceClipId?: string,
  stylePreset?: TextPresetId,
  maxWordsPerCaption = 3,
): Timeline {
  z.number().int().min(1).max(8).parse(maxWordsPerCaption);
  const source = sourceClipId
    ? timeline.clips.find((c) => c.id === sourceClipId)
    : undefined;
  if (sourceClipId && !source)
    throw new Error("Caption source clip was not found.");
  const trackId = newId();
  const clips = cues.flatMap(raw => groupTimedCaption(captionSchema.parse(raw), maxWordsPerCaption)).flatMap((cue) => {
    const start = source
      ? source.start +
        Math.max(0, (cue.start - source.trimStart) / source.speed)
      : cue.start;
    const end = source
      ? Math.min(
          source.start + source.duration,
          source.start + (cue.end - source.trimStart) / source.speed,
        )
      : cue.end;
    if (end - start < 0.04) return [];
    const wordTimings = (cue.words || []).flatMap(word => {
      const wordStart = source ? source.start + (word.start - source.trimStart) / source.speed : word.start;
      const wordEnd = source ? source.start + (word.end - source.trimStart) / source.speed : word.end;
      const from = Math.max(start, wordStart), to = Math.min(end, wordEnd);
      const pointInside = wordStart === wordEnd && wordStart >= start && wordStart <= end;
      return to > from || pointInside ? [{ text: word.text, start: from - start, end: to - start, ...(word.speaker_id ? { speaker_id: word.speaker_id } : {}) }] : [];
    });
    const timedText = cue.words?.length && cue.words.map(word => word.text).join(" ") === cue.text.trim().replace(/\s+/g, " ");
    return [
      clipSchema.parse({
        id: newId(),
        trackId,
        kind: "text",
        name: "Caption",
        text: timedText ? wordTimings.map(word => word.text).join(" ") : cue.text,
        start,
        duration: end - start,
        x: 0.06,
        y: 0.62,
        width: 0.88,
        height: 0.24,
        fontSize: 90,
        ...(stylePreset || !timeline.productionDefaults?.captions ? textPreset(stylePreset || "word-pop", timeline) : captionDefaultsStyle(timeline.productionDefaults.captions, timeline)),
        wordTimings,
      }),
    ];
  });
  if (!clips.length) throw new Error("No captions overlap the selected clip.");
  return timelineSchema.parse({
    ...timeline,
    tracks: [
      ...timeline.tracks,
      trackSchema.parse({ id: trackId, name: "Captions", kind: "text" }),
    ],
    clips: [...timeline.clips, ...clips],
  });
}
export function parseCaptionImport(text: string): Caption[] {
  if (!text.trim().startsWith("{")) return parseSrt(text);
  let json: unknown;
  try { json = JSON.parse(text); }
  catch { throw new Error("Invalid caption JSON. Paste the complete JSON downloaded from Lab."); }
  // Strip export metadata but validate every timestamp; never invent alignment.
  const word = z.object({ text: z.string(), start: z.number(), end: z.number(), speaker_id: speakerId });
  const document = z.object({
    time_unit: z.literal("seconds").optional(),
    cues: z.array(z.object({ start: z.number(), end: z.number(), text: z.string(), words: z.array(word).optional(), speaker_id: speakerId })).min(1).max(2000)
  }).safeParse(json);
  if (!document.success) throw new Error("Use caption JSON with cues and word start/end times in seconds.");
  return document.data.cues.map(cue => captionSchema.parse(cue));
}

export function parseSrt(text: string): Caption[] {
  const stamp = (value: string) => {
    const [h, m, s] = value.replace(",", ".").split(":").map(Number);
    return h * 3600 + m * 60 + s;
  };
  const cues = text
    .replace(/\r/g, "")
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split("\n");
      const index = lines.findIndex((line) => line.includes("-->"));
      const match = lines[index]?.match(
        /(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})/,
      );
      if (!match)
        throw new Error("Use SRT subtitles with HH:MM:SS,mmm timestamps.");
      return captionSchema.parse({
        start: stamp(match[1]),
        end: stamp(match[2]),
        text: lines.slice(index + 1).join("\n"),
      });
    });
  if (!cues.length) throw new Error("No captions found.");
  return cues;
}
export function toSrt(timeline: Timeline) {
  const timestamp = (s: number) =>
    new Date(Math.round(s * 1000))
      .toISOString()
      .slice(11, 23)
      .replace(".", ",");
  return timeline.clips
    .filter(
      (c) =>
        c.kind === "text" &&
        !timeline.tracks.find((t) => t.id === c.trackId)?.hidden,
    )
    .sort((a, b) => a.start - b.start)
    .map(
      (c, i) =>
        `${i + 1}\n${timestamp(c.start)} --> ${timestamp(c.start + c.duration)}\n${c.text}`,
    )
    .join("\n\n");
}

/** Upgrade is explicit and lossless; v1 input is never modified. */
export function upgradeTimeline(raw: unknown): Timeline {
  const timeline = timelineSchema.parse(raw);
  return timelineSchema.parse({ ...timeline, version: 2 });
}
export const timelineV1Schema = timelineSchema.refine(t => t.version === 1, "Expected timeline version 1.");
export const timelineV2Schema = timelineSchema.refine(t => t.version === 2, "Expected timeline version 2.");
