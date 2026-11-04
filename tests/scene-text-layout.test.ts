import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSchema, emptyTimeline, timelineSchema, type Timeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";

const scene = (html = false, changes = {}) => clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: .5, motion: { blockId: "title", ...(html ? { htmlPackageId: "type-poster" } : {}), styleId: "signal-type", timeOffset: 2, sourceDuration: 3, styleOverrides: { font: "inter", background: "#000000", foreground: "#ffffff", accent: "#000000" }, props: { title: "ЙЇЄ · Kyiv", subtitle: "Власне відео" } }, ...changes });
const film = (html = false, changes = {}) => timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 540, height: 960, background: "#000000", clips: [scene(html)], ...changes });
let directory: string, session: Awaited<ReturnType<typeof openFrameSession>>;
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-scene-layout-")); const store = new ProjectStore(directory), p = await store.create(film(true)); session = await openFrameSession(store, await store.snapshot(p.id, p.revision)); });
afterAll(async () => { await session?.close(); await rm(directory, { recursive: true, force: true }); });
const inspect = (timeline: Timeline) => session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), timeline);

it("contains real native motion glyph pixels and HTML text pixels, and saved guides leave the frame byte-identical", async () => {
  for (const html of [false, true]) {
    const timeline = film(html); await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), timeline);
    const report = await inspect(timeline), first = await session.frame(.25), bounds = report.clips[0].bounds!;
    expect(report.scope).toBe("editable-text-clips"); expect(report.clips[0].measurement).toBe(html ? "dom-line-boxes" : "canvas-glyphs");
    const pixels = await session.page.evaluate(async encoded => {
      const image = new Image(); image.src = `data:image/png;base64,${encoded}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height; const ctx = canvas.getContext("2d")!; ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data; let left = canvas.width, right = 0, top = canvas.height, bottom = 0, count = 0;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) { const i = (y * canvas.width + x) * 4; if (data[i] > 100 && data[i + 1] > 100 && data[i + 2] > 100) { count++; left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); } }
      return { left, right, top, bottom, count };
    }, first.toString("base64"));
    expect(pixels.count).toBeGreaterThan(500);
    expect(bounds.left).toBeLessThanOrEqual(pixels.left + 2); expect(bounds.top).toBeLessThanOrEqual(pixels.top + 2);
    expect(bounds.right).toBeGreaterThanOrEqual(pixels.right - 2); expect(bounds.bottom).toBeGreaterThanOrEqual(pixels.bottom - 2);
    if (!html) for (const edge of ["left", "right", "top", "bottom"] as const) expect(Math.abs(bounds[edge] - pixels[edge]), edge).toBeLessThanOrEqual(2);
    const saved = applyEditorOperations(timeline, [{ type: "set_safe_area_profile", profile: { id: "spec-portrait-1080", version: 1 } }]);
    await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), saved);
    expect(await session.frame(.25)).toEqual(first);
    const unsafe = await inspect(saved); expect(unsafe.issues.map(i => i.code)).toContain("TEXT_SAFE_AREA"); expect(unsafe.profile).toMatchObject({ id: "spec-portrait-1080", aspectMatches: true });
    const reduced = timelineSchema.parse({ ...saved, clips: [{ ...saved.clips[0], y: .1, height: .65 }] });
    expect((await inspect(reduced)).issues.map(i => i.code)).not.toContain("TEXT_SAFE_AREA");
  }
}, 45000);

it("measures animated geometry, small labels, HTML clipping and every scene backend without fetching media", async () => {
  const requests: string[] = [], listener = (request: { url(): string }) => { if (/\/assets\/|external\.invalid/.test(request.url())) requests.push(request.url()); };
  session.page.on("request", listener);
  try {
    for (const html of [false, true]) {
      const moving = scene(html, { animations: [{ property: "x", keyframes: [{ time: 0, value: 0 }, { time: .4, value: .8 }] }] });
      expect((await inspect(film(html, { clips: [moving] }))).issues.map(i => i.code)).toContain("TEXT_OFF_CANVAS");
      const label = scene(html); label.motion!.props.label = "ДРІБНИЙ ПІДПИС";
      expect((await inspect(film(html, { clips: [label] }))).issues.map(i => i.code)).toContain("TEXT_TOO_SMALL");
    }
    const browser = scene(true, { motion: { blockId: "browser", htmlPackageId: "browser-stage", mediaAssetId: "missing-private-source", timeOffset: 2, sourceDuration: 3, props: { title: "Приватне медіа", url: "https://external.invalid/" + "long-address-".repeat(70) } } });
    const browserReport = await inspect(film(true, { clips: [browser] }));
    expect(browserReport.clips[0].bounds).toBeDefined(); expect(browserReport.issues.map(i => i.code)).toContain("TEXT_BOX_OVERFLOW");
    const columns = scene(true, { motion: { blockId: "list", htmlPackageId: "feature-columns", timeOffset: 2, sourceDuration: 3, props: { title: "Список", items: ["Перша думка", "Друга думка"] } } });
    expect((await inspect(film(true, { clips: [columns] }))).clips[0].samples).toBeGreaterThan(1);
    const technique = scene(false, { motion: { blockId: "technique", timeOffset: 2, sourceDuration: 3, props: { techniqueId: "dolly-in", title: "Рух камери" } } });
    expect((await inspect(film(false, { clips: [technique] }))).clips[0].bounds).toBeDefined();
    expect(requests).toEqual([]);
    expect(await session.page.evaluate(() => [...document.body.children].filter(node => (node as HTMLElement).style.left === "-20000px").length)).toBe(0);
  } finally { session.page.off("request", listener); }
}, 45000);
