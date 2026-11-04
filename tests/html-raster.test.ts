import { it, expect } from "vitest";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { clipSchema, emptyTimeline, splitClip, timelineSchema, type EditorMedia } from "../packages/core/schema.js";
import { HTML_MOTION_PACKAGES } from "../packages/core/html-motion.js";
import manifest from "../packages/core/font-manifest.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { hashBytes } from "../packages/local/files.js";
import { runProcess } from "../packages/local/process.js";
import type {} from "./fixtures/html-raster.js";

it("rasterizes all reviewed HTML packs with bundled Ukrainian fonts, preserves source pixels and exports in-browser", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-html-raster-")), store = new ProjectStore(path.join(directory, "store"));
  try {
    const source = path.join(directory, "source.png");
    await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=160x90:duration=0.1", "-frames:v", "1", source]);
    const base = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 480, height: 320, fps: 24, background: "#19436a", clips: [clipSchema.parse({ id: "html", kind: "motion", trackId: "visual", start: 0, duration: 2, motion: { blockId: "title", htmlPackageId: "type-poster", styleId: "paper-notes", mediaAssetId: "screen", props: { label: "Власний приклад", title: "Їжак Ґалаґан · Idea", subtitle: "Історія, 123 ₴ — €!" } } })] });
    let project = await store.create(base); project = (await store.addAsset(project.id, project.revision, source, { id: "screen" })).project;
    const helper = await build({ entryPoints: ["tests/fixtures/html-raster.ts"], bundle: true, write: false, format: "iife", target: "chrome120", alias: { os: "./packages/renderer/browser-os.ts" } });
    const bundle = await readFile("dist/browser/renderer.js", "utf8") + "\n" + helper.outputFiles[0].text;
    const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const media: EditorMedia[] = [{ id: "screen", name: "Own test pattern", kind: "image", duration: 0, width: 160, height: 90, url: `${session.page.url()}assets/screen` }];
      await session.page.route("**/renderer.js", route => route.fulfill({ contentType: "text/javascript", body: bundle })); await session.page.reload();
      if (process.env.TEST_RASTER_DIAGNOSTIC) await session.page.evaluate(() => { const original = XMLSerializer.prototype.serializeToString; XMLSerializer.prototype.serializeToString = function(node) { const xml = original.call(this, node); Object.assign(window, { __rasterXml: xml }); return xml; }; });
      for (const pack of HTML_MOTION_PACKAGES) for (const font of manifest) {
        const timeline = timelineSchema.parse({ ...base, clips: [{ ...base.clips[0], motion: { ...base.clips[0].motion, blockId: pack.blockId, htmlPackageId: pack.id, styleOverrides: { font: font.id }, props: { ...base.clips[0].motion!.props, ...(pack.id === "feature-columns" ? { items: ["Українські літери", "Нове рішення", "Втілити ідею"] } : pack.id === "browser-stage" ? { url: "misto.example.test" } : {}) } } }] });
        await session.page.evaluate(({ timeline, media }) => window.__v4vKit.prepare(timeline, media), { timeline, media });
        const dom = (await session.frame(1.2)).toString("base64");
        const difference = await session.page.evaluate(async ({ timeline, media, dom }) => {
          const raster = await window.__htmlRaster.draw(timeline, media, 1.2);
          const pixels = async (data: string) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height; const c = canvas.getContext("2d")!; c.drawImage(image, 0, 0); return c.getImageData(0, 0, canvas.width, canvas.height).data; };
          const [a, b] = await Promise.all([pixels(dom), pixels(raster)]); return a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
        }, { timeline, media, dom }).catch(async error => {
          if (process.env.TEST_RASTER_DIAGNOSTIC) {
            await mkdir(path.dirname(process.env.TEST_RASTER_DIAGNOSTIC), { recursive: true });
            const probes = await session.page.evaluate(() => Reflect.get(window, "__rasterProbes") as string[] || []);
            for (const [i, probe] of probes.entries()) await writeFile(`${process.env.TEST_RASTER_DIAGNOSTIC}-probe-${i}.png`, Buffer.from(probe, "base64"));
            await writeFile(`${process.env.TEST_RASTER_DIAGNOSTIC}.xml`, await session.page.evaluate(() => Reflect.get(window, "__rasterXml") as string || ""));
          }
          throw error;
        });
        if (difference >= 1 && process.env.TEST_RASTER_DIAGNOSTIC) {
          await mkdir(path.dirname(process.env.TEST_RASTER_DIAGNOSTIC), { recursive: true });
          await writeFile(`${process.env.TEST_RASTER_DIAGNOSTIC}-dom.png`, Buffer.from(dom, "base64"));
          await writeFile(`${process.env.TEST_RASTER_DIAGNOSTIC}-canvas.png`, Buffer.from(await session.page.evaluate(({ timeline, media }) => window.__htmlRaster.draw(timeline, media, 1.2), { timeline, media }), "base64"));
          await writeFile(`${process.env.TEST_RASTER_DIAGNOSTIC}.xml`, await session.page.evaluate(() => Reflect.get(window, "__rasterXml") as string));
        }
        // DOM screenshots and Canvas use different edge antialiasing on hosted
        // Windows/macOS/Linux. Less than one 8-bit channel level is allowed;
        // missing text in the initial regression differed by >4 levels.
        expect(difference, `${pack.id}/${font.id}`).toBeLessThan(1);
      }
      const effected = timelineSchema.parse({ ...base, clips: [{ ...base.clips[0], effects: [{ id: "pixelate", amount: 8, enabled: true }], animations: [{ property: "rotation", keyframes: [{ time: 0, value: -10 }, { time: 1, value: 10 }] }] }] });
      await session.page.evaluate(({ timeline, media }) => window.__v4vKit.prepare(timeline, media), { timeline: effected, media });
      const first = await session.frame(.8); await session.frame(1.4); expect(hashBytes(await session.frame(.8))).toBe(hashBytes(first));
      await session.page.evaluate(({ timeline, media }) => window.__v4vKit.prepare(timeline, media), { timeline: splitClip(effected, "html", .5, "right"), media });
      expect(hashBytes(await session.frame(.8))).toBe(hashBytes(first));
      for (const format of ["mp4", "webm"] as const) for (const id of ["type-poster", "hf-orbit-card"]) {
        const timeline = { ...base, clips: [{ ...base.clips[0], duration: .5, motion: { ...base.clips[0].motion!, htmlPackageId: id, blockId: id === "hf-orbit-card" ? "product" as const : "title" as const } }] };
        const bytes = await session.page.evaluate(({ timeline, media, format }) => window.__htmlRaster.encode(timeline, media, format), { timeline, media, format });
        const output = path.join(directory, `browser.${format}`); await writeFile(output, Buffer.from(bytes, "base64"));
        const probe = JSON.parse((await runProcess("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", output])).stdout);
        expect(probe.streams[0]).toMatchObject({ width: 480, height: 320 }); expect(Number(probe.format.duration)).toBeCloseTo(.5, 2);
      }
    } finally { await session.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 120000);
