import { it, expect } from "vitest";
import { build } from "esbuild";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { audioEnvelopeGain, audioEnvelopeSchema, sampleAudioEnvelope } from "../packages/core/audio-envelope.js";
import { clipSchema, emptyTimeline, splitClip, timelineSchema, clipGain } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { removeTimeRanges } from "../packages/core/time-removal.js";
import { mixAudio } from "../packages/local/audio.js";
import { runProcess } from "../packages/local/process.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import type {} from "./fixtures/audio-automation.js";

const envelope = audioEnvelopeSchema.parse({ version: 1, sourceDuration: 32, purpose: "ducking", points: [
  { time: 0, gain: 1 }, { time: 1, gain: .25 }, { time: 15, gain: .25 }, { time: 16, gain: 1 }, { time: 28, gain: 1 }, { time: 30, gain: .2 }, { time: 32, gain: 1 },
] });
it("stores audio-only gain independently of visual fades, rejects malformed curves and leaves v1 untouched", () => {
  const original = { ...emptyTimeline(), clips: [clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", start: 0, duration: 32 })] };
  expect(original.clips[0].audioEnvelope).toBeUndefined();
  const next = applyEditorOperations(original, [{ type: "set_audio_envelope", clipId: "voice", envelope }]);
  expect(next.version).toBe(2); expect(clipGain(next.clips[0], 4)).toBe(1); expect(audioEnvelopeGain(next.clips[0].audioEnvelope, 4)).toBe(.25);
  expect(() => timelineSchema.parse({ ...next, version: 1 })).toThrow(/version 2/);
  expect(() => audioEnvelopeSchema.parse({ ...envelope, points: [{ time: 0, gain: 1 }, { time: 0, gain: .2 }, { time: 32, gain: 1 }] })).toThrow(/ordered/);
  expect(() => audioEnvelopeSchema.parse({ ...envelope, points: [{ time: 0, gain: -1 }, { time: 32, gain: 1 }] })).toThrow();
  expect(() => applyEditorOperations(next, [{ type: "update_clip", clipId: "voice", changes: { duration: 33 } }])).toThrow(/automation ends/);
  expect(applyEditorOperations(next, [{ type: "set_audio_envelope", clipId: "voice", envelope: null }]).clips).toEqual(original.clips);
  const locked = structuredClone(next); locked.tracks.find(t => t.id === "voice")!.locked = true;
  expect(() => applyEditorOperations(locked, [{ type: "set_audio_envelope", clipId: "voice", envelope: null }])).toThrow(/Unlock/);
});
it("preserves automation through repeated splits and a reviewed ripple cut", () => {
  const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, clips: [clipSchema.parse({ id: "a", trackId: "voice", kind: "audio", assetId: "voice", start: 0, duration: 32, audioEnvelope: envelope })] });
  const split = splitClip(splitClip(timeline, "a", 15.5, "b"), "b", 29, "c");
  for (const t of [.1, .7, 15.6, 16.5, 28.5, 29.5, 31.5]) {
    const c = split.clips.find(c => t >= c.start && t < c.start + c.duration)!;
    expect(audioEnvelopeGain(c.audioEnvelope, t - c.start)).toBeCloseTo(audioEnvelopeGain(envelope, t), 12);
  }
  const cut = removeTimeRanges(timeline, [{ start: 15, end: 16 }]).timeline;
  for (const t of [.1, 14.9, 15, 15.5, 28.5, 30.8]) {
    const c = cut.clips.find(c => t >= c.start && t < c.start + c.duration)!;
    expect(audioEnvelopeGain(c.audioEnvelope, t - c.start)).toBeCloseTo(audioEnvelopeGain(envelope, t >= 15 ? t + 1 : t), 12);
  }
  const samples = sampleAudioEnvelope(envelope, 29.5, 48000, 48000);
  for (const n of [0, 37, 23999, 24000, 47999]) expect(samples[n]).toBeCloseTo(audioEnvelopeGain(envelope, 29.5 + n / 48000), 6);
});
it("multiplies real PCM fades and automation consistently in browser/native mixers across a 30-second boundary and seek", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ovk-audio-envelope-"));
  try {
    const source = path.join(directory, "tone.wav");
    await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=1000:sample_rate=48000:duration=34", "-ac", "2", "-c:a", "pcm_f32le", source]);
    const clip = clipSchema.parse({ id: "tone", trackId: "music", kind: "audio", assetId: "tone", start: 0, duration: 31.5, trimStart: .5, fadeIn: 1, fadeOut: 3, volume: .7 });
    const baseline = timelineSchema.parse({ ...emptyTimeline(), width: 320, height: 180, clips: [clip] }), automated = applyEditorOperations(baseline, [{ type: "set_audio_envelope", clipId: "tone", envelope }]);
    const times = [.1, .5, 1.1, 14.8, 15.3, 16.1, 27.9, 28.5, 29.9, 30.1, 30.8, 31.3], native: number[][] = [];
    for (const [i, timeline] of [baseline, automated].entries()) {
      const folder = path.join(directory, `mix-${i}`); await mkdir(folder);
      const mixed = await mixAudio(timeline, new Map([["tone", { path: source, duration: 34, hasAudio: true }]]), folder, { normalize: false });
      const file = path.join(folder, "pcm.f32"); await runProcess("ffmpeg", ["-v", "error", "-i", mixed!, "-f", "f32le", file]);
      const pcm = await readFile(file); expect(pcm.length / 8).toBe(31.5 * 48000);
      native.push(times.map(time => { let energy = 0; const from = Math.round(time * 48000); for (let n = 0; n < 960; n++) energy += pcm.readFloatLE((from + n) * 8) ** 2; return Math.sqrt(energy / 960); }));
    }
    const store = new ProjectStore(path.join(directory, "workspace")); let project = await store.create(baseline); project = (await store.addAsset(project.id, project.revision, source, { id: "tone" })).project;
    const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const helper = await build({ entryPoints: ["tests/fixtures/audio-automation.ts"], bundle: true, write: false, format: "iife", target: "chrome120", alias: { os: "./packages/renderer/browser-os.ts" } });
      const bundle = await readFile("dist/browser/renderer.js", "utf8") + "\n" + helper.outputFiles[0].text;
      await session.page.route("**/renderer.js", route => route.fulfill({ contentType: "text/javascript", body: bundle })); await session.page.reload();
      const media = [{ id: "tone", name: "Original tone", kind: "audio" as const, duration: 34, url: `${session.page.url()}assets/tone` }];
      const browser = [];
      for (const timeline of [baseline, automated]) browser.push(await session.page.evaluate(({ timeline, media, times }) => window.__audioAutomation.mix(timeline, media, times), { timeline, media, times }));
      for (let i = 0; i < times.length; i++) {
        const a = native[1][i] / native[0][i], b = browser[1].rms[i] / browser[0].rms[i];
        expect(a, `native gain at ${times[i]}`).toBeCloseTo(audioEnvelopeGain(envelope, times[i] + .01), 2);
        expect(a, `browser/native gain at ${times[i]}`).toBeCloseTo(b, 4);
      }
      expect(browser[1].frames).toBe(31.5 * 48000);
      const range = { start: 29.5, end: 31.5 }, seekTimes = [.1, .6, 1.3, 1.8];
      const sought = await session.page.evaluate(({ timeline, media, times, range }) => window.__audioAutomation.mix(timeline, media, times, range), { timeline: automated, media, times: seekTimes, range });
      expect(sought.frames).toBe(2 * 48000);
      const whole = await session.page.evaluate(({ timeline, media, times }) => window.__audioAutomation.mix(timeline, media, times), { timeline: automated, media, times: seekTimes.map(t => t + 29.5) });
      for (let i = 0; i < seekTimes.length; i++) expect(sought.rms[i]).toBeCloseTo(whole.rms[i], 5);
    } finally { await session.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 60000);
