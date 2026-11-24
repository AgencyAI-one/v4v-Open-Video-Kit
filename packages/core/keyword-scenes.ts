import { creativeStyle } from "./library.js";
import { z } from "zod";
import { captionWordSchema, clipSchema, newId, type Timeline } from "./schema.js";
import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";
import { motionSchema, transitionSchema } from "./creative-schema.js";
import { applyEditorOperations } from "./operations.js";
import { hyperframesScene } from "./hyperframes-scenes.js";

const beatTransitionSchema = transitionSchema.pick({ kind: true, duration: true, easing: true });
export const keywordScenePlanSchema = z.object({
  voiceClipId: z.string().min(1).max(100),
  trackId: z.string().min(1).max(100).default("visual"),
  words: z.array(captionWordSchema).min(1).max(5000).optional(),
  transition: beatTransitionSchema.optional(),
  beats: z.array(z.object({
    wordIndex: z.number().int().nonnegative(),
    keyword: z.string().min(1).max(200).optional(),
    sceneId: z.enum(HYPERFRAMES_PACKAGES.map(p => p.id) as [string, ...string[]]),
    mediaAssetId: z.string().min(1).max(100).optional(),
    props: motionSchema.shape.props,
    transition: beatTransitionSchema.nullable().optional(),
    continueCard: z.boolean().optional(),
  }).strict()).min(1).max(100),
  cutTiming: z.object({ leadSeconds: z.number().min(0).max(1).default(.1), snapSeconds: z.number().min(.01).max(1).default(.05), minimumSceneSeconds: z.number().min(.04).max(10).default(1.2) }).strict().optional(),
  counterEndAtSentence: z.boolean().default(false),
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
    const cut = plan.cutTiming ? Math.round((timelineTime - plan.cutTiming.leadSeconds) / plan.cutTiming.snapSeconds) * plan.cutTiming.snapSeconds : timelineTime;
    const startFrame = Math.max(Math.ceil(voice.start * timeline.fps - 1e-8), Math.round(cut * timeline.fps));
    return { ...beat, word: word.text, sourceTime, timelineTime, startFrame };
  });
  const endFrame = Math.round((voice.start + voice.duration) * timeline.fps), minFrames = Math.ceil((plan.cutTiming?.minimumSceneSeconds ?? .04) * timeline.fps - 1e-8);
  const clips = beats.map((beat, i) => {
    const durationFrames = (beats[i + 1]?.startFrame ?? endFrame) - beat.startFrame;
    if (durationFrames < minFrames) throw new Error(`Keywords ${i + 1} and ${i + 2} are too close after frame rounding. Choose fewer cuts.`);
    const pack = HYPERFRAMES_PACKAGES.find(p => p.id === beat.sceneId)!;
    if (hyperframesScene(pack.id)?.requiredMedia && !beat.mediaAssetId) throw new Error(`${pack.name} needs your image or video asset.`);
    // Subtract the frame endpoints so start + duration does not drift just past
    // the narration end (e.g. 1.6 + .8), creating an extra export frame.
    const start = beat.startFrame / timeline.fps, duration = (beats[i + 1]?.startFrame ?? endFrame) / timeline.fps - start;
    const props = { ...beat.props };
    if (plan.counterEndAtSentence && ["hf-color-card", "hf-screen-focus"].includes(pack.id) && typeof props.counterTo === "number" && props.counterDuration === undefined) {
      const counterStart = typeof props.counterStart === "number" ? props.counterStart : 0;
      const sentenceEnd = words.slice(beat.wordIndex).find(word => /[.!?…]["'”’)]*$/.test(word.text));
      const available = duration - counterStart;
      if (sentenceEnd && available >= .6) {
        const end = voice.start + (sentenceEnd.end - voice.trimStart) / voice.speed;
        props.counterDuration = Math.min(available, Math.max(.6, Math.min(2.2, end - start - counterStart)));
      }
    }
    return clipSchema.parse({ id: newId(), kind: "motion", trackId: plan.trackId, name: `${beat.word} · ${pack.name}`, start, duration,
      motion: { blockId: pack.blockId, htmlPackageId: pack.id, mediaAssetId: beat.mediaAssetId, props },
    });
  });
  for (let i = 0; i < clips.length; i++) if (beats[i].continueCard) {
    const previous = clips[i - 1], clip = clips[i];
    if (!previous || previous.motion?.htmlPackageId !== "hf-screen-focus" || clip.motion?.htmlPackageId !== "hf-screen-focus" || previous.motion.mediaAssetId !== clip.motion.mediaAssetId) throw new Error("continueCard requires a preceding Screen detail beat with the same media and card crop.");
    if (beats[i].transition) throw new Error("A continued card cannot have an incoming transition. Omit it or use transition:null.");
    const before = previous.motion.props, after = clip.motion.props;
    const geometry = (p: Record<string, unknown>) => [p.cropX ?? .15, p.cropY ?? .2, p.cropWidth ?? .7, p.cropHeight ?? .35, p.card2Crop ?? null, p.card3Crop ?? null, p.maxWidth ?? .85, p.maxHeight ?? .52, p.backgroundCrop ?? null, p.dim ?? .65];
    if (JSON.stringify(geometry(before)) !== JSON.stringify(geometry(after))) throw new Error("continueCard requires identical card crops, card sizes and backdrop settings. Use a normal beat for a new composition.");
    const entrance = typeof before.moveSeconds === "number" ? before.moveSeconds : .65;
    if (!before.holdCard && previous.duration + 1e-8 < entrance) throw new Error("Let the preceding card entrance settle before continueCard: lengthen that beat or shorten its moveSeconds.");
    const firstHighlight = (p: Record<string, unknown>) => [p.highlightX ?? .05, p.highlightY ?? .1, p.highlightWidth ?? .9, p.highlightHeight ?? .8];
    clips[i] = clipSchema.parse({ ...clip, trimStart: previous.trimStart + previous.duration * previous.speed, motion: { ...clip.motion, props: {
      ...after, holdCard: true, highlightFrom: firstHighlight(before), highlightDuration: Math.min(typeof after.highlightDuration === "number" ? after.highlightDuration : .22, clip.duration),
      ...(after.card2Crop ? { card2HighlightFrom: before.card2Highlight ?? [.05, .1, .9, .8] } : {}),
      ...(after.card3Crop ? { card3HighlightFrom: before.card3Highlight ?? [.05, .1, .9, .8] } : {}),
    } } });
  }
  for (const clip of clips) if (timeline.clips.some(existing => existing.trackId === clip.trackId && existing.start < clip.start + clip.duration - .000001 && existing.start + existing.duration > clip.start + .000001)) throw new Error("Keyword scenes overlap existing clips. Choose an empty visual layer or clear the intended range first.");
  const operations = clips.map(clip => ({ type: "add_clip" as const, clip }));
  const styleTransition = timeline.style?.colors ? creativeStyle(timeline.style.id, timeline.styleProfiles).tokens.transition : undefined;
  const defaultTransition = styleTransition && styleTransition !== "cut" ? { kind: styleTransition, duration: .2 } : undefined;
  const transitions = clips.slice(1).flatMap((clip, i) => {
    if (beats[i + 1].continueCard) return [];
    const requested = beats[i + 1].transition === undefined ? plan.transition : beats[i + 1].transition;
    const choice = requested === undefined ? defaultTransition : requested;
    if (!choice) return [];
    // A conservative full-duration cap also prevents neighbouring transition windows from overlapping.
    const duration = Math.floor((Math.min(choice.duration, clips[i].duration, clip.duration) + 1e-8) * timeline.fps) / timeline.fps;
    if (duration < .04) {
      if (requested) throw new Error("The chosen transition is shorter than a renderable frame interval.");
      return [];
    }
    return [{ type: "set_transition" as const, transition: transitionSchema.parse({ ...choice, duration, id: newId(), fromClipId: clips[i].id, toClipId: clip.id }) }];
  });
  if (operations.length + transitions.length > 100) throw new Error("Keep each keyword build within 100 operations (scenes plus transitions). Split the plan into smaller builds.");
  const edits = [...operations, ...transitions];
  applyEditorOperations(timeline, edits);
  const warnings = clips.flatMap((clip, i) => clip.duration > plan.maxHoldSeconds ? [`${beats[i].word}: ${clip.duration.toFixed(2)} s hold. Add another sourced keyword beat if the visual should change sooner.`] : []);
  if (clips[0].start > voice.start + 1 / timeline.fps) warnings.unshift("The first selected keyword starts after narration begins; supply an opening image or select an earlier word.");
  return { operations: edits, beats: beats.map((beat, i) => ({ wordIndex: beat.wordIndex, word: beat.word, sourceTime: beat.sourceTime, timelineTime: beat.timelineTime, startFrame: beat.startFrame, endFrame: Math.round((clips[i].start + clips[i].duration) * timeline.fps), sceneId: beat.sceneId })), warnings, timing: "source word seconds → narration trim/speed → nearest timeline frame" };
}
