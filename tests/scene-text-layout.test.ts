import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSchema, emptyTimeline, timelineSchema, type Timeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { planSceneLayout, sceneLayoutSchema } from "../packages/core/scene-layout.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";
import { openFrameSession } from "../packages/local/render-host.js";
import { HYPERFRAMES_PACKAGES } from "../packages/core/hyperframes.js";
import { ASPECTS, applyTemplateSceneLayout } from "../packages/core/templates.js";

const scene = (html = false, changes = {}) => clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: .5, motion: { blockId: "title", ...(html ? { htmlPackageId: "type-poster" } : {}), styleId: "signal-type", timeOffset: 2, sourceDuration: 3, styleOverrides: { font: "inter", background: "#000000", foreground: "#ffffff", accent: "#000000" }, props: { title: "ЙЇЄ · Kyiv", subtitle: "Власне відео" } }, ...changes });
const film = (html = false, changes = {}) => timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 540, height: 960, background: "#000000", clips: [scene(html)], ...changes });
let directory: string, session: Awaited<ReturnType<typeof openFrameSession>>;
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-scene-layout-")); const store = new ProjectStore(directory), p = await store.create(film(true)); session = await openFrameSession(store, await store.snapshot(p.id, p.revision)); });
afterAll(async () => { await session?.close(); await rm(directory, { recursive: true, force: true }); });
const inspect = (timeline: Timeline) => session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), timeline);

it("detects a wrapped reveal title colliding with its own subtitle and respects the saved correction", async () => {
  const reveal = scene(true, { motion: { blockId: "end-card", htmlPackageId: "hf-brand-outro", timeOffset: 2, sourceDuration: 3, styleOverrides: { font: "inter" }, props: { variant: "reveal", title: "OUR BRAND", subtitle: "is different", titleSize: .2, titleY: .46, subtitleSize: .1, subtitleY: .59 } } });
  for (const scale of [.5, 1]) {
    const bad = film(true, { width: 1080 * scale, height: 1920 * scale, clips: [reveal] });
    const before = structuredClone(bad), report = await inspect(bad);
    expect(report.issues.filter(i => i.code === "TEXT_OVERLAP")).toMatchObject([{ clipId: "scene", elementId: "hf-title", otherElementId: "hf-subtitle", severity: "P1", time: expect.any(Number), bounds: expect.any(Object) }]);
    expect(bad).toEqual(before);
    const fixed = structuredClone(bad); fixed.clips[0].motion!.props.subtitleY = .64;
    expect((await inspect(fixed)).issues.filter(i => i.code === "TEXT_OVERLAP")).toEqual([]);
    // Lines and animated inline words belonging to one heading are not separate blocks.
    const heading = structuredClone(bad); heading.clips[0].motion!.props.subtitle = "";
    expect((await inspect(heading)).issues.filter(i => i.code === "TEXT_OVERLAP")).toEqual([]);
    const hidden = structuredClone(bad); hidden.clips[0].opacity = 0;
    expect((await inspect(hidden)).issues.filter(i => i.code === "TEXT_OVERLAP")).toEqual([]);
  }
  const first = { ...reveal, duration: .1 }, next = scene(true, { id: "next", start: .1, duration: .1 });
  const transitioning = film(true, { clips: [first, next], transitions: [{ id: "whip", fromClipId: first.id, toClipId: next.id, kind: "whip-left", duration: .2 }] });
  const report = await inspect(transitioning);
  expect(report.issues.filter(i => i.code === "TEXT_OVERLAP")).toMatchObject([{ clipId: "scene", elementId: "hf-title", otherElementId: "hf-subtitle" }]);
  expect(report.issues.filter(i => i.code === "TEXT_OVERLAP").every(i => !i.otherClipId)).toBe(true);
  const impossible = film(true, { clips: [{ ...reveal, motion: { ...reveal.motion!, props: { ...reveal.motion!.props, subtitleY: .46 } } }] });
  const proposal = await session.page.evaluate(raw => window.__v4vKit.sceneLayout("scene", raw), impossible);
  expect(proposal.applicable).toBe(false); expect(proposal.operations).toEqual([]);
  expect(proposal.report.issues.map(i => i.code)).toContain("TEXT_OVERLAP");
}, 45000);

for (const pack of HYPERFRAMES_PACKAGES) it(`${pack.id}: keeps labels readable across canvas sizes and scene insets`, async () => {
  for (const aspect of Object.keys(ASPECTS) as (keyof typeof ASPECTS)[]) for (const scale of [.5, 1]) {
    const [width, height] = ASPECTS[aspect];
    const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: Math.round(width * scale / 2) * 2, height: Math.round(height * scale / 2) * 2, clips: [clipSchema.parse({
      id: "hf-scene", kind: "motion", trackId: "visual", start: 0, duration: .1,
      motion: { blockId: pack.blockId, htmlPackageId: pack.id, timeOffset: 2, sourceDuration: 3, props: { title: "Власна історія", label: "ПІДПИС", subtitle: "Ваші матеріали. Ваше відео." } },
    })] });
    for (const candidate of [timeline, applyTemplateSceneLayout(timeline, aspect)]) {
      const report = await inspect(candidate);
      expect(report.clips[0].minFontSize).toBeGreaterThanOrEqual(28 * scale - .01);
      expect(report.issues.filter(i => ["TEXT_TOO_SMALL", "TEXT_BOX_OVERFLOW", "TEXT_SAFE_AREA", "TEXT_OVERLAP"].includes(i.code))).toEqual([]);
    }
  }
  const custom = applyTemplateSceneLayout(timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 1080, height: 1920, clips: [clipSchema.parse({
    id: "hf-scene", kind: "motion", trackId: "visual", start: 0, duration: .1,
    motion: { blockId: pack.blockId, htmlPackageId: pack.id, timeOffset: 2, sourceDuration: 3, props: { title: "Власна історія", label: "ПІДПИС", subtitle: "Власне відео" } },
  })] }), "9:16");
  custom.clips[0].motion!.layout!.minFontSize = 40;
  custom.clips[0].animations = [{ property: "scale", keyframes: [{ time: 0, value: .75, easing: "linear" }] }];
  expect((await inspect(custom)).clips[0].minFontSize).toBeGreaterThanOrEqual(39.99);
}, 60000);

it("proposes readable native/HTML content without changing copy or timing, and preserves legacy pixels when cleared", async () => {
  for (const html of [false, true]) {
    const clip = scene(html); clip.motion!.props.label = "ПІДПИС";
    const timeline = film(html, { safeAreaProfile: { id: "spec-portrait-1080", version: 1 }, clips: [clip] });
    await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), timeline); const before = await session.frame(.25);
    const proposal = await session.page.evaluate(raw => window.__v4vKit.sceneLayout("scene", raw), timeline);
    expect(proposal).toMatchObject({ changed: true, applicable: true, operations: [{ type: "set_scene_layout", clipId: "scene" }] });
    const fitted = applyEditorOperations(timeline, proposal.operations);
    expect(fitted.clips[0]).toEqual({ ...clip, motion: { ...clip.motion!, layout: proposal.proposedLayout } });
    expect(proposal.report.clips[0].minFontSize).toBeGreaterThanOrEqual(13.99);
    expect(proposal.report.issues.filter(i => ["TEXT_SAFE_AREA", "TEXT_TOO_SMALL", "TEXT_BOX_OVERFLOW"].includes(i.code))).toEqual([]);
    await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), fitted); const fittedFrame = await session.frame(.25); expect(fittedFrame).not.toEqual(before);
    const split = applyEditorOperations(fitted, [{ type: "split_clip", clipId: "scene", time: .2, newClipId: "scene-right" }]);
    expect(split.clips.every(c => JSON.stringify(c.motion!.layout) === JSON.stringify(proposal.proposedLayout))).toBe(true);
    await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), split); expect(await session.frame(.25)).toEqual(fittedFrame);
    const restored = applyEditorOperations(fitted, [{ type: "set_scene_layout", clipId: "scene", layout: null }]);
    expect(restored).toEqual(timeline); await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), restored); expect(await session.frame(.25)).toEqual(before);
    const impossible = film(html, { ...timeline, clips: [{ ...clip, motion: { ...clip.motion!, props: { title: "W".repeat(4000) } } }] });
    const refused = await session.page.evaluate(raw => window.__v4vKit.sceneLayout("scene", raw), impossible);
    expect(refused.applicable).toBe(false); expect(refused.operations).toEqual([]); expect(refused.report.issues.map(i => i.code)).toContain("TEXT_BOX_OVERFLOW");
  }
}, 45000);

it("ignores invisible wrap spaces in HTML measurements while retaining real clipped-word findings", async () => {
  const clip = scene(true, { motion: { blockId: "list", htmlPackageId: "feature-columns", timeOffset: 2, sourceDuration: 3, styleOverrides: { font: "inter" }, props: { title: "ЙЇЄ · Київ — власна історія", label: "ПІДПИС", subtitle: "Власні матеріали та перевірені факти", items: ["Підготуйте власні матеріали", "Оберіть головну думку", "Перевірте готову історію"] } } });
  const timeline = film(true, { width: 1080, height: 1920, safeAreaProfile: { id: "spec-portrait-1080", version: 1 }, clips: [clip] });
  const proposal = await session.page.evaluate(raw => window.__v4vKit.sceneLayout("scene", raw), timeline);
  expect(proposal.applicable).toBe(true); expect(proposal.report.issues.map(i => i.code)).not.toContain("TEXT_BOX_OVERFLOW");
  const overlong = structuredClone(timeline); overlong.clips[0].motion!.props.items = ["W".repeat(500)];
  const rejected = await session.page.evaluate(raw => window.__v4vKit.sceneLayout("scene", raw), overlong);
  expect(rejected.applicable).toBe(false); expect(rejected.report.issues.map(i => i.code)).toContain("TEXT_BOX_OVERFLOW");
}, 45000);

it("plans clip-relative content areas, rejects unknown versions and moving geometry, and tolerates codec pixel rounding", () => {
  const timeline = film(false, { width: 540, height: 676, safeAreaProfile: { id: "editorial-feed", version: 1 } });
  expect(planSceneLayout(timeline, "scene")).toMatchObject({ version: 1, minFontSize: 28, insets: { left: .04, top: .06 } });
  expect(() => planSceneLayout({ ...timeline, height: 680 }, "scene")).toThrow("matching the canvas");
  expect(sceneLayoutSchema.safeParse({ version: 2, insets: { left: .04, right: .04, top: .06, bottom: .08 }, minFontSize: 28 }).success).toBe(false);
  expect(sceneLayoutSchema.safeParse({ version: 1, insets: { left: .8, right: .4, top: 0, bottom: 0 }, minFontSize: 28 }).success).toBe(false);
  expect(() => planSceneLayout(film(false, { clips: [scene(false, { rotation: 20 })] }), "scene")).toThrow("static geometry");
  const original = film(false); original.tracks.find(t => t.id === "visual")!.locked = true;
  expect(() => applyEditorOperations(original, [{ type: "set_scene_layout", clipId: "scene", layout: { version: 1, insets: { left: 0, right: 0, top: 0, bottom: 0 }, minFontSize: 28 } }])).toThrow("Unlock");
});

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

it("shows an internal text collision in Studio and clears it after an undoable subtitle correction", async () => {
  const studio = await startStudio(path.join(directory, "wrap-studio"), { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const original = film(true, { clips: [scene(true, { name: "Wrapped reveal", motion: { blockId: "end-card", htmlPackageId: "hf-brand-outro", timeOffset: 2, sourceDuration: 3, styleOverrides: { font: "inter" }, props: { variant: "reveal", title: "OUR BRAND", subtitle: "is different", titleSize: .2, titleY: .46, subtitleSize: .1, subtitleY: .59 } } })] });
    await studio.store.create(original, "wrapped-reveal-ui");
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    const check = async () => {
      await page.getByRole("button", { name: "Measure text layout", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "sampled frames" }).waitFor();
    };
    const collision = page.getByText('Text elements "title" and "subtitle" overlap within this scene.', { exact: false });
    await page.goto(`${studio.url}/video-editor?project=wrapped-reveal-ui`);
    await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Check", exact: true }).click();
    await page.getByRole("button", { name: /^Wrapped reveal, / }).press("Enter");
    await check(); await collision.waitFor();
    if (process.env.V4V_WRAP_SCREENSHOT) await page.screenshot({ path: process.env.V4V_WRAP_SCREENSHOT });
    await page.getByLabel("Supporting text centre Y (0–1)").fill("0.64");
    await page.getByLabel("Supporting text centre Y (0–1)").press("Tab");
    const savedY = async () => (await studio.store.get("wrapped-reveal-ui")).timeline.clips[0].motion!.props.subtitleY;
    await expect.poll(savedY, { timeout: 10000 }).toBe(.64);
    await check(); expect(await collision.count()).toBe(0);
    await page.getByRole("button", { name: /^Undo/ }).click(); await expect.poll(savedY, { timeout: 10000 }).toBe(.59);
    await check(); await collision.waitFor();
    await page.getByRole("button", { name: /^Redo/ }).click(); await expect.poll(savedY, { timeout: 10000 }).toBe(.64);
    await page.reload(); await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Check", exact: true }).click();
    await check(); expect(await collision.count()).toBe(0); expect(await savedY()).toBe(.64); expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 45000);

it("previews a scene-content proposal in Studio, then saves, undoes, reloads and restores the original layout", async () => {
  const studio = await startStudio(path.join(directory, "studio"), { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const original = film(false, { clips: [scene(false, { name: "Scene for layout" })] });
    await studio.store.create(original, "scene-layout-ui"); const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${studio.url}/video-editor?project=scene-layout-ui`); await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Check", exact: true }).click();
    await page.getByLabel("Safe-area profile", { exact: true }).selectOption("spec-portrait-1080");
    await expect.poll(async () => (await studio.store.get("scene-layout-ui")).timeline.safeAreaProfile?.id, { timeout: 10000 }).toBe("spec-portrait-1080");
    await page.getByRole("button", { name: /^Scene for layout, / }).press("Enter");
    await page.getByRole("button", { name: "Propose scene layout", exact: true }).click(); await page.getByRole("button", { name: "Apply scene layout", exact: true }).waitFor();
    expect((await studio.store.get("scene-layout-ui")).timeline.clips[0].motion!.layout).toBeUndefined();
    await page.getByRole("button", { name: "Apply scene layout", exact: true }).click();
    await expect.poll(async () => (await studio.store.get("scene-layout-ui")).timeline.clips[0].motion!.layout?.version, { timeout: 10000 }).toBe(1);
    const fitted = (await studio.store.get("scene-layout-ui")).timeline;
    expect(fitted.clips[0]).toEqual({ ...original.clips[0], motion: { ...original.clips[0].motion!, layout: fitted.clips[0].motion!.layout } });
    await page.getByRole("button", { name: /^Undo/ }).click(); await expect.poll(async () => (await studio.store.get("scene-layout-ui")).timeline.clips[0].motion!.layout, { timeout: 10000 }).toBeUndefined();
    await page.getByRole("button", { name: /^Redo/ }).click(); await expect.poll(async () => (await studio.store.get("scene-layout-ui")).timeline, { timeout: 10000 }).toEqual(fitted);
    await page.reload(); await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Check", exact: true }).click(); await page.getByRole("button", { name: /^Scene for layout, / }).press("Enter");
    await page.getByLabel("Show safe-area guides").check(); await page.getByRole("slider", { name: "Seek video", exact: true }).press("End"); await page.getByRole("slider", { name: "Seek video", exact: true }).press("ArrowLeft");
    if (process.env.V4V_SCENE_LAYOUT_SCREENSHOT) await page.screenshot({ path: process.env.V4V_SCENE_LAYOUT_SCREENSHOT });
    await page.getByRole("button", { name: "Restore original scene layout", exact: true }).click(); await expect.poll(async () => (await studio.store.get("scene-layout-ui")).timeline.clips[0], { timeout: 10000 }).toEqual(original.clips[0]);
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 45000);
