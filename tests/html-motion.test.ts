import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { clipSchema, emptyTimeline, splitClip, timelineSchema } from "../packages/core/schema.js";
import { checkTimeline } from "../packages/core/check.js";
import { TRANSITION_IDS } from "../packages/core/creative-schema.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { renderProject } from "../packages/local/render.js";
import { hashBytes } from "../packages/local/files.js";
import { runProcess } from "../packages/local/process.js";

let directory: string, store: ProjectStore;
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-html-test-")); store = new ProjectStore(path.join(directory, "store")); });
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
const timeline = () => timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 480, height: 320, fps: 24, clips: [
  clipSchema.parse({ id: "background", kind: "motion", trackId: "visual", start: 0, duration: 2, motion: { blockId: "background", styleId: "blueprint-lines" } }),
  clipSchema.parse({ id: "html", kind: "motion", trackId: "overlay", start: 0, duration: 2, motion: { blockId: "list", htmlPackageId: "feature-columns", seed: 9, styleId: "paper-notes", props: { title: "Українські ідеї", items: ["Побачити", "Пояснити", "Зробити"] } } }),
  clipSchema.parse({ id: "caption", kind: "text", trackId: "titles", start: 0, duration: 2, text: "Нативний титр поверх HTML", fontFamily: "inter", fontSize: 18, color: "#ffffff", x: .1, y: .94, width: .8, height: .05 }),
] });
describe("mixed HTML and native composition", () => {
  it("preserves transparency, layer order and exact frames across arbitrary seek and split", async () => {
    const project = await store.create(timeline(), "mixed"), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const first = await session.frame(.8); await session.frame(1.7); await session.frame(.2);
      expect(hashBytes(await session.frame(.8))).toBe(hashBytes(first));
      const staticFrame = await session.frame(1.4), metrics = session.metrics();
      expect(hashBytes(await session.frame(1.5))).toBe(hashBytes(staticFrame));
      expect(session.metrics().reusedFrames).toBe(metrics.reusedFrames + 1);
      const pixel = await session.page.evaluate(async data => {
        const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
        const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
        const c = canvas.getContext("2d")!; c.drawImage(image, 0, 0); return [...c.getImageData(12, 12, 1, 1).data];
      }, first.toString("base64"));
      expect(pixel).toEqual([17, 44, 70, 255]);
      const split = splitClip(project.timeline, "html", .5, "html-right");
      await session.page.evaluate(async value => window.__v4vKit.prepare(value, []), split);
      expect(hashBytes(await session.frame(.8))).toBe(hashBytes(first));
      const hidden = { ...project.timeline, tracks: project.timeline.tracks.map(track => ({ ...track, hidden: track.id === "titles" })) };
      await session.page.evaluate(async value => window.__v4vKit.prepare(value, []), hidden);
      expect(hashBytes(await session.frame(.8))).not.toBe(hashBytes(first));
      if (process.env.TEST_HTML_SCREENSHOT) await writeFile(process.env.TEST_HTML_SCREENSHOT, first);
    } finally { await session.close(); }
  }, 60000);
  it("renders real media inside the HTML browser and does not reuse a changing native bitmap", async () => {
    const image = path.join(directory, "product.png");
    await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=80x60:d=0.1", "-frames:v", "1", image]);
    let project = await store.create({ ...emptyTimeline(), version: 2, width: 480, height: 320 }, "browser-media");
    project = (await store.addAsset(project.id, project.revision, image, { id: "product" })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "browser", kind: "motion", trackId: "visual", start: 0, duration: 2, effects: [{ id: "grain", amount: .8, enabled: true }], motion: { blockId: "browser", htmlPackageId: "browser-stage", mediaAssetId: "product", styleId: "paper-notes", props: { title: "Справжній екран", url: "misto.example.test" } } })] });
    const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const first = await session.frame(1.1), before = session.metrics();
      expect(hashBytes(await session.frame(1.2))).not.toBe(hashBytes(first)); expect(session.metrics().capturedFrames).toBe(before.capturedFrames + 1);
      const pixel = await session.page.evaluate(async data => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height; const c = canvas.getContext("2d")!; c.drawImage(image, 0, 0); return [...c.getImageData(240, 220, 1, 1).data]; }, first.toString("base64"));
      expect(pixel[2]).toBeGreaterThan(240); expect(pixel[0]).toBeLessThan(20);
    } finally { await session.close(); }
  }, 30000);
  it("composes every supported HTML transition and keeps markup-like props as inert text", async () => {
    const base = timeline(); base.clips = [clipSchema.parse({ ...base.clips[1], trackId: "visual", motion: { blockId: "title", htmlPackageId: "type-poster", styleId: "paper-notes", props: { title: '<img src="https://external.invalid/" onerror="window.attack=1">', subtitle: "Це текст, а не HTML" } } }), clipSchema.parse({ id: "second", kind: "motion", trackId: "visual", start: 2, duration: 2, motion: { blockId: "title", styleId: "signal-type", props: { title: "Native motion" } } })];
    const project = await store.create(base, "transitions"), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const external: string[] = []; session.page.on("request", request => { if (request.url().includes("external.invalid")) external.push(request.url()); });
      for (const kind of TRANSITION_IDS.filter(kind => kind !== "pixelate")) {
        const next = timelineSchema.parse({ ...base, transitions: [{ id: "t", fromClipId: "html", toClipId: "second", kind, duration: .5 }] });
        await session.page.evaluate(async value => window.__v4vKit.prepare(value, []), next);
        const first = await session.frame(1.8), middle = await session.frame(2), last = await session.frame(2.2);
        expect(hashBytes(first), kind).not.toBe(hashBytes(last)); expect(middle.subarray(1, 4).toString(), kind).toBe("PNG");
        expect(hashBytes(await session.frame(2)), kind).toBe(hashBytes(middle));
      }
      expect(external).toEqual([]); expect(await session.page.evaluate(() => Object.hasOwn(window, "attack"))).toBe(false);
    } finally { await session.close(); }
  }, 120000);
  it("encodes a mixed movie and rejects unavailable HTML packages or effects before rendering", async () => {
    const base = timeline(); base.clips.forEach(clip => { clip.duration = .75; });
    const project = await store.create(base, "movie"), report = await renderProject(store, project.id, project.revision, path.join(directory, "mixed.mp4"));
    expect(report).toMatchObject({ frames: 18, width: 480, height: 320, fps: 24, hasAudio: false }); expect(report.duration).toBeCloseTo(.75, 2); expect(report.checks.ok).toBe(true);
    base.clips[1].motion!.htmlPackageId = "unknown-package"; expect(checkTimeline(base).issues).toContainEqual(expect.objectContaining({ code: "HTML_PACKAGE_UNAVAILABLE", severity: "P0" }));
    base.clips[1].motion!.htmlPackageId = "feature-columns"; base.clips[1].effects = [{ id: "pixelate", amount: 4, enabled: true }];
    expect(checkTimeline(base).issues).toContainEqual(expect.objectContaining({ code: "HTML_PROXY_REQUIRED", severity: "P0" }));
  }, 60000);
});
