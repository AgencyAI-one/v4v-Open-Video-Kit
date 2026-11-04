import { it, expect } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyTimeline, clipSchema, timelineDuration, timelineSchema } from "../packages/core/schema.js";
import { removeTimeRanges } from "../packages/core/time-removal.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { inspectProjectSilence, measureQuietAudio } from "../packages/local/silence.js";
import { runProcess } from "../packages/local/process.js";
import { mixAudio } from "../packages/local/audio.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";

function fixture() {
  return timelineSchema.parse({ ...emptyTimeline(), version: 2, fps: 30, clips: [
    clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice-source", start: 0, duration: 8, trimStart: 1, speed: 1.25, sourceDuration: 12 }),
    clipSchema.parse({ id: "picture", trackId: "visual", kind: "video", assetId: "picture-source", start: 0, duration: 8, trimStart: 2, speed: .5, sourceDuration: 12 }),
    clipSchema.parse({ id: "caption", trackId: "titles", kind: "text", start: 0, duration: 8, text: "До Після", wordTimings: [{ text: "До", start: .5, end: 1.5 }, { text: "Після", start: 5, end: 6 }] }),
    clipSchema.parse({ id: "card", trackId: "visual", kind: "motion", start: 8, duration: 2, motion: { blockId: "title", props: { title: "Фінал" } } }),
  ] });
}
it("ripples every track, maps source trims/speed and captions, and preserves motion offsets through repeated cuts", () => {
  const original = fixture(), before = JSON.stringify(original);
  const result = removeTimeRanges(original, [{ start: 2, end: 4 }]);
  expect(JSON.stringify(original)).toBe(before);
  expect(timelineDuration(result.timeline)).toBe(8);
  expect(result.timeline.clips.find(c => c.id === "voice-cut-1")).toMatchObject({ start: 2, trimStart: 6, duration: 4 });
  expect(result.timeline.clips.find(c => c.id === "picture-cut-1")).toMatchObject({ start: 2, trimStart: 4, duration: 4 });
  expect(result.timeline.clips.find(c => c.id === "caption")).toMatchObject({ text: "До", wordTimings: [{ text: "До", start: .5, end: 1.5 }] });
  expect(result.timeline.clips.find(c => c.id === "caption-cut-1")).toMatchObject({ text: "Після", start: 2, wordTimings: [{ text: "Після", start: 1, end: 2 }] });
  expect(result.timeline.clips.find(c => c.id === "card")?.start).toBe(6);
  const second = applyEditorOperations(result.timeline, [{ type: "remove_time_ranges", ranges: [{ start: 6.5, end: 7 }] }]);
  expect(second.clips.find(c => c.id === "card-cut-1")).toMatchObject({ start: 6.5, duration: 1, motion: { timeOffset: 1, sourceDuration: 2 } });
});
it("rejects locked ripples, off-frame/overlapping cuts and tiny retained fragments without mutation", () => {
  const original = fixture(), locked = structuredClone(original); locked.tracks.find(t => t.id === "titles")!.locked = true;
  expect(() => removeTimeRanges(locked, [{ start: 2, end: 4 }])).toThrow(/locked/);
  expect(() => removeTimeRanges(original, [{ start: .21, end: 4 }])).toThrow(/frames/);
  expect(() => removeTimeRanges(original, [{ start: 2, end: 4 }, { start: 3, end: 5 }])).toThrow(/ordered/);
  expect(() => removeTimeRanges(original, [{ start: 1 / 30, end: 4 }])).toThrow(/40 ms/);
  expect(() => removeTimeRanges(original, [{ start: 0, end: 10 }])).toThrow(/entire/);
  expect(original.clips).toHaveLength(4);
});
it("does not add a rendered frame when fractional cut boundaries accumulate floating-point error", () => {
  const timeline = { ...emptyTimeline(), clips: [clipSchema.parse({ id: "video", trackId: "visual", kind: "video", assetId: "source", start: 0, duration: 4 })] };
  const result = removeTimeRanges(timeline, [{ start: 28 / 30, end: 68 / 30 }]);
  expect(Math.ceil(timelineDuration(result.timeline) * 30)).toBe(80);
});
it("retains unaffected transition joins and removes a reviewed transition intersecting a cut", () => {
  const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, clips: [0, 1, 2].map(i => clipSchema.parse({ id: `v${i}`, trackId: "visual", kind: "image", assetId: "image", start: i * 4, duration: 4 })), transitions: [
    { id: "a", fromClipId: "v0", toClipId: "v1", kind: "dissolve", duration: .4 },
    { id: "b", fromClipId: "v1", toClipId: "v2", kind: "dissolve", duration: .4 },
  ] });
  const result = removeTimeRanges(timeline, [{ start: 2, end: 3 }, { start: 7.8, end: 8.2 }]);
  expect(result.removedTransitions).toEqual(["b"]);
  expect(result.timeline.transitions).toEqual([{ ...timeline.transitions![0], fromClipId: "v0-cut-1" }]);
});
it("measures real opposite-phase stereo, proposes inward padded cuts, revision-checks, round-trips ZIP and renders correct audio timing", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ovk-silence-"));
  try {
    const source = path.join(directory, "voice.wav"), raw = path.join(directory, "source.f32"), rate = 48000, seconds = 6;
    const samples = Buffer.alloc(rate * seconds * 2 * 4);
    for (let frame = 0; frame < rate * seconds; frame++) { const t = frame / rate, value = t >= 2 && t < 4 ? 0 : .2 * Math.sin(2 * Math.PI * 440 * t); samples.writeFloatLE(value, frame * 8); samples.writeFloatLE(-value, frame * 8 + 4); }
    await writeFile(raw, samples);
    await runProcess("ffmpeg", ["-v", "error", "-f", "f32le", "-ar", String(rate), "-ac", "2", "-i", raw, "-c:a", "pcm_f32le", source]);
    const store = new ProjectStore(path.join(directory, "workspace"));
    let project = await store.create(emptyTimeline()); project = (await store.addAsset(project.id, project.revision, source, { id: "voice" })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "spoken", trackId: "voice", kind: "audio", assetId: "voice", start: 1, duration: 4, trimStart: 1, speed: 1.25, sourceDuration: 6 })] });
    const proposal = await inspectProjectSilence(store, project.id, project.revision, "spoken");
    expect(proposal.applicable).toBe(true); expect(proposal.measurement.channels).toBe(2);
    expect(proposal.measurement.audibleSeconds).toBeCloseTo(3, 1); expect(proposal.measurement.peakDbfs).toBeGreaterThan(-15);
    expect(proposal.ranges).toHaveLength(1);
    expect(proposal.ranges[0].start).toBeGreaterThanOrEqual(1 + 1 / 1.25 + .12);
    expect(proposal.ranges[0].end).toBeLessThanOrEqual(1 + 3 / 1.25 - .12);
    expect((await store.get(project.id)).revision).toBe(project.revision);
    const edited = await store.edit(project.id, project.revision, proposal.operations);
    await expect(inspectProjectSilence(store, project.id, project.revision, "spoken")).rejects.toThrow(/changed/);
    await expect(store.edit(project.id, project.revision, proposal.operations)).rejects.toThrow();
    const imported = await importProjectArchive(store, await exportProjectArchive(store, edited.id, edited.revision));
    expect(imported.timeline).toEqual(edited.timeline);
    const mixedDir = path.join(directory, "mix"); await mkdir(mixedDir);
    const mixed = await mixAudio(edited.timeline, new Map([["voice", { path: source, duration: 6, hasAudio: true }]]), mixedDir, { normalize: false });
    const rendered = path.join(directory, "mixed.f32"); await runProcess("ffmpeg", ["-v", "error", "-i", mixed!, "-c:a", "pcm_f32le", "-f", "f32le", rendered]);
    const pcm = await readFile(rendered), frames = pcm.length / 8;
    expect(frames / rate).toBeCloseTo(timelineDuration(edited.timeline), 4);
    const amplitude = (t: number) => { let peak = 0; for (let f = Math.round(t * rate); f < Math.round((t + .05) * rate); f++) peak = Math.max(peak, Math.abs(pcm.readFloatLE(f * 8))); return peak; };
    expect(amplitude(.3)).toBe(0); expect(amplitude(1.2)).toBeGreaterThan(.19);
    expect(amplitude(proposal.ranges[0].start + .3)).toBeGreaterThan(.19);
    const quiet = await measureQuietAudio(source, 2.2, 1.5, -40); expect(quiet.audibleSeconds).toBe(0);
    const entirelyQuiet = await store.update(edited.id, edited.revision, { ...edited.timeline, clips: [clipSchema.parse({ id: "quiet", trackId: "voice", kind: "audio", assetId: "voice", start: 0, duration: 1.5, trimStart: 2.2 })] });
    const emptyProposal = await inspectProjectSilence(store, entirelyQuiet.id, entirelyQuiet.revision, "quiet"); expect(emptyProposal.applicable).toBe(false); expect(emptyProposal.operations).toEqual([]);
    await expect(measureQuietAudio(source, 5, 3, -40)).rejects.toThrow(/ends before/);
    await expect(measureQuietAudio(source, 0, 2, -40, AbortSignal.abort())).rejects.toThrow(/cancelled/);
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 60000);
