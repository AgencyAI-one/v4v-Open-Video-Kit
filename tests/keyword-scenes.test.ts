import { describe, expect, it } from "vitest";
import { buildKeywordScenes } from "../packages/core/keyword-scenes.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";

const film = () => ({ ...emptyTimeline(), version: 2 as const, fps: 24 as const, clips: [clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: "narration", start: 2, trimStart: 1, speed: 2, duration: 3 })] });
const plan = { voiceClipId: "voice", words: [{ text: "France", start: 1.2, end: 1.6 }, { text: "Sweden", start: 3.2, end: 3.8 }, { text: "France", start: 5.2, end: 5.8 }], beats: [
  { wordIndex: 0, keyword: "France", sceneId: "hf-screen-focus", mediaAssetId: "screen", props: { title: "France", cropX: .1, cropY: .1, cropWidth: .5, cropHeight: .4 } },
  { wordIndex: 1, keyword: "Sweden", sceneId: "hf-image-camera", mediaAssetId: "map", props: { title: "Sweden", fromX: .4, fromY: .6, targetX: .6, targetY: .2 } },
  { wordIndex: 2, keyword: "France", sceneId: "hf-color-card", props: { title: "France" } },
] };
describe("keyword-timed assembly", () => {
  it("converts genuine source timestamps through trim/speed into contiguous frame cuts and preserves narration", () => {
    const timeline = film(), original = structuredClone(timeline), result = buildKeywordScenes(timeline, plan);
    expect(result.beats.map(b => [b.startFrame, b.endFrame])).toEqual([[50, 74], [74, 98], [98, 120]]);
    const assembled = applyEditorOperations(timeline, result.operations);
    expect(assembled.clips[0]).toEqual(original.clips[0]); expect(timeline).toEqual(original);
    expect(assembled.clips.slice(1).map(c => c.motion!.htmlPackageId)).toEqual(["hf-screen-focus", "hf-image-camera", "hf-color-card"]);
    expect(assembled.clips[1].motion!.props.cropWidth).toBe(.5);
  });
  it("requires matching ordered word indices and rejects invented or unplayable timing", () => {
    expect(() => buildKeywordScenes(film(), { ...plan, words: undefined })).toThrow("Genuine");
    expect(() => buildKeywordScenes(film(), { ...plan, beats: [{ ...plan.beats[0], wordIndex: 1 }] })).toThrow("does not match");
    expect(() => buildKeywordScenes(film(), { ...plan, words: [{ text: "France", start: .5, end: .8 }], beats: [plan.beats[0]] })).toThrow("outside");
    expect(() => buildKeywordScenes(film(), { ...plan, beats: [plan.beats[1], plan.beats[0]] })).toThrow("increasing");
    expect(() => buildKeywordScenes(film(), { ...plan, words: [{ text: "France", start: 1.2, end: 1.201 }, { text: "Sweden", start: 1.202, end: 1.22 }], beats: plan.beats.slice(0, 2) })).toThrow("too close");
  });
  it("preserves existing edits and locked layers; reports holds rather than fabricating keywords", () => {
    const locked = film(); locked.tracks.find(t => t.id === "visual")!.locked = true;
    expect(() => buildKeywordScenes(locked, plan)).toThrow("unlocked");
    const occupied = film(); occupied.clips.push(clipSchema.parse({ id: "existing", kind: "image", trackId: "visual", start: 2, duration: 1, assetId: "own-image" }));
    expect(() => buildKeywordScenes(occupied, plan)).toThrow("overlap");
    const result = buildKeywordScenes(film(), { ...plan, beats: [plan.beats[0]] });
    expect(result.warnings.some(w => w.includes("hold"))).toBe(true);
    expect(result.operations).toHaveLength(1);
  });
});

it("adds bounded keyword transitions and per-beat overrides without extending the narration", () => {
  const timeline = film(), original = structuredClone(timeline);
  const built = buildKeywordScenes(timeline, { ...plan, transition: { kind: "whip-left", duration: .3 }, beats: [plan.beats[0], plan.beats[1], { ...plan.beats[2], transition: { kind: "zoom-through", duration: 2 } }] });
  const edited = applyEditorOperations(timeline, built.operations);
  expect(edited.transitions?.map(t => t.kind)).toEqual(["whip-left", "zoom-through"]);
  expect(edited.transitions?.[0].duration).toBe(7 / 24);
  expect(edited.transitions?.[1].duration).toBe(22 / 24);
  expect(edited.clips.at(-1)!.start + edited.clips.at(-1)!.duration).toBe(5);
  expect(edited.clips[0]).toEqual(original.clips[0]); expect(timeline).toEqual(original);
  const cuts = buildKeywordScenes(timeline, { ...plan, transition: { kind: "dissolve", duration: .2 }, beats: [plan.beats[0], { ...plan.beats[1], transition: null }, plan.beats[2]] });
  expect(cuts.operations.filter(op => op.type === "set_transition")).toHaveLength(1);
});

it("continues the same card and source time while moving only its highlight", () => {
  const timeline = film(), original = structuredClone(timeline);
  const beats = plan.beats.map((beat, i) => ({ ...beat, sceneId: "hf-screen-focus", mediaAssetId: "screen", continueCard: i > 0, props: { cropX: .1, cropY: .2, cropWidth: .7, cropHeight: .5, backgroundCrop: [.1, .2, .8, .7], highlightX: .1, highlightY: .1 + i * .2, highlightWidth: .8, highlightHeight: .15, card2Crop: [.2, .3, .4, .3], card2Highlight: [.1, .1 + i * .2, .8, .15] } }));
  const built = buildKeywordScenes(timeline, { ...plan, beats, transition: { kind: "whip-left", duration: .2 } });
  const edited = applyEditorOperations(timeline, built.operations), clips = edited.clips.slice(1);
  expect(edited.transitions || []).toEqual([]);
  clips.forEach((clip, i) => expect(clip.trimStart).toBeCloseTo(i, 12));
  expect(clips[1].motion!.props).toMatchObject({ holdCard: true, highlightFrom: [.1, .1, .8, .15], card2HighlightFrom: [.1, .1, .8, .15], highlightDuration: .22 });
  expect(clips[2].motion!.props.highlightFrom).toEqual([.1, .1 + .2, .8, .15]);
  expect(timeline).toEqual(original); expect(edited.clips[0]).toEqual(original.clips[0]);
  const invalid = (change: object, index = 1) => ({ ...plan, beats: beats.map((beat, i) => i === index ? { ...beat, ...change } : beat) });
  expect(() => buildKeywordScenes(timeline, invalid({ continueCard: true }, 0))).toThrow("preceding");
  expect(() => buildKeywordScenes(timeline, invalid({ mediaAssetId: "other" }))).toThrow("same media");
  expect(() => buildKeywordScenes(timeline, invalid({ props: { ...beats[1].props, cropWidth: .6 } }))).toThrow("identical");
  expect(() => buildKeywordScenes(timeline, invalid({ transition: { kind: "whip-left", duration: .2 } }))).toThrow("incoming transition");
  expect(() => buildKeywordScenes(timeline, invalid({ props: { ...beats[0].props, moveSeconds: 2 } }, 0))).toThrow("settle");
});

it("uses the applied project's style transition for future keyword joins", () => {
  const timeline = applyEditorOperations(film(), [{ type: "apply_style", styleId: "blueprint-lines", colors: "style" }]);
  const built = buildKeywordScenes(timeline, { ...plan, beats: [plan.beats[0], { ...plan.beats[1], transition: null }, plan.beats[2]] });
  const edited = applyEditorOperations(timeline, built.operations);
  expect(edited.transitions?.map(transition => transition.kind)).toEqual(["wipe-right"]);
});
