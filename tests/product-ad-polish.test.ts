import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSchema, emptyTimeline, timelineSchema, type EditorClip, type Timeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { hyperframesScene } from "../packages/core/hyperframes-scenes.js";
import { ProjectStore, type DiskProject } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { buildProjectKeywordScenes } from "../packages/local/product-scenes.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { renderProject } from "../packages/local/render.js";
import { runProcess } from "../packages/local/process.js";
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";

let directory: string, store: ProjectStore, project: DiskProject;
const evidence = process.env.PRODUCT_AD_EVIDENCE;
const crop = [.1, .3125, .8, .625];
const source = '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1600"><rect width="1000" height="1600" fill="#ee2222"/><text x="80" y="240" font-family="sans-serif" font-size="80" fill="white">STORE HEADLINE</text><rect x="100" y="500" width="800" height="1000" fill="#18384a"/><g fill="#ead89a"><rect x="200" y="650" width="600" height="130"/><rect x="200" y="850" width="600" height="130"/><rect x="200" y="1050" width="600" height="130"/></g><g fill="#18384a" font-family="sans-serif" font-size="40"><text x="240" y="730">PANCAKES</text><text x="240" y="930">BLUEBERRIES</text><text x="240" y="1130">SYRUP</text></g></svg>';
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "ovk-product-ad-")); store = new ProjectStore(path.join(directory, "workspace"));
  project = await store.create({ ...emptyTimeline(), version: 2, width: 540, height: 960, brand: { font: "inter", background: "#101825", foreground: "#ffffff", accent: "#22cc88" } });
  await writeFile(path.join(directory, "store-screen.svg"), source);
  project = (await store.addAsset(project.id, project.revision, path.join(directory, "store-screen.svg"), { id: "screen" })).project;
  if (evidence) await mkdir(evidence, { recursive: true });
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
const scene = (id: string, props: Record<string, unknown>, mediaAssetId = "screen") => clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: 1.5, motion: { blockId: ["hf-media-hook", "hf-color-card"].includes(id) ? "title" : "product", htmlPackageId: id, props, mediaAssetId: id === "hf-color-card" ? undefined : mediaAssetId } });
async function open(clips: EditorClip[], changes: Partial<Timeline> = {}) {
  project = await store.update(project.id, (await store.get(project.id)).revision, { ...project.timeline, clips, transitions: [], ...changes });
  return openFrameSession(store, await store.snapshot(project.id, project.revision));
}
const runtime = (session: Awaited<ReturnType<typeof openFrameSession>>) => session.page.frames().filter(frame => frame.url().endsWith("/hyperframes/runner.html")).at(-1)!;
async function save(name: string, bytes: Buffer) { if (evidence) await writeFile(path.join(evidence, `${name}.png`), bytes); }

it("fits the reported long words, exposes heading controls and warns only when words still split at the minimum", async () => {
  for (const id of ["hf-media-hook", "hf-color-card"]) for (const title of ["COUNTING CALORIES IS A PAIN", "GUESSING EVERY PORTION?"]) {
    const session = await open([scene(id, { title, titleSize: .19, titleY: .44 })]);
    try {
      await save(`${id}-${title.split(" ")[0]}`, await session.frame(1.2));
      const titleMetrics = await runtime(session).evaluate(() => {
        const el = document.getElementById("hf-title")!, box = el.getBoundingClientRect(), range = document.createRange(), walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let node: Node | null;
        const fragments: number[] = [];
        while ((node = walker.nextNode())) for (const word of node.textContent!.matchAll(/\S+/gu)) { range.setStart(node, word.index!); range.setEnd(node, word.index! + word[0].length); fragments.push(range.getClientRects().length); }
        return { text: el.textContent, size: parseFloat(getComputedStyle(el).fontSize), center: box.y + box.height / 2, fragments };
      });
      expect(titleMetrics.text).toBe(title); expect(titleMetrics.fragments.every(n => n === 1)).toBe(true);
      expect(titleMetrics.size).toBeLessThan(540 * .19); expect(titleMetrics.size).toBeGreaterThanOrEqual(14); expect(titleMetrics.center).toBeCloseTo(960 * .44, 0);
      const report = await session.page.evaluate(() => window.__v4vKit.textLayout());
      expect(report.issues.filter(i => ["TEXT_WORD_BREAK", "TEXT_BOX_OVERFLOW", "TEXT_TOO_SMALL"].includes(i.code))).toEqual([]);
      const impossible = timelineSchema.parse({ ...project.timeline, clips: [scene(id, { title: "W".repeat(250), titleSize: .4 })] });
      const failed = await session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), impossible);
      expect(failed.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: "TEXT_WORD_BREAK", clipId: "scene", elementId: "hf-title" })]));
      const hyphens = { ...project.timeline, clips: [scene(id, { title: Array(30).fill("WORD").join("-") })] };
      expect((await session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), hyphens)).issues.map(i => i.code)).not.toContain("TEXT_WORD_BREAK");
    } finally { await session.close(); }
  }
}, 60000);

it("keeps store headings outside the backdrop on focus, camera and hook without changing original source coordinates", async () => {
  for (const id of ["hf-screen-focus", "hf-image-camera", "hf-media-hook"]) {
    const props = id === "hf-media-hook" ? { mediaCrop: crop, dim: .2 } : { backgroundCrop: crop, cropX: .2, cropY: .4, cropWidth: .6, cropHeight: .35, dim: .2 };
    if (id === "hf-image-camera") for (const key of ["cropX", "cropY", "cropWidth", "cropHeight", "dim"]) delete (props as Record<string, unknown>)[key];
    const session = await open([scene(id, props)]);
    try {
      for (const time of [0, .3, 1.2]) {
        const png = await session.frame(time); if (time === 1.2) await save(`${id}-crop`, png);
        const red = await session.page.evaluate(async encoded => {
          const img = new Image(); img.src = `data:image/png;base64,${encoded}`; await img.decode(); const canvas = document.createElement("canvas"); canvas.width = img.width; canvas.height = img.height; const ctx = canvas.getContext("2d")!; ctx.drawImage(img, 0, 0); const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data; let red = 0;
          for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 1] < 70 && data[i + 2] < 70) red++; return red;
        }, png.toString("base64"));
        expect(red).toBe(0);
      }
      if (id === "hf-screen-focus") {
        const detail = await runtime(session).evaluate(() => { const canvas = document.getElementById("hf-detail") as HTMLCanvasElement; return { ratio: canvas.width / canvas.height, pixel: [...canvas.getContext("2d")!.getImageData(20, 40, 1, 1).data] }; });
        expect(detail.ratio).toBeCloseTo(600 / 560, 2); expect(detail.pixel[0]).toBeGreaterThan(200); // Original yellow food row, not a remapped crop.
      }
      const settled = await session.frame(1.2); await session.frame(.1); expect(await session.frame(1.2)).toEqual(settled);
    } finally { await session.close(); }
  }
  const restored = await importProjectArchive(store, await exportProjectArchive(store, project.id, project.revision));
  expect(restored.timeline.clips[0].motion!.props.mediaCrop).toEqual(crop);
  expect((await readFile(await store.assetPath(restored, restored.assets[0].id))).toString()).toBe(source);
}, 60000);

it("shows the exact rating or price on every frame when counter duration is zero, including reverse seeks", async () => {
  for (const id of ["hf-color-card", "hf-screen-focus"]) {
    const session = await open([scene(id, { title: "VERIFIED RATING", counterFrom: 0, counterTo: 4.8, counterDecimals: 1, counterSuffix: " / 5", counterDuration: 0, counterStart: .4 })]);
    try {
      for (const time of [0, .3, 1.2, .4, .033]) { await session.frame(time); expect(await runtime(session).locator("#hf-counter").textContent()).toBe("4.8 / 5"); }
      await save(`${id}-rating`, await session.frame(.5));
    } finally { await session.close(); }
  }
  expect(hyperframesScene("hf-color-card")!.schema.safeParse({ counterDuration: .001 }).success).toBe(false);
  expect(hyperframesScene("hf-image-camera")!.schema.safeParse({ backgroundCrop: crop, safeX: 0 }).success).toBe(false);
  for (const id of ["hf-screen-focus", "hf-image-camera", "hf-media-hook"]) expect(hyperframesScene(id)!.schema.safeParse({ [id === "hf-media-hook" ? "mediaCrop" : "backgroundCrop"]: [.8, 0, .5, 1] }).success).toBe(false);
}, 45000);

it("holds the same screenshot through keyword cuts, moves its outline and preserves split, ZIP and MP4", async () => {
  const voice = path.join(directory, "voice.wav"); await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2.4", voice]);
  project = (await store.addAsset(project.id, (await store.get(project.id)).revision, voice, { id: "voice" })).project;
  project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "narration", kind: "audio", trackId: "voice", assetId: "voice", start: 0, duration: 2.4, volume: 0, wordTimings: ["pancakes", "blueberries", "syrup"].map((text, i) => ({ text, start: i * .8, end: i * .8 + .5 })) })] });
  const plan = { voiceClipId: "narration", transition: { kind: "whip-left" as const, duration: .2 }, beats: [0, 1, 2].map(i => ({ wordIndex: i, sceneId: "hf-screen-focus", mediaAssetId: "screen", continueCard: i > 0, props: { backgroundCrop: crop, cropX: .2, cropY: .4, cropWidth: .6, cropHeight: .35, highlightX: .05, highlightY: .03 + i * .35, highlightWidth: .9, highlightHeight: .24 } })) };
  await buildProjectKeywordScenes(store, project.id, project.revision, plan, false); project = await store.get(project.id);
  const timeline = project.timeline, session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
  let fixed: Buffer;
  try {
    const geometry = async (time: number) => { await session.frame(time); return runtime(session).evaluate(() => { const card = document.getElementById("hf-focus")!.getBoundingClientRect(), line = document.getElementById("hf-outline")!; return { x: card.x, y: card.y, width: card.width, height: card.height, highlight: parseFloat(line.style.top) }; }); };
    const settled = await geometry(.7), cut = await geometry(.8), moved = await geometry(1.1);
    expect(cut).toEqual(settled); expect({ ...moved, highlight: cut.highlight }).toEqual(cut); expect(moved.highlight).toBeGreaterThan(cut.highlight);
    fixed = await session.frame(1.2); await session.frame(.9); expect(await session.frame(1.2)).toEqual(fixed); await save("continued-card", fixed);
  } finally { await session.close(); }
  const middle = timeline.clips.find(c => c.kind === "motion" && c.start === .8)!;
  const split = applyEditorOperations(timeline, [{ type: "split_clip", clipId: middle.id, time: 1.1, newClipId: "split" }]);
  const reopened = await open(split.clips, { transitions: split.transitions });
  try { expect(await reopened.frame(1.2)).toEqual(fixed!); } finally { await reopened.close(); }
  const restored = await importProjectArchive(store, await exportProjectArchive(store, project.id, project.revision));
  expect(restored.timeline.clips.find(c => c.id === middle.id)!.motion!.props.holdCard).toBe(true);
  const output = path.join(evidence || directory, "product-ad-polish.mp4"), report = await renderProject(store, restored.id, restored.revision, output, { overwrite: true });
  expect(report.frames).toBe(72); await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-f", "null", "-"]);
}, 90000);

it("edits crop and heading controls in Studio and preserves them through undo and reload", async () => {
  project = await store.update(project.id, (await store.get(project.id)).revision, { ...project.timeline, clips: [{ ...scene("hf-media-hook", { title: "COUNTING CALORIES IS A PAIN", mediaCrop: crop, titleSize: .19, titleY: .44 }), name: "Product hook" }], transitions: [] });
  const studio = await startStudio(store.root, { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    await page.getByRole("button", { name: /Product hook, / }).press("Enter");
    const heading = page.getByLabel("Heading centre Y (0–1)"), media = page.getByLabel("Media crop: left, top, width, height in source (0–1)");
    await expect.poll(() => heading.inputValue()).toBe("0.44");
    await media.fill("0.1, 0.35, 0.8, 0.55"); await media.press("Tab");
    await expect.poll(async () => (await store.get(project.id)).timeline.clips[0].motion!.props.mediaCrop, { timeout: 15000 }).toEqual([.1, .35, .8, .55]);
    await heading.fill("0.48"); await heading.press("Tab");
    await expect.poll(async () => (await store.get(project.id)).timeline.clips[0].motion!.props.titleY, { timeout: 15000 }).toBe(.48);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await store.get(project.id)).timeline.clips[0].motion!.props.titleY, { timeout: 15000 }).toBe(.44);
    await page.reload(); await page.getByRole("button", { name: /Product hook, / }).press("Enter");
    await expect.poll(() => heading.inputValue()).toBe("0.44");
    expect((await media.inputValue()).split(/[,\s]+/).map(Number)).toEqual([.1, .35, .8, .55]);
    const seek = page.getByRole("slider", { name: "Seek video", exact: true }); await seek.press("End"); await seek.press("ArrowLeft");
    await expect.poll(() => page.frames().filter(frame => frame.url().endsWith("/hyperframes/runner.html")).at(-1)?.locator("#hf-title").textContent()).toBe("COUNTING CALORIES IS A PAIN");
    await page.getByText("Preparing preview…", { exact: true }).waitFor({ state: "hidden", timeout: 20000 });
    await expect.poll(async () => page.frames().filter(frame => frame.url().endsWith("/hyperframes/runner.html")).at(-1)?.locator("#hf-title").evaluate(el => parseFloat(getComputedStyle(el).fontSize)), { timeout: 15000 }).toBeGreaterThan(30);
    if (evidence) { await page.screenshot({ path: path.join(evidence, "studio-controls.png") }); await page.getByRole("img", { name: "Video composition preview", exact: true }).screenshot({ path: path.join(evidence, "studio-preview.png") }); }
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 45000);
