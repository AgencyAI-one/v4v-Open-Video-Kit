import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { HYPERFRAMES_PACKAGES, getHyperframesGuide } from "../packages/core/hyperframes.js";
import { hyperframesDocument } from "../packages/core/hyperframes-document.js";
import { clipSchema, emptyTimeline, splitClip, timelineSchema } from "../packages/core/schema.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { renderProject } from "../packages/local/render.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes } from "../packages/local/files.js";

let directory: string, store: ProjectStore;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "ovk-hyperframes-")); store = new ProjectStore(path.join(directory, "store"));
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=240x300:d=0.1", "-frames:v", "1", path.join(directory, "own-product.png")]);
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

async function projectFor(pack: typeof HYPERFRAMES_PACKAGES[number]) {
  let project = await store.create({ ...emptyTimeline(), version: 2, width: 480, height: 640, fps: 24 }, `${pack.id}-${Math.random().toString(36).slice(2)}`);
  project = (await store.addAsset(project.id, project.revision, path.join(directory, "own-product.png"), { id: "own-product" })).project;
  const clip = clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: 2, motion: { htmlPackageId: pack.id, blockId: pack.blockId, mediaAssetId: "own-product", styleId: "paper-notes", props: { title: "Ідеї набувають форми", subtitle: "Ваші матеріали. Ваше відео.", label: "Українська · Ї Є Ґ" } } });
  project = await store.update(project.id, project.revision, timelineSchema.parse({ ...project.timeline, clips: [clip] })); return project;
}
describe("real HyperFrames runtime integration", () => {
  it("uses SDK text editing without interpreting markup or accepting unknown packages", async () => {
    const html = await hyperframesDocument("hf-type-reveal", { title: '<img src=x onerror="alert(1)">' }, 5);
    expect(html).toContain("&lt;img"); expect(html).not.toContain('<img src="x"');
    await expect(hyperframesDocument("remote-script", {}, 5)).rejects.toThrow("Unknown");
    expect(getHyperframesGuide()).toMatchObject({ bundledOnly: true, arbitraryHtmlImport: false, version: "0.9.13" });
  });
  for (const pack of HYPERFRAMES_PACKAGES) it(`${pack.id}: runs upstream runtime, preserves seek/split and renders own media`, async () => {
    const project = await projectFor(pack), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const errors: string[] = []; session.page.on("pageerror", error => errors.push(error.stack || error.message));
      const first = await session.frame(.8); await session.frame(1.7); await session.frame(.2);
      expect(hashBytes(await session.frame(.8))).toBe(hashBytes(first));
      expect(hashBytes(await session.frame(.1))).not.toBe(hashBytes(first));
      const iframe = session.page.frames().find(frame => frame.url().endsWith("/hyperframes/runner.html")); expect(iframe).toBeTruthy();
      expect(await iframe!.evaluate(() => Boolean((window as unknown as { __player?: unknown }).__player))).toBe(true);
      expect(await iframe!.evaluate(() => { try { return Boolean(parent.document); } catch { return false; } })).toBe(false);
      if (pack.id === "hf-orbit-card") expect(await iframe!.evaluate(() => Boolean(document.querySelector<HTMLCanvasElement>("canvas")?.getContext("webgl2")))).toBe(true);
      const split = splitClip(project.timeline, "scene", .5, "right");
      await session.page.evaluate(async ({ next, media }) => { await window.__v4vKit.prepare(next, media); }, { next: split, media: project.assets.map(asset => ({ ...asset, url: `${new URL(session.page.url()).origin}/${new URL(session.page.url()).pathname.split("/")[1]}/assets/${asset.id}` })) });
      expect(hashBytes(await session.frame(.8))).toBe(hashBytes(first));
      if (process.env.HYPERFRAMES_EVIDENCE) { await mkdir(process.env.HYPERFRAMES_EVIDENCE, { recursive: true }); await writeFile(path.join(process.env.HYPERFRAMES_EVIDENCE, `${pack.id}.png`), first); }
      expect(errors).toEqual([]);
    } finally { await session.close(); }
  }, 90000);
  it("exports an actual mixed MP4 with every editable composition", async () => {
    let project = await projectFor(HYPERFRAMES_PACKAGES[0]);
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: HYPERFRAMES_PACKAGES.map((pack, index) => clipSchema.parse({ ...project.timeline.clips[0], id: `scene-${index}`, start: index, duration: 1, motion: { ...project.timeline.clips[0].motion, htmlPackageId: pack.id, blockId: pack.blockId } })) });
    const out = process.env.HYPERFRAMES_EVIDENCE || directory; await mkdir(out, { recursive: true });
    const report = await renderProject(store, project.id, project.revision, path.join(out, "hyperframes-pilot.mp4"), { overwrite: true });
    expect(report).toMatchObject({ frames: HYPERFRAMES_PACKAGES.length * 24, width: 480, height: 640, fps: 24 });
    expect(report.checks.ok).toBe(true);
    if (process.env.HYPERFRAMES_EVIDENCE) await writeFile(path.join(out, "render-report.json"), JSON.stringify(report, null, 2));
  }, 120000);
});
