import { z } from "zod";
import { captionWordSchema, clipSchema, newId, type Timeline } from "./schema.js";
import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";
import { motionSchema } from "./creative-schema.js";
import { applyEditorOperations } from "./operations.js";
import { hyperframesScene } from "./hyperframes-scenes.js";

export const keywordScenePlanSchema = z.object({
  voiceClipId: z.string().min(1).max(100),
  trackId: z.string().min(1).max(100).default("visual"),
  words: z.array(captionWordSchema).min(1).max(5000).optional(),
  beats: z.array(z.object({
    wordIndex: z.number().int().nonnegative(),
    keyword: z.string().min(1).max(200).optional(),
    sceneId: z.enum(HYPERFRAMES_PACKAGES.map(p => p.id) as [string, ...string[]]),
    mediaAssetId: z.string().min(1).max(100).optional(),
    props: motionSchema.shape.props,
  }).strict()).min(1).max(100),
  maxHoldSeconds: z.number().finite().min(.5).max(10).default(1.5),
}).strict();
export type KeywordScenePlan = z.input<typeof keywordScenePlanSchema>;

/** Source word times become frame cuts; narration itself is never moved or retimed. */
export function buildKeywordScenes(timeline: Timeline, raw: KeywordScenePlan) {
  const plan = keywordScenePlanSchema.parse(raw), voice = timeline.clips.find(c => c.id === plan.voiceClipId);
  if (!voice || !["audio", "video"].includes(voice.kind)) throw new Error("Choose the actual audio or video narration clip.");
  const track = timeline.tracks.find(t => t.id === plan.trackId);
  if (!track || track.kind !== "visual" || track.hidden || track.locked) throw new Error("Choose an unlocked, visible visual layer.");
  const words = plan.words || voice.wordTimings;
  if (!words.length) throw new Error("Genuine source word timestamps are required; sentence cues cannot supply keyword cuts.");
  if (words.some((word, i) => word.end <= word.start || i > 0 && word.start < words[i - 1].start)) throw new Error("Word timestamps must have positive durations and be in source order.");
  const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const sourceEnd = voice.trimStart + voice.duration * voice.speed;
  const beats = plan.beats.map((beat, i) => {
    const word = words[beat.wordIndex];
    if (!word || i && beat.wordIndex <= plan.beats[i - 1].wordIndex) throw new Error("Select valid word indices in strictly increasing order, including repeated keywords.");
    if (beat.keyword && normalize(beat.keyword) !== normalize(word.text)) throw new Error(`Keyword ${beat.keyword} does not match word ${beat.wordIndex}: ${word.text}.`);
    if (word.start < voice.trimStart - .000001 || word.start >= sourceEnd) throw new Error(`Word ${beat.wordIndex} lies outside the narration clip's retained source range.`);
    const sourceTime = word.start, timelineTime = voice.start + (sourceTime - voice.trimStart) / voice.speed;
    const startFrame = Math.max(Math.ceil(voice.start * timeline.fps - 1e-8), Math.round(timelineTime * timeline.fps));
    return { ...beat, word: word.text, sourceTime, timelineTime, startFrame };
  });
  const endFrame = Math.round((voice.start + voice.duration) * timeline.fps), minFrames = Math.ceil(.04 * timeline.fps);
  const clips = beats.map((beat, i) => {
    const durationFrames = (beats[i + 1]?.startFrame ?? endFrame) - beat.startFrame;
    if (durationFrames < minFrames) throw new Error(`Keywords ${i + 1} and ${i + 2} are too close after frame rounding. Choose fewer cuts.`);
    const pack = HYPERFRAMES_PACKAGES.find(p => p.id === beat.sceneId)!;
    if (hyperframesScene(pack.id)?.requiredMedia && !beat.mediaAssetId) throw new Error(`${pack.name} needs your image or video asset.`);
    return clipSchema.parse({ id: newId(), kind: "motion", trackId: plan.trackId, name: `${beat.word} · ${pack.name}`, start: beat.startFrame / timeline.fps, duration: durationFrames / timeline.fps,
      motion: { blockId: pack.blockId, htmlPackageId: pack.id, mediaAssetId: beat.mediaAssetId, props: beat.props },
    });
  });
  for (const clip of clips) if (timeline.clips.some(existing => existing.trackId === clip.trackId && existing.start < clip.start + clip.duration - .000001 && existing.start + existing.duration > clip.start + .000001)) throw new Error("Keyword scenes overlap existing clips. Choose an empty visual layer or clear the intended range first.");
  const operations = clips.map(clip => ({ type: "add_clip" as const, clip }));
  applyEditorOperations(timeline, operations);
  const warnings = clips.flatMap((clip, i) => clip.duration > plan.maxHoldSeconds ? [`${beats[i].word}: ${clip.duration.toFixed(2)} s hold. Add another sourced keyword beat if the visual should change sooner.`] : []);
  if (clips[0].start > voice.start + 1 / timeline.fps) warnings.unshift("The first selected keyword starts after narration begins; supply an opening image or select an earlier word.");
  return { operations, beats: beats.map((beat, i) => ({ wordIndex: beat.wordIndex, word: beat.word, sourceTime: beat.sourceTime, timelineTime: beat.timelineTime, startFrame: beat.startFrame, endFrame: Math.round((clips[i].start + clips[i].duration) * timeline.fps), sceneId: beat.sceneId })), warnings, timing: "source word seconds → narration trim/speed → nearest timeline frame" };
}
