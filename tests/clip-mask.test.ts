import { expect, it } from "vitest";
import { build } from "esbuild";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { clipMaskSchema, CLIP_MASK_SHAPES } from "../packages/core/clip-mask.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { clipSchema, emptyTimeline, splitClip, timelineSchema } from "../packages/core/schema.js";
import { getMotionGuide } from "../packages/core/editor-guides.js";
import { searchCreativeLibrary } from "../packages/core/library.js";
import { getCreativeItem } from "../packages/core/creative-item.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { hashBytes } from "../packages/local/files.js";
import type {} from "./fixtures/html-raster.js";

it("validates portable clip masks, version promotion, atomic locks, audio rejection and split/ripple preservation", () => {
  const base = timelineSchema.parse({ ...emptyTimeline(), clips: [clipSchema.parse({ id: "text", kind: "text", trackId: "titles", start: 0, duration: 4, text: "Маска" })] });
  expect(base.version).toBe(1); expect(base.clips[0]).not.toHaveProperty("mask");
  for (const shape of CLIP_MASK_SHAPES) {
    const mask = clipMaskSchema.parse({ shape, x: .1, y: .2, width: .8, height: .6 });
    expect(() => timelineSchema.parse({ ...base, clips: [{ ...base.clips[0], mask }] })).toThrow(/version 2/);
    for (const operation of [{ type: "set_mask", clipId: "text", mask }, { type: "update_clip", clipId: "text", changes: { mask } }]) {
      const next = applyEditorOperations(base, [operation]); expect(next.version).toBe(2); expect(next.clips[0].mask).toEqual(mask);
      expect(splitClip(next, "text", 2, "second").clips.every(clip => JSON.stringify(clip.mask) === JSON.stringify(mask))).toBe(true);
      const cut = applyEditorOperations(next, [{ type: "remove_time_ranges", ranges: [{ start: 1, end: 2 }] }]);
      expect(cut.clips.every(clip => JSON.stringify(clip.mask) === JSON.stringify(mask))).toBe(true);
      expect(applyEditorOperations(next, [{ type: "set_mask", clipId: "text", mask: null }]).clips[0]).not.toHaveProperty("mask");
    }
    expect(() => applyEditorOperations({ ...base, tracks: base.tracks.map(t => ({ ...t, locked: true })) }, [{ type: "set_mask", clipId: "text", mask }])).toThrow(/Unlock/);
    const audio = { ...base, clips: [clipSchema.parse({ id: "audio", kind: "audio", trackId: "voice", assetId: "voice", start: 0, duration: 4 })] };
    expect(() => applyEditorOperations(audio, [{ type: "set_mask", clipId: "audio", mask }])).toThrow(/visual/);
    expect(() => applyEditorOperations(audio, [{ type: "update_clip", clipId: "audio", changes: { mask } }])).toThrow(/audio/);
  }
  for (const invalid of [{ shape: "path" }, { shape: "circle", version: 2 }, { shape: "circle", x: .5 }, { shape: "ellipse", width: 0 }, { shape: "rounded-rect", radius: .6 }, { shape: "circle", radius: .2 }, { shape: "ellipse", feather: .1 }]) expect(clipMaskSchema.safeParse(invalid).success).toBe(false);
  expect(searchCreativeLibrary("mask", "effect")).toHaveLength(3);
  for (const shape of CLIP_MASK_SHAPES) expect(getCreativeItem("effect", `mask-${shape}`)).toMatchObject({ operation: "set_mask", example: { mask: { shape } } });
  expect(getMotionGuide().schemas.mask).toBeDefined();
});

it("clips native and HTML after blur/pixelate, preserves seek/split/ZIP and matches DOM/raster geometry", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-mask-")), store = new ProjectStore(directory);
  const artifacts = process.env.TEST_MASK_ARTIFACTS;
  if (artifacts) await mkdir(artifacts, { recursive: true });
  try {
    const base = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 480, height: 320, background: "#07111b", clips: [clipSchema.parse({ id: "masked", kind: "motion", trackId: "visual", start: 0, duration: 4, x: .1, y: .1, width: .8, height: .8, motion: { blockId: "title", htmlPackageId: "type-poster", styleId: "paper-notes", props: { title: "Маска", subtitle: "Editable shape" } } })] });
    const project = await store.create(base), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const helper = await build({ entryPoints: ["tests/fixtures/html-raster.ts"], bundle: true, write: false, format: "iife", target: "chrome120", alias: { os: "./packages/renderer/browser-os.ts" } });
      const bundle = await readFile("dist/browser/renderer.js", "utf8") + "\n" + helper.outputFiles[0].text;
      await session.page.route("**/renderer.js", route => route.fulfill({ contentType: "text/javascript", body: bundle })); await session.page.reload();
      const results = [];
      for (const html of [false, true]) for (const shape of CLIP_MASK_SHAPES) for (const effect of ["none", "blur", "pixelate"] as const) {
        const timeline = timelineSchema.parse({ ...base, clips: [{ ...base.clips[0], rotation: 12, motion: { ...base.clips[0].motion, htmlPackageId: html ? "type-poster" : undefined }, mask: { shape, x: .1, y: .15, width: .8, height: .7 }, effects: effect === "none" ? [] : [{ id: effect, amount: effect === "blur" ? 8 : 12 }], animations: [{ property: "x", keyframes: [{ time: 0, value: .06 }, { time: 4, value: .14 }] }] }] });
        await session.page.evaluate(t => window.__v4vKit.prepare(t, []), timeline);
        const frame = await session.frame(2), label = `${html ? "html" : "native"}-${shape}-${effect}`;
        const metrics = await session.page.evaluate(async ({ timeline, png }) => {
          const pixels = async (data: string) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height; const c = canvas.getContext("2d")!; c.drawImage(image, 0, 0); return c.getImageData(0, 0, canvas.width, canvas.height).data; };
          const a = await pixels(png), b = await pixels(await window.__htmlRaster.draw(timeline, [], 2));
          const pixel = (x: number, y: number) => [...a.slice((y * timeline.width + x) * 4, (y * timeline.width + x) * 4 + 4)];
          return { mae: a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length, corner: pixel(60, 45), center: pixel(240, 160), outside: pixel(390, 270), horizontalProbe: pixel(357, 185) };
        }, { timeline, png: frame.toString("base64") });
        expect(metrics.corner, label).toEqual([7, 17, 27, 255]); expect(metrics.outside, label).toEqual([7, 17, 27, 255]); expect(metrics.center, label).not.toEqual([7, 17, 27, 255]);
        if (shape === "circle") expect(metrics.horizontalProbe, label).toEqual([7, 17, 27, 255]);
        else expect(metrics.horizontalProbe, label).not.toEqual([7, 17, 27, 255]);
        expect(metrics.mae, label).toBeLessThan(1);
        await session.frame(.3); expect(hashBytes(await session.frame(2)), label).toBe(hashBytes(frame));
        await session.page.evaluate(t => window.__v4vKit.prepare(t, []), splitClip(timeline, "masked", 1, "right"));
        expect(hashBytes(await session.frame(2)), `split ${label}`).toBe(hashBytes(frame));
        if (artifacts) await writeFile(path.join(artifacts, `${label}.png`), frame);
        results.push({ label, ...metrics });
      }
      const masked = await store.update(project.id, project.revision, applyEditorOperations(base, [{ type: "set_mask", clipId: "masked", mask: { shape: "circle" } }]));
      const archive = await exportProjectArchive(store, masked.id, masked.revision), restored = await importProjectArchive(store, archive);
      expect(restored.timeline).toEqual(masked.timeline);
      const textReport = await session.page.evaluate(t => window.__v4vKit.textLayout({}, t), masked.timeline);
      expect(textReport.issues).toContainEqual(expect.objectContaining({ code: "TEXT_MASK_REVIEW", clipId: "masked" }));
      const proposal = await session.page.evaluate(t => window.__v4vKit.sceneLayout("masked", t), { ...masked.timeline, clips: [{ ...masked.timeline.clips[0], x: 0, y: 0, width: 1, height: 1 }] });
      expect(proposal.applicable).toBe(false); expect(proposal.operations).toEqual([]);
      if (artifacts) { await writeFile(path.join(artifacts, "mask-results.json"), JSON.stringify(results, null, 2)); await writeFile(path.join(artifacts, "project.v4v.zip"), archive); }
    } finally { await session.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 120000);

it("renders the guide's two-layer parallax with measured unequal displacement", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-parallax-")), store = new ProjectStore(directory);
  try {
    const timeline = applyEditorOperations({ ...emptyTimeline(), width: 500, height: 320 }, getMotionGuide().recipes.parallax.operations);
    const project = await store.create(timeline), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const frames = [await session.frame(1), await session.frame(3)];
      const result = await session.page.evaluate(async data => {
        const images = await Promise.all(data.map(async png => { const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const c = document.createElement("canvas"); c.width = 500; c.height = 320; const ctx = c.getContext("2d")!; ctx.drawImage(i, 0, 0); return ctx.getImageData(0, 0, 500, 320).data; }));
        const front = images.map(p => { for (let x = 0; x < 500; x++) if (p[(160 * 500 + x) * 4] > 150) return x; return -1; });
        const errors = Array.from({ length: 21 }, (_, shift) => { let sum = 0; for (let x = 50; x < 450; x++) for (let channel = 0; channel < 3; channel++) sum += Math.abs(images[0][(30 * 500 + x) * 4 + channel] - images[1][(30 * 500 + x + shift) * 4 + channel]); return sum; });
        return { foregroundPixels: front[1] - front[0], backgroundPixels: errors.indexOf(Math.min(...errors)), matchingError: Math.min(...errors) };
      }, frames.map(f => f.toString("base64")));
      expect(result.foregroundPixels).toBe(40); expect(result.backgroundPixels).toBe(10); expect(result.matchingError).toBeLessThan(20);
      if (process.env.TEST_MASK_ARTIFACTS) { const out = process.env.TEST_MASK_ARTIFACTS; await mkdir(out, { recursive: true }); for (const [i, frame] of frames.entries()) await writeFile(path.join(out, `parallax-${i ? 3 : 1}s.png`), frame); await writeFile(path.join(out, "parallax.json"), JSON.stringify({ ...result, canvas: [500, 320], times: [1, 3], timeline }, null, 2)); }
    } finally { await session.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 45000);
