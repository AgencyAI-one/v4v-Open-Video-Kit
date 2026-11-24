import { z } from "zod";
import { addCaptions, captionSchema, timelineSchema, type EditorClip, type Timeline } from "./schema.js";
import { clipAtTime } from "./animation.js";
import { resolveSafeArea, type SafeAreaProfileBinding } from "./safe-area.js";
import { editorialCropWarnings } from "./editorial-photo.js";
import { libraryScenePropsSchema } from "./library-scene-props.js";
import { checkTimeline } from "./check.js";
import { isLibraryLandscape, isLibraryLandscapeOnly } from "./library-scene-plan.js";
import { videoLanguageSchema } from "./production-defaults.js";

export const reframeDimensionsSchema = z.object({ width: timelineSchema.shape.width, height: timelineSchema.shape.height });
const within = (position: number, size: number, inset: number, limit: number) => Math.max(inset, Math.min(limit - size, position));

const geometryProperties = new Set(["x", "y", "width", "height", "rotation", "scale"]);
const isFullBleed = (clip: EditorClip) => clip.x === 0 && clip.y === 0 && clip.width === 1 && clip.height === 1;
const hasFrameMedia = (clip: EditorClip) => ["image", "video", "capture", "shot"].includes(clip.kind) && Boolean(clip.assetId || clip.shot?.resultAssetId);

function frameGeometryIssue(clip: EditorClip, width: number, height: number, fps: number, fullBleed: boolean) {
  const last = Math.max(0, (Math.ceil((clip.start + clip.duration) * fps - 1e-8) - 1) / fps - clip.start);
  const times = new Set([0, last / 2, last]);
  for (const track of clip.animations ?? []) {
    for (const key of track.keyframes) {
      const time = key.time - (track.timeOffset || 0);
      if (time > 0 && time < last) times.add(time);
    }
  }
  let clipped = false;
  for (const time of times) {
    const frame = clipAtTime(clip, time);
    if (frame.opacity < .05) continue;
    const angle = frame.rotation * Math.PI / 180;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const cx = (frame.x + frame.width / 2) * width, cy = (frame.y + frame.height / 2) * height;
    const hw = frame.width * width * frame.scale / 2, hh = frame.height * height * frame.scale / 2;
    const rx = Math.abs(cos) * hw + Math.abs(sin) * hh, ry = Math.abs(sin) * hw + Math.abs(cos) * hh;
    if (cx + rx <= 0 || cx - rx >= width || cy + ry <= 0 || cy - ry >= height) return "The clip moves completely outside the destination frame.";
    if (fullBleed && hasFrameMedia(clip) && !clip.mask) {
      for (const x of [0, width]) for (const y of [0, height]) {
        if (Math.abs((x - cx) * cos + (y - cy) * sin) > hw + .5 || Math.abs((y - cy) * cos - (x - cx) * sin) > hh + .5) {
          return "The clip's position, scale or rotation leaves part of the destination frame uncovered.";
        }
      }
    } else if (!fullBleed && (cx - rx < -.5 || cx + rx > width + .5 || cy - ry < -.5 || cy + ry > height + .5)) clipped = true;
  }
  return clipped ? "The clip's position or rotation extends past the destination frame." : undefined;
}

export function reframeTimeline(timeline: Timeline, raw: z.input<typeof reframeDimensionsSchema>, media: ReadonlyArray<{ id: string; width?: number; height?: number }> = []) {
  const dimensions = reframeDimensionsSchema.parse(raw);
  if (timeline.mode === "audiobook") throw new Error("Reframing requires a video timeline.");
  const { width, height } = dimensions;
  const ratio = width / height;
  const profileId = Math.abs(ratio - 16 / 9) < .005 ? "editorial-landscape" : Math.abs(ratio - 9 / 16) < .005 ? "editorial-portrait" : ratio === 1 ? "editorial-square" : Math.abs(ratio - .8) < .005 ? "editorial-feed" : null;
  const safeAreaProfile: SafeAreaProfileBinding | undefined = profileId ? { id: profileId, version: 1 } : undefined;
  const target = { ...timeline, version: 2 as const, width, height, safeAreaProfile };
  const { safeArea, minFontSize } = resolveSafeArea(target);
  const shortScale = Math.min(width, height) / Math.min(timeline.width, timeline.height);
  const cannotFit: { clipId: string; reason: string; annotationIndex?: number }[] = [];
  const hidden = new Set(timeline.tracks.filter(track => track.hidden).map(track => track.id));
  const clips = timeline.clips.map(clip => {
    if (clip.kind === "audio") return clip;
    const warn = (reason: string) => { if (!hidden.has(clip.trackId)) cannotFit.push({ clipId: clip.id, reason }); };
    if (clip.motion?.blockId === "library" && isLibraryLandscapeOnly(clip.motion.props.recipeId) && !isLibraryLandscape(width, height)) {
      warn("This library composition requires a 16:9 canvas.");
      return clip;
    }
    const fullBleed = isFullBleed(clip);
    const targetClip = fullBleed && hasFrameMedia(clip) && !clip.mask && clip.fit === "contain" && width * timeline.height !== height * timeline.width
      ? { ...clip, fit: "contain-blur" as const }
      : clip;
    const motionGeometry = clip.animations?.some(track => geometryProperties.has(track.property));
    if (motionGeometry || clip.rotation) {
      const issue = frameGeometryIssue(targetClip, width, height, timeline.fps, fullBleed);
      if (issue) warn(issue);
      return targetClip;
    }
    if (fullBleed && clip.kind !== "text") return targetClip;
    const safeWidth = 1 - safeArea.left - safeArea.right, safeHeight = 1 - safeArea.top - safeArea.bottom;
    const boxWidth = Math.max(.01, Math.min(safeWidth, clip.width * timeline.width * shortScale / width));
    const boxHeight = Math.max(.01, Math.min(safeHeight, clip.height * timeline.height * shortScale / height));
    const fontSize = clip.kind === "text" ? Math.max(8, Math.min(240, clip.fontSize * shortScale)) : clip.fontSize;
    if (clip.kind === "text" && clip.text.trim()) {
      const explicitLines = clip.text.split("\n").length;
      if (explicitLines * fontSize * clip.lineHeight > boxHeight * height) {
        warn("The text's existing lines exceed the destination text box height.");
      } else if (fontSize < minFontSize * Math.min(width, height) / 1080) {
        warn("The text is smaller than the destination safe area's minimum font size.");
      }
    }
    return { ...clip, width: boxWidth, height: boxHeight, x: within(clip.x + (clip.width - boxWidth) / 2, boxWidth, safeArea.left, 1 - safeArea.right),
      y: within(clip.y + (clip.height - boxHeight) / 2, boxHeight, safeArea.top, 1 - safeArea.bottom), fontSize };
  });
  const sizes = new Map(media.map(item => [item.id, item]));
  for (const clip of clips) {
    if (clip.motion?.blockId !== "library" || hidden.has(clip.trackId) || !clip.motion.props.editorial) continue;
    const props = libraryScenePropsSchema.safeParse(clip.motion.props);
    if (!props.success) continue;
    for (const warning of editorialCropWarnings(target, clip, props.data, sizes.get(props.data.assetIds[0]))) {
      cannotFit.push({ clipId: clip.id, reason: warning.message, annotationIndex: warning.index });
    }
  }
  return { timeline: timelineSchema.parse({ ...target, title: `${timeline.title.slice(0, 140)} · ${width}×${height}`, clips }), cannotFit };
}

export function summarizeTimelineEdit(before: Timeline, after: Timeline, revision: number, assetIds?: Iterable<string>) {
  const existing = new Map(before.clips.map(clip => [clip.id, JSON.stringify(clip)]));
  const current = new Set(after.clips.map(clip => clip.id));
  return { revision, createdClipIds: after.clips.filter(clip => !existing.has(clip.id)).map(clip => clip.id),
    changedClipIds: after.clips.filter(clip => existing.has(clip.id) && existing.get(clip.id) !== JSON.stringify(clip)).map(clip => clip.id),
    removedClipIds: before.clips.filter(clip => !current.has(clip.id)).map(clip => clip.id),
    issues: checkTimeline(after, assetIds).issues };
}

const displayFields = new Set(["title", "subtitle", "caption", "text", "label", "heading", "headline", "body", "cta", "eyebrow", "kicker", "quote", "author", "source", "items", "labels", "steps", "text1", "text2", "text3"]);
export function listTranslatableText(timeline: Timeline) {
  const content = timeline.clips.flatMap(clip => {
    const fields = clip.kind === "text" && clip.text.trim() ? [{ id: `${clip.id}/text`, text: clip.text }] : [];
    for (const [key, value] of Object.entries(clip.motion?.props || {})) {
      if (!displayFields.has(key)) continue;
      if (typeof value === "string" && value.trim()) fields.push({ id: `${clip.id}/props/${key}`, text: value });
      if (Array.isArray(value)) value.forEach((item, index) => {
        if (typeof item === "string" && item.trim()) fields.push({ id: `${clip.id}/props/${key}/${index}`, text: item });
      });
    }
    return fields;
  });
  return content;
}

export const languageVersionInputSchema = z.object({
  language: videoLanguageSchema,
  translations: z.record(z.string().max(200), z.string().trim().min(1).max(4000)).optional(),
  narration: z.object({ clipId: z.string().min(1).max(100), assetId: z.string().min(1).max(100), cues: z.array(captionSchema).min(1).max(1000) }).strict().optional(),
}).strict();

/** Bind reviewed translation and real narration timings to a new version of the original timeline. */
export function planLanguageVersion(timeline: Timeline, raw: z.input<typeof languageVersionInputSchema>, narrationDuration?: number) {
  const input = languageVersionInputSchema.parse(raw), text = listTranslatableText(timeline);
  const translations = input.translations || {};
  const expected = new Set(text.map(item => item.id));
  if (Object.keys(translations).some(id => !expected.has(id))) throw new Error("A translation field no longer exists. Refresh the source version.");
  const narrationInput = input.narration, voice = narrationInput && timeline.clips.find(clip => clip.id === narrationInput.clipId && clip.kind === "audio");
  if (narrationInput && (!voice || !narrationDuration || narrationDuration < .04)) throw new Error("Choose the source voice clip and an owned audio file with measurable duration.");
  if (narrationInput && narrationInput.cues.some(cue => cue.end > narrationDuration! + .01 || cue.words?.some(word => word.end > narrationDuration! + .01))) throw new Error("Caption times exceed the measured replacement narration.");
  const mapTime = voice && narrationDuration ? (time: number) => time <= voice.start ? time : time >= voice.start + voice.duration ? time + narrationDuration - voice.duration : voice.start + (time - voice.start) * narrationDuration / voice.duration : (time: number) => time;
  const captionIds = new Set(timeline.clips.filter(clip => clip.kind === "text" && (clip.wordTimings.length || timeline.tracks.some(track => track.id === clip.trackId && /^captions?$/i.test(track.name)))).map(clip => clip.id));
  const missingText = text.filter(item => !translations[item.id] && !(voice && captionIds.has(item.id.split("/")[0])));
  const clips = timeline.clips.flatMap(clip => {
    if (voice && captionIds.has(clip.id)) return [];
    const next = { ...clip };
    const localized = translations[`${clip.id}/text`];
    if (localized) { next.text = localized; next.wordTimings = []; }
    if (clip.motion) {
      next.motion = { ...clip.motion, props: { ...clip.motion.props } };
      for (const [key, value] of Object.entries(clip.motion.props)) {
        const translated = translations[`${clip.id}/props/${key}`];
        if (translated) next.motion.props[key] = translated;
        if (Array.isArray(value) && value.every(item => typeof item === "string")) next.motion.props[key] = value.map((item, index) => translations[`${clip.id}/props/${key}/${index}`] || item);
      }
    }
    if (!voice || !narrationInput || !narrationDuration) return [next];
    if (clip.id === voice.id) return [{ ...next, assetId: narrationInput.assetId, sourceDuration: narrationDuration, trimStart: 0, speed: 1, duration: narrationDuration,
      audioEnvelope: undefined, fadeIn: Math.min(clip.fadeIn, narrationDuration / 2), fadeOut: Math.min(clip.fadeOut, narrationDuration / 2) }];
    const start = mapTime(clip.start), duration = mapTime(clip.start + clip.duration) - start;
    const factor = duration / clip.duration;
    const sourceTimed = clip.kind === "video" || clip.kind === "audio" || clip.kind === "shot" || Boolean(clip.motion?.mediaAssetId && clip.sourceDuration);
    const speed = sourceTimed ? clip.speed / factor : clip.speed;
    if (duration < .04 - .000001 || speed < .25 || speed > 4) throw new Error(`Retiming clip ${clip.id} would exceed its supported duration or playback speed.`);
    const animations = clip.animations?.map(animation => ({ ...animation, timeOffset: animation.timeOffset === undefined ? undefined : animation.timeOffset * factor,
      sourceDuration: animation.sourceDuration === undefined ? undefined : animation.sourceDuration * factor,
      keyframes: animation.keyframes.map(frame => ({ ...frame, time: frame.time * factor })) }));
    const audioEnvelope = clip.audioEnvelope && { ...clip.audioEnvelope, sourceDuration: clip.audioEnvelope.sourceDuration * factor, timeOffset: clip.audioEnvelope.timeOffset * factor,
      points: clip.audioEnvelope.points.map(point => ({ ...point, time: point.time * factor })) };
    const motion = next.motion && { ...next.motion, timeOffset: next.motion.timeOffset === undefined ? undefined : next.motion.timeOffset * factor,
      sourceDuration: next.motion.sourceDuration === undefined ? undefined : next.motion.sourceDuration * factor };
    return [{ ...next, start, duration: Math.max(.04, duration), speed, fadeIn: clip.fadeIn * factor, fadeOut: clip.fadeOut * factor, motion, animations, audioEnvelope }];
  });
  const transitions = timeline.transitions?.map(transition => {
    const next = timeline.clips.find(clip => clip.id === transition.toClipId)!;
    const half = transition.duration / 2;
    return { ...transition, duration: Math.max(.04, Math.min(2, mapTime(next.start + half) - mapTime(next.start - half))) };
  });
  const version = timelineSchema.parse({ ...timeline, version: 2, title: `${timeline.title.slice(0, 120)} · ${input.language}`, language: input.language, clips, transitions });
  const result = narrationInput ? addCaptions(version, narrationInput.cues, narrationInput.clipId) : version;
  return { timeline: result, missingText };
}
