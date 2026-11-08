import { describe, expect, it } from "vitest";
import { addCaptions, clipSchema, emptyTimeline, splitClip, timelineMediaIds, timelineSchema, upgradeTimeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { clipAtTime, seededRandom } from "../packages/core/animation.js";
import { CREATIVE_STYLES, searchCreativeLibrary } from "../packages/core/library.js";
import { checkTimeline } from "../packages/core/check.js";

const movie = () => timelineSchema.parse({ ...emptyTimeline(), clips: [clipSchema.parse({ id: "a", kind: "video", assetId: "asset", trackId: "visual", start: 0, duration: 4, trimStart: 2, speed: 1.5, sourceDuration: 20 })] });
const motionFilm = () => timelineSchema.parse({ ...emptyTimeline(), version: 2, clips: [clipSchema.parse({ id: "a", kind: "motion", trackId: "visual", start: 0, duration: 4, motion: { blockId: "title", props: { title: "Привіт, світе" } } }), clipSchema.parse({ id: "b", kind: "motion", trackId: "visual", start: 4, duration: 4, motion: { blockId: "counter" } })] });

describe("shared timeline contract", () => {
  it("partial edits preserve timing, source speed, appearance and track locks", () => {
    const original = movie(); original.clips[0].opacity = 0.4; original.clips[0].volume = 0.7;
    const renamed = applyEditorOperations(original, [{ type: "update_clip", clipId: "a", changes: { name: "New name" } }]);
    expect(renamed.clips[0]).toEqual({ ...original.clips[0], name: "New name" });
    expect(() => applyEditorOperations(original, [{ type: "update_clip", clipId: "a", changes: { trimStart: 15 } }])).toThrow(/beyond its source/);
    original.tracks[0].muted = true; original.tracks[0].locked = true;
    const track = applyEditorOperations(original, [{ type: "update_track", trackId: "visual", changes: { name: "Renamed layer" } }]);
    expect(track.tracks[0]).toEqual({ ...original.tracks[0], name: "Renamed layer" });
  });
  it("splits generated shot media using real source time and accepts either result reference", () => {
    for (const field of ["assetId", "resultAssetId"]) {
      const source = movie(); source.version = 2;
      source.clips[0].kind = "shot"; source.clips[0].shot = { prompt: "Original test shot", status: "completed", ...(field === "resultAssetId" ? { resultAssetId: "asset" } : {}) };
      if (field === "resultAssetId") delete source.clips[0].assetId;
      const split = splitClip(timelineSchema.parse(source), "a", 2, "b");
      expect(split.clips[1].trimStart).toBe(5);
      expect(checkTimeline(split, ["asset"]).issues.some(issue => issue.code === "SHOT_PLACEHOLDER")).toBe(false);
      expect(() => timelineSchema.parse({ ...source, clips: [{ ...source.clips[0], trimStart: 19 }] })).toThrow(/beyond its source/);
    }
  });
  it("retains v1 fields and defaults without injecting new metadata", () => {
    const original = movie();
    expect(timelineSchema.parse(JSON.parse(JSON.stringify(original)))).toEqual(original);
    expect(original.version).toBe(1);
    expect(Object.hasOwn(original, "style")).toBe(false);
    expect(Object.hasOwn(original.clips[0], "animations")).toBe(false);
    expect(upgradeTimeline(original)).toEqual({ ...original, version: 2 });
    expect(original.version).toBe(1);
  });
  it("requires v2 for creative data and 60 fps, rejects future schemas", () => {
    expect(() => timelineSchema.parse({ ...movie(), fps: 60 })).toThrow(/version 2/);
    expect(() => timelineSchema.parse({ ...movie(), version: 3 })).toThrow();
    expect(() => timelineSchema.parse({ ...motionFilm(), version: 1 })).toThrow(/version 2/);
    expect(timelineSchema.parse({ ...movie(), version: 2, fps: 60 }).fps).toBe(60);
    expect(() => timelineSchema.parse({ ...movie(), unexpected: true })).toThrow();
  });
  it("keeps source time after splitting a trimmed, sped up clip", () => {
    const original = movie(), split = splitClip(original, "a", 2, "b");
    expect(split.clips.map(c => [c.start, c.duration, c.trimStart])).toEqual([[0, 2, 2], [2, 2, 5]]);
    expect(original.clips).toHaveLength(1);
  });
  it("preserves nonlinear keyframe values across a split and a second split", () => {
    const animated = applyEditorOperations(movie(), [{ type: "set_animations", clipId: "a", animations: [{ property: "x", keyframes: [{ time: 0, value: 0 }, { time: 4, value: 1, easing: "ease-in-out" }] }] }]);
    const split = splitClip(animated, "a", 1.5, "b");
    const twice = splitClip(split, "b", 2.5, "c");
    for (const t of [0, 0.25, 1.4, 1.5, 1.9, 2.49, 2.5, 3, 3.9]) {
      const target = twice.clips.find(c => t >= c.start && t < c.start + c.duration)!;
      expect(clipAtTime(target, t - target.start).x).toBeCloseTo(clipAtTime(animated.clips[0], t).x, 12);
    }
  });
  it("rejects duplicate curves, invalid ranges and out-of-range keys", () => {
    const curve = { property: "opacity", keyframes: [{ time: 0, value: 0 }, { time: 4, value: 1 }] };
    for (const animations of [[curve, curve], [{ ...curve, keyframes: [{ time: 5, value: 1 }] }], [{ ...curve, keyframes: [{ time: 0, value: 2 }] }], [{ ...curve, keyframes: [{ time: 2, value: 0 }, { time: 1, value: 1 }] }]]) expect(() => applyEditorOperations(movie(), [{ type: "set_animations", clipId: "a", animations }])).toThrow();
    expect(() => applyEditorOperations(movie(), [{ type: "set_effects", clipId: "a", effects: [{ id: "blur", amount: -1 }] }])).toThrow();
  });
  it("applies edits atomically and respects locked source and destination tracks", () => {
    const original = movie();
    expect(() => applyEditorOperations(original, [{ type: "update_clip", clipId: "a", changes: { name: "Changed" } }, { type: "update_clip", clipId: "missing", changes: { start: 1 } }])).toThrow();
    expect(original.clips[0].name).toBe("Clip");
    original.tracks[0].locked = true;
    expect(() => applyEditorOperations(original, [{ type: "set_effects", clipId: "a", effects: [] }])).toThrow(/Unlock/);
  });
  it("applies a style idempotently without changing editorial timing or media", () => {
    const original = addCaptions(movie(), [{ start: 2, end: 5, text: "Слова у кадрі", words: [{ text: "Слова", start: 2, end: 3 }, { text: "у", start: 3, end: 4 }, { text: "кадрі", start: 4, end: 5 }] }], "a");
    const next = applyEditorOperations(original, [{ type: "apply_style", styleId: "paper-notes" }]);
    const edit = (t: typeof next) => t.clips.map(c => ({ id: c.id, start: c.start, duration: c.duration, trim: c.trimStart, speed: c.speed, asset: c.assetId, words: c.wordTimings, text: c.text }));
    expect(edit(next)).toEqual(edit(original));
    expect(applyEditorOperations(next, [{ type: "apply_style", styleId: "paper-notes" }])).toEqual(next);
    expect(next.clips.find(c => c.kind === "text")?.fontFamily).toBe("playfair-display");
  });
  it("keeps explicitly locked style properties", () => {
    const input = motionFilm(); input.clips[0].styleLocked = true;
    const next = applyEditorOperations(input, [{ type: "apply_style", styleId: "pixel-workshop" }]);
    expect(next.clips[0].motion?.props).toEqual(input.clips[0].motion?.props);
    expect(next.clips[0].motion?.styleId).toBe("signal-type");
    expect(next.clips[0].motion?.styleOverrides?.background).toBe(CREATIVE_STYLES.find(s => s.id === "signal-type")!.tokens.background);
    expect(next.clips[1].motion?.styleId).toBe("pixel-workshop");
  });
  it("validates transition links, handles, tracks, and cleans references on deletion", () => {
    const transition = { id: "t", fromClipId: "a", toClipId: "b", kind: "iris-open", duration: 0.5 };
    const next = applyEditorOperations(motionFilm(), [{ type: "set_transition", transition }]);
    expect(next.clips.map(c => c.start)).toEqual([0, 4]);
    expect(splitClip(next, "a", 2, "a2").transitions?.[0].fromClipId).toBe("a2");
    expect(applyEditorOperations(next, [{ type: "remove_clip", clipId: "b" }]).transitions).toEqual([]);
    expect(() => applyEditorOperations(next, [{ type: "update_clip", clipId: "b", changes: { start: 5 } }])).toThrow(/adjacent/);
    expect(() => applyEditorOperations(motionFilm(), [{ type: "set_transition", transition: { ...transition, fromClipId: "missing" } }])).toThrow();
  });
  it("resolves dependencies inside new clip types and brands", () => {
    const timeline = motionFilm(); timeline.clips[0].motion!.mediaAssetId = "product"; timeline.brand = { name: "Example", logoAssetId: "logo" };
    expect(timelineMediaIds(timeline).sort()).toEqual(["logo", "product"]);
    expect(checkTimeline(timeline, []).issues.filter(i => i.code === "MISSING_ASSET")).toHaveLength(2);
  });
  it("returns a useful validation report and no fabricated speech timestamps", () => {
    const timeline = addCaptions(movie(), [{ start: 0, end: 1, text: "Plain subtitle" }]);
    expect(timeline.clips.at(-1)?.wordTimings).toEqual([]);
    const report = checkTimeline({ version: 99 }); expect(report.ok).toBe(false); expect(report.issues[0].code).toBe("INVALID_TIMELINE");
  });
  it("discovers task-specific styles and produces deterministic randomness", () => {
    expect(searchCreativeLibrary("product photograph", "style")[0]?.id).toBe("product-focus");
    expect(CREATIVE_STYLES.filter(s => s.category === "motion")).toHaveLength(22);
    expect(CREATIVE_STYLES.filter(s => s.category === "product")).toHaveLength(13);
    expect(CREATIVE_STYLES.filter(s => s.category === "era")).toHaveLength(5);
    expect(Array.from({ length: 10 }, (_, i) => seededRandom(4, i))).toEqual(Array.from({ length: 10 }, (_, i) => seededRandom(4, i)));
  });
});
