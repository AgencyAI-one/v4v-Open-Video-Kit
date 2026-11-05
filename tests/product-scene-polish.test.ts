import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { clipSchema, emptyTimeline, timelineSchema, type EditorClip } from "../packages/core/schema.js";
import { hyperframesScene } from "../packages/core/hyperframes-scenes.js";
import { ProjectStore, type DiskProject } from "../packages/local/project-store.js";
import { probeMedia } from "../packages/local/probe.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { startStudio } from "../packages/local/studio-server.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { renderProject } from "../packages/local/render.js";
import { runProcess } from "../packages/local/process.js";

let directory: string, store: ProjectStore, project: DiskProject;
const evidence = process.env.HYPERFRAMES_EVIDENCE;
const logo = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="24 41 1167 1167"><rect x="24" y="41" width="1167" height="1167" rx="190" fill="#c63638"/><path d="M210 290H400L607 770L815 290H1000L700 990H510Z" fill="white"/></svg>';
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "ovk-polish-")); store = new ProjectStore(path.join(directory, "store"));
  project = await store.create({ ...emptyTimeline(), version: 2, width: 540, height: 960, fps: 24, brand: { accent: "#c63638", background: "#101825", foreground: "#ffffff", font: "oswald" } });
  await writeFile(path.join(directory, "logo.svg"), logo);
  await writeFile(path.join(directory, "screen.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960"><rect width="540" height="960" fill="#17334a"/><rect width="540" height="67.2" fill="#ff0000"/><g fill="#f1f4f8"><rect x="40" y="200" width="460" height="120" rx="12"/><rect x="40" y="400" width="460" height="120" rx="12"/><rect x="40" y="600" width="460" height="120" rx="12"/></g><g font-family="Arial" font-size="30" fill="#17334a"><text x="65" y="270">RESOURCES</text><text x="65" y="470">COMPANY</text><text x="65" y="670">YOUR JOB</text></g></svg>');
  for (const id of ["logo", "screen"]) project = (await store.addAsset(project.id, project.revision, path.join(directory, `${id}.svg`), { id })).project;
  if (evidence) await mkdir(evidence, { recursive: true });
}, 30000);
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
const scene = (id: string, props: Record<string, unknown>, mediaAssetId?: string) => clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: 1.5, motion: { blockId: id === "hf-brand-outro" ? "end-card" : id === "hf-color-card" ? "title" : "product", htmlPackageId: id, props, mediaAssetId } });
async function open(clip: EditorClip) {
  project = await store.update(project.id, (await store.get(project.id)).revision, { ...project.timeline, clips: [clip], transitions: [] });
  return openFrameSession(store, await store.snapshot(project.id, project.revision));
}
const runtime = (session: Awaited<ReturnType<typeof openFrameSession>>) => session.page.frames().find(frame => frame.url().endsWith("/hyperframes/runner.html"))!;
async function save(name: string, frame: Buffer) { if (evidence) await writeFile(path.join(evidence, `issue-1-${name}.png`), frame); }

it("imports the reported offset-viewBox SVG, preserves original bytes in ZIP and renders it sharply", async () => {
  expect(project.assets.find(a => a.id === "logo")).toMatchObject({ width: 48, height: 48, mimeType: "image/svg+xml", kind: "image" });
  expect(await probeMedia(await store.assetPath(project, "logo"))).toMatchObject({ width: 48, height: 48, codec: "svg" });
  const session = await open(scene("hf-brand-outro", { title: "YOUR BRAND", variant: "reveal", subtitle: "Make your move" }, "logo"));
  try {
    await save("brand-reveal", await session.frame(1.2));
    const metrics = await runtime(session).evaluate(() => { const title = document.getElementById("hf-title")!, image = document.getElementById("hf-media") as HTMLImageElement, rect = title.getBoundingClientRect(); return { text: title.textContent, size: parseFloat(getComputedStyle(title).fontSize), centre: rect.y + rect.height / 2, imageWidth: image.naturalWidth }; });
    expect(metrics.text).toBe("YOUR BRAND"); expect(metrics.size).toBeGreaterThanOrEqual(90); expect(metrics.centre).toBeCloseTo(960 * .48, 0); expect(metrics.imageWidth).toBe(2048);
  } finally { await session.close(); }
  const restored = await importProjectArchive(store, await exportProjectArchive(store, project.id, project.revision));
  expect((await readFile(await store.assetPath(restored, "logo"))).toString()).toBe(logo);
  await writeFile(path.join(directory, "invalid.svg"), '<svg width="0" height="0"/>');
  await expect(probeMedia(path.join(directory, "invalid.svg"))).rejects.toMatchObject({ code: "INVALID_INPUT" });
}, 45000);

it("lifts three original source crops with outlines and allows 95 percent frame width", async () => {
  const session = await open(scene("hf-screen-focus", { cropX: 40 / 540, cropY: 200 / 960, cropWidth: 460 / 540, cropHeight: 120 / 960, maxWidth: .95, maxHeight: .8, card2Crop: [40 / 540, 400 / 960, 460 / 540, 120 / 960], card3Crop: [40 / 540, 600 / 960, 460 / 540, 120 / 960], tags: ["FREE", "ONLINE", "PLAYER-RUN"] }, "screen"));
  try {
    const final = await session.frame(1.2); await save("stacked-cards", final);
    const metrics = await runtime(session).evaluate(() => ["", "-2", "-3"].map(suffix => { const card = document.getElementById(`hf-focus${suffix}`)!, canvas = document.getElementById(`hf-detail${suffix}`) as HTMLCanvasElement, box = card.getBoundingClientRect(); return { width: box.width, top: box.top, bottom: box.bottom, pixels: canvas.getContext("2d")!.getImageData(30, 30, 1, 1).data[0], outline: getComputedStyle(document.getElementById(`hf-outline${suffix}`)!).borderColor }; }));
    for (const item of metrics) { expect(item.width).toBeCloseTo(513, 0); expect(item.pixels).toBeGreaterThan(200); expect(item.outline).toBe("rgb(198, 54, 56)"); }
    expect(metrics[1].top).toBeGreaterThan(metrics[0].bottom); expect(metrics[2].top).toBeGreaterThan(metrics[1].bottom);
    await session.frame(.1); expect(await session.frame(1.2)).toEqual(final);
  } finally { await session.close(); }
}, 30000);

it("counts and fills a percentage bar on both colour cards and real UI, including backward seeks", async () => {
  for (const id of ["hf-color-card", "hf-screen-focus"]) {
    const session = await open(scene(id, { title: "VERIFIED VALUE", counterFrom: 50, counterTo: 69.89, counterDecimals: 2, counterSuffix: "%", counterDuration: 1, counterBar: true, ...(id === "hf-screen-focus" ? { cropX: 40 / 540, cropY: 200 / 960, cropWidth: 460 / 540, cropHeight: 120 / 960 } : {}) }, id === "hf-screen-focus" ? "screen" : undefined));
    try {
      const half = await session.frame(.5);
      expect(await runtime(session).locator("#hf-counter").textContent()).toBe("59.95%");
      expect(await runtime(session).locator("#hf-bar-fill").evaluate(el => (el as HTMLElement).style.width)).toBe("59.945%");
      const final = await session.frame(1.2); expect(await runtime(session).locator("#hf-counter").textContent()).toBe("69.89%"); expect(final).not.toEqual(half);
      await save(`${id}-counter`, final); expect(await session.frame(.5)).toEqual(half);
    } finally { await session.close(); }
  }
}, 40000);

it("excludes phone chrome throughout the camera move and positions an independent pin and map tags", async () => {
  const session = await open(scene("hf-image-camera", { safeY: .07, fromX: .5, fromY: .07, targetX: .5, targetY: .1, fromZoom: 1, zoom: 1.2, pinX: .8, pinY: .3, tags: ["FREE", "ONLINE", "PLAYER-RUN"] }, "screen"));
  try {
    for (const time of [0, .3, 1.2]) {
      const pixels = await session.frame(time);
      const geometry = await runtime(session).evaluate(() => { const image = document.getElementById("hf-media")!.getBoundingClientRect(), pin = document.getElementById("hf-pin")!.getBoundingClientRect(); return { redBottom: image.top + image.height * .07, pinX: pin.x + pin.width / 2, expectedPinX: image.left + image.width * .8 }; });
      expect(geometry.redBottom).toBeLessThanOrEqual(.1);
      expect(geometry.pinX).toBeCloseTo(geometry.expectedPinX, 0);
      expect(await runtime(session).locator("#hf-tag-2").textContent()).toBe("PLAYER-RUN");
      if (time === 1.2) await save("safe-camera-tags", pixels);
    }
  } finally { await session.close(); }
}, 30000);

it("rejects invalid crop stacks and safe regions, and keeps enhanced text readable in all four formats", async () => {
  expect(hyperframesScene("hf-screen-focus")!.schema.safeParse({ card3Crop: [0, 0, .5, .5] }).success).toBe(false);
  expect(hyperframesScene("hf-screen-focus")!.schema.safeParse({ card2Crop: [.8, 0, .5, .5] }).success).toBe(false);
  expect(hyperframesScene("hf-image-camera")!.schema.safeParse({ safeY: .9, safeHeight: .2 }).success).toBe(false);
  const session = await open(scene("hf-color-card", { counterTo: 100 }));
  try {
    for (const [width, height] of [[540, 960], [960, 540], [540, 540], [540, 676]]) for (const clip of [scene("hf-brand-outro", { title: "YOUR BRAND", variant: "reveal", subtitle: "Make your move", items: ["FREE", "ONLINE"], cta: "JOIN NOW" }), scene("hf-color-card", { title: "READY", counterFrom: 0, counterTo: 100, counterSuffix: "%", counterBar: true }), scene("hf-image-camera", { title: "SWEDEN", tags: ["FREE", "ONLINE", "PLAYER-RUN"] })]) {
      clip.motion!.timeOffset = 2; clip.motion!.sourceDuration = 4;
      const timeline = timelineSchema.parse({ ...project.timeline, width, height, clips: [clip] });
      const report = await session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), timeline);
      expect(report.issues.filter(i => ["TEXT_TOO_SMALL", "TEXT_BOX_OVERFLOW", "TEXT_SAFE_AREA", "TEXT_OFF_CANVAS"].includes(i.code)), `${clip.motion!.htmlPackageId} ${width}×${height}`).toEqual([]);
    }
  } finally { await session.close(); }
}, 60000);

it("exports whip and zoom-through transitions without adding a frame and restores all controls from ZIP", async () => {
  const clips = [scene("hf-brand-outro", { title: "YOUR BRAND", variant: "reveal" }, "logo"), scene("hf-image-camera", { title: "MAKE YOUR MOVE", safeY: .07, tags: ["FREE", "ONLINE"] }, "screen"), scene("hf-color-card", { counterFrom: 0, counterTo: 100, counterSuffix: "%", counterBar: true })].map((clip, i) => ({ ...clip, id: `beat-${i}`, start: i * 1.5 }));
  const transitions = [{ id: "whip", fromClipId: "beat-0", toClipId: "beat-1", kind: "whip-left", duration: .25 }, { id: "zoom", fromClipId: "beat-1", toClipId: "beat-2", kind: "zoom-through", duration: .25 }];
  project = await store.update(project.id, (await store.get(project.id)).revision, { ...project.timeline, clips, transitions });
  const bundle = await exportProjectArchive(store, project.id, project.revision), restored = await importProjectArchive(store, bundle);
  expect(restored.timeline).toEqual(project.timeline);
  const out = path.join(evidence || directory, "issue-1-preview.mp4"), result = await renderProject(store, restored.id, restored.revision, out, { overwrite: true });
  expect(result.frames).toBe(108); expect(result.checks.ok).toBe(true);
  await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", out, "-f", "null", "-"]);
  if (evidence) await writeFile(path.join(evidence, "issue-1-demo.v4v.zip"), bundle);
}, 120000);

it("edits reveal, counters and SVG logos in Studio with undo and reload", async () => {
  const studio = await startStudio(store.root, { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    await page.getByText("2 in project", { exact: true }).waitFor();
    const upload = page.waitForResponse(response => response.url().endsWith("/api/video-editor/media") && response.request().method() === "POST");
    await page.locator('input[type="file"][accept="image/*,video/*,audio/*"]').setInputFiles(path.join(directory, "logo.svg"));
    const uploaded = await upload; expect(uploaded.status()).toBe(201);
    const imported = (await uploaded.json()).media;
    expect(imported).toMatchObject({ width: 48, height: 48, kind: "image" });
    const served = await page.request.get(new URL(imported.url, studio.url).href);
    expect(served.headers()["content-type"]).toBe("image/svg+xml"); expect(served.headers()["content-security-policy"]).toContain("sandbox");
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.some(clip => clip.name === "logo.svg"), { timeout: 10000 }).toBe(true);
    await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Scenes", exact: true }).click();
    await page.getByRole("button", { name: /^Tags, logo & button · HyperFrames/ }).click();
    const form = page.getByRole("form", { name: "Create your scene" });
    await form.getByLabel("Brand presentation").selectOption("reveal"); await form.getByLabel("Heading", { exact: true }).fill("EDITABLE BRAND"); await form.getByLabel("Your image or video").selectOption("logo");
    await page.getByRole("button", { name: "Add scene", exact: true }).click();
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.variant, { timeout: 10000 }).toBe("reveal");
    await page.getByRole("button", { name: /^Tags, logo & button · HyperFrames, / }).press("Enter");
    await page.getByLabel("Heading centre Y (0–1)").fill("0.4"); await page.getByLabel("Heading centre Y (0–1)").press("Tab");
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.titleY, { timeout: 10000 }).toBe(.4);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.titleY, { timeout: 10000 }).toBeUndefined();
    await page.reload();
    await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Scenes", exact: true }).click();
    await page.getByRole("button", { name: /^Colour statement · HyperFrames/ }).click();
    await form.getByLabel("Count to (enables counter)").fill("100"); await form.getByLabel("Counter suffix").fill("%"); await form.getByLabel("Show percentage bar").check();
    await page.getByRole("button", { name: "Add scene", exact: true }).click();
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.counterBar, { timeout: 10000 }).toBe(true);
    expect((await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.counterTo).toBe(100);
    expect(errors).toEqual([]);
    if (evidence) await page.screenshot({ path: path.join(evidence, "issue-1-studio.png") });
  } finally { await browser.close(); await studio.close(); }
}, 60000);
