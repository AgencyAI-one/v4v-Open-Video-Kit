import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSchema, emptyTimeline, timelineSchema, type Timeline } from "../packages/core/schema.js";
import { EDITOR_FONT_CATALOG } from "../packages/core/fonts.js";
import { checkTimeline } from "../packages/core/check.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";

let directory: string, session: Awaited<ReturnType<typeof openFrameSession>>;
const text = (overrides = {}) => clipSchema.parse({ id: "text", kind: "text", trackId: "titles", start: 0, duration: 2, x: .1, y: .2, width: .8, height: .6, fontFamily: "inter", fontSize: 32, text: "Україна · Відео · ЙЇЄ", textBackground: false, textShadow: false, ...overrides });
const film = (overrides = {}): Timeline => timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 640, height: 360, background: "#102030", clips: [text()], ...overrides });
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-layout-tests-")); const store = new ProjectStore(directory), p = await store.create(film()); session = await openFrameSession(store, await store.snapshot(p.id, p.revision)); });
afterAll(async () => { await session?.close(); await rm(directory, { recursive: true, force: true }); });
const inspect = (timeline: Timeline) => session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), timeline);

it("contains actual rendered Ukrainian glyph pixels for all 12 fonts and four aspect ratios", async () => {
  for (const [width, height] of [[270, 480], [480, 270], [320, 320], [320, 400]]) for (const font of EDITOR_FONT_CATALOG) {
    const timeline = film({ width, height, clips: [text({ fontFamily: font.id, fontSize: 20, text: "ЙЇЄ · Kyiv" })] });
    await session.page.evaluate(raw => window.__v4vKit.prepare(raw, []), timeline);
    const report = await inspect(timeline), bounds = report.clips[0].bounds!;
    const pixels = await session.page.evaluate(async () => {
      await window.__v4vKit.frame(1); const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!, c = canvas.getContext("2d")!;
      const data = c.getImageData(0, 0, canvas.width, canvas.height).data; let left = canvas.width, right = 0, top = canvas.height, bottom = 0;
      for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) { const i = (y * canvas.width + x) * 4; if (Math.max(Math.abs(data[i] - 16), Math.abs(data[i + 1] - 32), Math.abs(data[i + 2] - 48)) > 30) { left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); } }
      return { left, right, top, bottom };
    });
    for (const edge of ["left", "right", "top", "bottom"] as const) expect(Math.abs(bounds[edge] - pixels[edge]), `${font.id} ${width}x${height} ${edge}`).toBeLessThanOrEqual(2);
  }
}, 60000);

it("aligns glyphs and fitted backgrounds, while checking visible ink against the safe area", async () => {
  const shortTitle = text({ text: "Marble", x: .09, width: .91, fontSize: 40, textBackground: true, backgroundFit: "text" });
  const legacy = film({ clips: [shortTitle] });
  const setAlignment = (timeline: Timeline, textAlign: "left" | "right" | "center") =>
    applyEditorOperations(timeline, [{ type: "update_clip", clipId: "text", changes: { textAlign } }]);
  const measure = async (timeline: Timeline) => (await inspect(timeline)).clips[0].bounds!;
  expect(await measure(legacy)).toEqual(await measure(setAlignment(legacy, "center")));

  const left = setAlignment(legacy, "left");
  expect(checkTimeline(left).issues.map(issue => issue.code)).not.toContain("SAFE_AREA");
  expect((await measure(left)).left).toBeCloseTo(.09 * legacy.width);
  expect((await inspect(left)).issues.map(issue => issue.code)).not.toContain("TEXT_SAFE_AREA");

  const right = setAlignment(legacy, "right");
  expect((await measure(right)).right).toBeCloseTo(legacy.width);
  expect((await inspect(right)).issues.map(issue => issue.code)).toContain("TEXT_SAFE_AREA");

  const lines = film({ clips: [text({ text: "Taj Mahal\nQuartzite", textAlign: "left", x: .14, width: .72, fontSize: 44, strokeWidth: 2 })] });
  expect((await measure(lines)).left).toBeCloseTo(.14 * lines.width);
  expect((await inspect(lines)).issues.map(issue => issue.code)).not.toContain("TEXT_BOX_OVERFLOW");

  const karaoke = film({ clips: [text({ text: "A name", textAlign: "right", x: .14, width: .72, activeWordEffect: "color",
    wordTimings: [{ text: "A", start: 0, end: 1 }, { text: "name", start: 1, end: 2 }],
  })] });
  const ink = await measure(karaoke);
  expect(ink.right).toBeCloseTo(.86 * karaoke.width, -1);
  expect(ink.left).toBeGreaterThan(karaoke.width * .5);
});

it("finds long-text overflow, proposes a readable size without writing, and refuses impossible or animated fits", async () => {
  const timeline = film({ clips: [text({ fontSize: 100, y: .4, height: .16, width: .6, x: .2, text: "Довгий український заголовок про власну майстерню відео" })] });
  expect((await inspect(timeline)).issues.map(i => i.code)).toContain("TEXT_BOX_OVERFLOW");
  const proposal = await session.page.evaluate(raw => window.__v4vKit.textFit("text", {}, raw), timeline);
  expect(proposal.changed).toBe(true); expect(proposal.proposedSize).toBeLessThan(100); expect(timeline.clips[0].fontSize).toBe(100);
  const fitted = applyEditorOperations(timeline, proposal.operations); expect(fitted.clips[0]).toEqual({ ...timeline.clips[0], fontSize: proposal.proposedSize });
  expect((await inspect(fitted)).issues.map(i => i.code)).not.toContain("TEXT_BOX_OVERFLOW");
  const impossible = film({ clips: [text({ text: "W".repeat(150), width: .03, height: .03 })] });
  expect((await inspect(impossible)).issues.map(i => i.code)).toContain("TEXT_LINE_SQUEEZED");
  await expect(session.page.evaluate(raw => window.__v4vKit.textFit("text", {}, raw), impossible)).rejects.toThrow("No readable font size");
  await expect(session.page.evaluate(raw => window.__v4vKit.textFit("text", {}, raw), film({ clips: [text({ textAnimation: "shake" })] }))).rejects.toThrow("without geometry");
});

it("measures animated rotation and word pop, detects simultaneous overlap, contrast and incomplete samples", async () => {
  const animated = text({ text: "Власне відео", activeWordEffect: "pop", animationIntensity: 1, wordTimings: [{ text: "Власне", start: 0, end: 1 }, { text: "відео", start: 1, end: 2 }], animations: [{ property: "x", keyframes: [{ time: 0, value: .1 }, { time: 1, value: .9 }] }, { property: "rotation", keyframes: [{ time: 0, value: 0 }, { time: 1, value: 30 }] }] });
  const moving = await inspect(film({ clips: [animated] })); expect(moving.issues.map(i => i.code)).toContain("TEXT_OFF_CANVAS"); expect(moving.issues.find(i => i.code === "TEXT_OFF_CANVAS")!.time).toBeGreaterThan(0);
  const overlapping = await inspect(film({ clips: [text(), text({ id: "second" })] })); expect(overlapping.issues.map(i => i.code)).toContain("TEXT_OVERLAP");
  const separated = await inspect(film({ clips: [text({ duration: 1 }), text({ id: "second", start: 1, duration: 1 })] })); expect(separated.issues.map(i => i.code)).not.toContain("TEXT_OVERLAP");
  const low = await inspect(film({ clips: [text({ textBackground: true, backgroundOpacity: 1, backgroundColor: "#eeeeee", color: "#eeeeee" })] })); expect(low.issues.find(i => i.code === "TEXT_LOW_CONTRAST")!.value).toBe(1);
  const good = await inspect(film({ clips: [text({ textBackground: true, backgroundOpacity: 1, backgroundColor: "#000000", color: "#ffffff" })] })); expect(good.issues.map(i => i.code)).not.toContain("TEXT_LOW_CONTRAST"); expect(good.issues.map(i => i.code)).not.toContain("TEXT_CONTRAST_REVIEW");
  const custom = await session.page.evaluate(raw => window.__v4vKit.textLayout({ safeArea: { left: .4, right: .4, top: .4, bottom: .4 }, maxSamples: 3 }, raw), film());
  expect(custom.coverage.limited).toBe(true); expect(custom.issues.map(i => i.code)).toContain("TEXT_SAFE_AREA"); expect(custom.issues.map(i => i.code)).toContain("TEXT_SAMPLING_LIMIT");
});

it("excludes transition-scene overlaps at 19.07 s while retaining boundary and unrelated-layer warnings", async () => {
  const motion = (id: string, start: number, duration: number, trackId = "visual") => clipSchema.parse({ id, kind: "motion", trackId, start, duration,
    motion: { blockId: "title", htmlPackageId: "hf-type-reveal", timeOffset: 2, sourceDuration: 30, props: { title: "SAME WORDS" } },
  });
  const tracks = [...emptyTimeline().tracks, { id: "other", kind: "visual", name: "Other" }];
  const from = motion("from", 18, 1), to = motion("to", 19, 1);
  const overlay = motion("overlay", 19.04, .07, "overlay");
  const transition = { id: "whip", fromClipId: "from", toClipId: "to", kind: "whip-left", duration: .4 };
  const timeline = film({ fps: 30, tracks, clips: [from, to, overlay] });
  const before = (await inspect(timeline)).issues.find(issue => issue.code === "TEXT_OVERLAP");
  expect(before?.time).toBeCloseTo(19.07, 2);
  const during = film({ ...timeline, transitions: [transition] });
  expect((await inspect(during)).issues.filter(issue => issue.code === "TEXT_OVERLAP")).toEqual([]);
  const boundary = film({ ...during, clips: [from, to, motion("overlay", 19.2, .1, "overlay")] });
  expect((await inspect(boundary)).issues.find(issue => issue.code === "TEXT_OVERLAP")?.time).toBeCloseTo(19.2, 2);
  const unrelated = film({ ...during, clips: [from, to, overlay, motion("other", 19.04, .07, "other")] });
  expect((await inspect(unrelated)).issues.filter(issue => issue.code === "TEXT_OVERLAP")).toMatchObject([{ clipId: "overlay", otherClipId: "other" }]);
}, 30000);

it("measures and fits through Studio with guides, an explicit edit, undo and persisted timing", async () => {
  const studio = await startStudio(path.join(directory, "studio"), { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const original = film({ clips: [text({ name: "Long title", text: "Довгий український заголовок про власну майстерню відео", fontSize: 100, y: .4, height: .16, width: .6, x: .2 })] });
    await studio.store.create(original, "layout-ui"); const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${studio.url}/video-editor?project=layout-ui`);
    await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Check", exact: true }).click();
    await page.getByLabel("Show safe-area guides").check(); await page.getByLabel("Editorial safe-area guide").waitFor();
    await page.getByRole("button", { name: "Measure text layout", exact: true }).click(); await page.getByText(/Text ink extends beyond/).waitFor();
    await page.getByRole("button", { name: /^View / }).first().click();
    await page.getByRole("button", { name: "Propose text fit", exact: true }).click(); await page.getByRole("button", { name: "Apply proposed size", exact: true }).waitFor();
    if (process.env.V4V_LAYOUT_SCREENSHOT) await page.screenshot({ path: process.env.V4V_LAYOUT_SCREENSHOT, fullPage: true });
    expect((await studio.store.get("layout-ui")).timeline).toEqual(original);
    await page.getByRole("button", { name: "Apply proposed size", exact: true }).click();
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline.clips[0].fontSize, { timeout: 10000 }).toBeLessThan(100);
    if (process.env.V4V_LAYOUT_SCREENSHOT) await page.screenshot({ path: `${process.env.V4V_LAYOUT_SCREENSHOT}.fitted.png`, fullPage: true });
    expect((await studio.store.get("layout-ui")).timeline.clips[0].duration).toBe(2);
    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline, { timeout: 10000 }).toEqual(original);
    await page.getByLabel("Safe-area profile", { exact: true }).selectOption("spec-portrait-1080");
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline.safeAreaProfile?.id, { timeout: 10000 }).toBe("spec-portrait-1080");
    await page.getByRole("alert").filter({ hasText: "different aspect ratio" }).waitFor();
    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline, { timeout: 10000 }).toEqual(original);
    await page.getByLabel("Safe-area profile", { exact: true }).selectOption("editorial-landscape");
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline.safeAreaProfile?.id, { timeout: 10000 }).toBe("editorial-landscape");
    await page.getByText("Editorial margins & minimum size", { exact: true }).click();
    await page.getByLabel("Top margin %").fill("12");
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline.safeAreaProfile?.id, { timeout: 10000 }).toBe("custom");
    await page.getByLabel("Minimum size at 1080 short edge").fill("40");
    await page.getByLabel("Destination", { exact: true }).fill("Мій канал"); await page.getByLabel("Destination", { exact: true }).press("Tab");
    await expect.poll(async () => (await studio.store.get("layout-ui")).timeline.safeAreaProfile, { timeout: 10000 }).toMatchObject({ id: "custom", destination: "Мій канал", safeArea: { top: .12 }, minFontSize: 40 });
    const savedProfile = (await studio.store.get("layout-ui")).timeline.safeAreaProfile;
    await page.reload(); await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Check", exact: true }).click();
    expect(await page.getByLabel("Safe-area profile", { exact: true }).inputValue()).toBe("custom"); expect(await page.getByLabel("Destination", { exact: true }).inputValue()).toBe("Мій канал");
    expect((await studio.store.get("layout-ui")).timeline.safeAreaProfile).toEqual(savedProfile); expect((await studio.store.get("layout-ui")).timeline.clips).toEqual(original.clips);
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 45000);
