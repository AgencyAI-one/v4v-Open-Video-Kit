import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { clipSchema, emptyTimeline, splitClip, timelineSchema } from "../packages/core/schema.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { renderProject, snapshotProject } from "../packages/local/render.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes } from "../packages/local/files.js";
import { TRANSITION_IDS } from "../packages/core/creative-schema.js";

let directory: string, store: ProjectStore;
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-render-test-")); store = new ProjectStore(path.join(directory, "store")); });
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
const motion = () => timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 320, height: 320, fps: 24, clips: [clipSchema.parse({ id: "a", kind: "motion", trackId: "visual", start: 0, duration: 2, motion: { blockId: "counter", styleId: "signal-type", props: { title: "Перевірка", value: 100 } } })] });

describe("real Chromium and FFmpeg rendering", () => {
  it("seeks deterministically, preserves split motion and renders all transition families", async () => {
    const project = await store.create(motion(), "frames");
    const snapshot = await store.snapshot(project.id, project.revision), session = await openFrameSession(store, snapshot);
    try {
      const first = await session.frame(0.8); await session.frame(1.6); expect(hashBytes(await session.frame(0.8))).toBe(hashBytes(first));
      const times = [0, .4, .8, 1.2, 1.8], batch = await session.batch(times);
      for (const [index, time] of times.entries()) expect(hashBytes(batch[index])).toBe(hashBytes(await session.frame(time)));
      const split = splitClip(project.timeline, "a", 0.5, "b");
      await session.page.evaluate(async timeline => window.__v4vKit.prepare(timeline, []), split);
      expect(hashBytes(await session.frame(0.8))).toBe(hashBytes(first));
      const next = { ...project.timeline, clips: [project.timeline.clips[0], clipSchema.parse({ ...project.timeline.clips[0], id: "second", start: 2, motion: { blockId: "title", styleId: "paper-notes", props: { title: "Другий кадр" } } })] };
      for (const kind of TRANSITION_IDS) {
        const timeline = timelineSchema.parse({ ...next, transitions: [{ id: "transition", fromClipId: "a", toClipId: "second", kind, duration: 0.5 }] });
        await session.page.evaluate(async timeline => window.__v4vKit.prepare(timeline, []), timeline);
        const [a, b, c] = [await session.frame(1.8), await session.frame(2), await session.frame(2.2)];
        expect(hashBytes(a), kind).not.toBe(hashBytes(c)); expect(b.length, kind).toBeGreaterThan(1000);
      }
    } finally { await session.close(); }
  }, 120000);
  it("encodes silent MP4 and 60 fps WebM and writes review artifacts", async () => {
    let timeline = motion(); timeline.clips[0].duration = 0.5;
    const project = await store.create(timeline, "silent");
    const mp4 = await renderProject(store, project.id, project.revision, path.join(directory, "silent.mp4"));
    expect(mp4.frames).toBe(12); expect(mp4.hasAudio).toBe(false); expect(mp4.width).toBe(320); expect(mp4.duration).toBeCloseTo(0.5, 2);
    expect(JSON.parse(await readFile(`${mp4.output}.snapshot.json`, "utf8")).revision).toBe(project.revision);
    const next = await store.update(project.id, project.revision, { ...timeline, fps: 60 });
    const webm = await renderProject(store, next.id, next.revision, path.join(directory, "silent.webm")); expect(webm.frames).toBe(30); expect(webm.format).toBe("webm");
    const review = await snapshotProject(store, next.id, next.revision, path.join(directory, "review"), { times: [0, 0.2, 0.4] }); expect(review.frames).toHaveLength(3); expect((await readFile(review.contactSheet)).length).toBeGreaterThan(1000);
    await expect(renderProject(store, next.id, next.revision, mp4.output)).rejects.toMatchObject({ code: "CONFLICT" });
  }, 120000);
  it("honors a hard deadline and caller cancellation without publishing a partial export", async () => {
    const project = await store.create(motion());
    await expect(renderProject(store, project.id, project.revision, path.join(directory, "timeout.mp4"), { timeoutMs: 1 })).rejects.toMatchObject({ code: "RENDER_TIMEOUT" });
    const controller = new AbortController(); controller.abort();
    await expect(renderProject(store, project.id, project.revision, path.join(directory, "cancelled.mp4"), { signal: controller.signal })).rejects.toMatchObject({ code: "CANCELLED" });
    await expect(readFile(path.join(directory, "timeout.mp4"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(path.join(directory, "cancelled.mp4"))).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("renders trimmed, sped-up v1 media with normalized audio and original caption timings", async () => {
    const source = path.join(directory, "source.mp4");
    await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=4", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-threads", "2", "-c:a", "aac", "-shortest", source]);
    let project = await store.create({ ...emptyTimeline(), width: 320, height: 180 }, "mixed-v1");
    const added = await store.addAsset(project.id, project.revision, source, { id: "video" });
    project = await store.update(project.id, added.project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "v", trackId: "visual", kind: "video", assetId: "video", start: 0, duration: 2, trimStart: 0.5, speed: 1.5, sourceDuration: 4 }), clipSchema.parse({ id: "title", trackId: "titles", kind: "text", start: 0.2, duration: 1.5, text: "Живий монтаж · Real edit", fontFamily: "inter", fontSize: 20, x: 0.05, y: 0.7, width: 0.9, height: 0.2 })] });
    const report = await renderProject(store, project.id, project.revision, path.join(directory, "mixed.mp4"));
    expect(report.hasAudio).toBe(true); expect(report.duration).toBeCloseTo(2, 1); expect(report.loudness?.integratedLufs).toBeGreaterThanOrEqual(-15); expect(report.loudness?.integratedLufs).toBeLessThanOrEqual(-13); expect(report.loudness?.truePeakDbtp).toBeLessThanOrEqual(-1);
    expect((await store.get(project.id)).timeline.version).toBe(1);
  }, 120000);
});
