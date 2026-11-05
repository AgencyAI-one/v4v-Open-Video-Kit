import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { createBrandFont, customFontFamily } from "../packages/core/brand-font.js";
import fontManifest from "../packages/core/font-manifest.js";
import { ProjectStore, type DiskProject } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { renderProject } from "../packages/local/render.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { startStudio } from "../packages/local/studio-server.js";
import { buildProjectKeywordScenes } from "../packages/local/product-scenes.js";
import { runProcess } from "../packages/local/process.js";

let directory: string, store: ProjectStore, project: DiskProject;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "ovk-product-scenes-")); store = new ProjectStore(path.join(directory, "workspace"));
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await page.setContent('<html><body style="margin:0;background:#121824;color:#e9eff9;font:24px Arial"><header style="height:90px;background:#1e283b;box-sizing:border-box;padding:25px 50px;font-weight:700">WORLD / PLAY <span style="float:right;color:#98a6bc">Original UI fixture</span></header><main style="padding:50px"><div style="font-size:18px;color:#8995a8">YOUR PROFILE</div><h1 style="font-size:44px;margin:20px 0">Choose your next move</h1><section style="position:absolute;left:100px;top:250px;width:800px;height:210px;background:#f5f7fc;color:#182033;border-radius:14px;box-sizing:border-box;padding:30px"><span style="display:inline-block;width:80px;height:80px;background:#e31b36;border-radius:50%;vertical-align:middle;margin-right:24px"></span><span style="display:inline-block;vertical-align:middle"><strong style="font-size:38px">President of France</strong><br><span style="font-size:22px;color:#526078">Profile · independent strategy</span></span><div style="height:15px;background:#dce3ef;margin-top:25px;border-radius:10px"><div style="width:72%;height:15px;background:#e31b36;border-radius:10px"></div></div></section><footer style="position:absolute;top:520px;color:#8b98ac">Your company <b style="color:#fff">NORTH STAR</b><br><br>Source-grounded demonstration · no real product claims</footer></main></body></html>');
    await page.screenshot({ path: path.join(directory, "screen.png") });
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.setContent('<body style="margin:0;background:#162d43"><svg width="1000" height="700" xmlns="http://www.w3.org/2000/svg"><path d="M80 420L170 280 290 300 410 180 500 240 550 70 640 40 700 170 650 320 810 420 740 600 520 560 420 640 280 570 150 600Z" fill="#395c6f" stroke="#6f939e" stroke-width="4"/><g fill="#fff" font-family="Arial" font-size="32"><circle cx="350" cy="455" r="7" fill="#ef324b"/><text x="290" y="500">France</text><circle cx="650" cy="140" r="7" fill="#ef324b"/><text x="600" y="110">Sweden</text></g><text x="40" y="660" fill="#9eb9c8" font-family="Arial" font-size="20">Original schematic image · target-coordinate fixture</text></svg></body>');
    await page.screenshot({ path: path.join(directory, "map.png") });
    await page.setViewportSize({ width: 500, height: 300 });
    await page.setContent('<body style="margin:0;background:transparent"><svg width="500" height="300"><path d="M210 30L280 110 250 270 170 190Z" fill="#ed2340"/><path d="M290 30L360 110 330 270 250 190Z" fill="#fff"/></svg></body>');
    await page.screenshot({ path: path.join(directory, "logo.png"), omitBackground: true });
  } finally { await browser.close(); }
  project = await store.create({ ...emptyTimeline(), version: 2, width: 540, height: 960, fps: 24 });
  for (const id of ["screen", "map", "logo"]) project = (await store.addAsset(project.id, project.revision, path.join(directory, `${id}.png`), { id })).project;
  const face = fontManifest.find(f => f.id === "oswald")!.faces.find(f => f.path.includes("latin."))!;
  const customFont = await createBrandFont(await readFile(path.join(process.cwd(), "public", face.path)), { family: "Fixture brand", source: "Bundled OFL test font", license: "OFL-1.1" });
  project = await store.edit(project.id, project.revision, [{ type: "set_brand", brand: { background: "#10131d", foreground: "#ffffff", accent: "#ed2340", customFont } }]);
}, 30000);
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

const scenes = [
  { id: "hf-screen-focus", blockId: "product", mediaAssetId: "screen", props: { title: "YOUR NEXT MOVE", cropX: .1, cropY: 250 / 700, cropWidth: .8, cropHeight: 210 / 700, highlightX: .18, highlightY: .12, highlightWidth: .75, highlightHeight: .4 } },
  { id: "hf-image-camera", blockId: "product", mediaAssetId: "map", props: { title: "SWEDEN", fromX: .35, fromY: .65, targetX: .65, targetY: .2, zoom: 2.5, moveSeconds: .8 } },
  { id: "hf-media-hook", blockId: "title", mediaAssetId: "screen", props: { title: "YOUR NEXT MOVE", label: "MAKE IT COUNT", wordTimes: [0, .3, .7] } },
  { id: "hf-color-card", blockId: "title", props: { title: "NO PAY\nTO WIN", label: "SUPPLIED SLOGAN" } },
  { id: "hf-brand-outro", blockId: "end-card", mediaAssetId: "logo", props: { title: "MAKE YOUR MOVE", items: ["FREE", "ONLINE"], cta: "JOIN NOW · FREE" } },
] as const;
it("renders real UI crops, target-camera coordinates, timed words, brand colour and a logo/button with the embedded font", async () => {
  const evidence = process.env.HYPERFRAMES_EVIDENCE;
  if (evidence) await mkdir(evidence, { recursive: true });
  for (const scene of scenes) {
    const clip = clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: 1.5, motion: { htmlPackageId: scene.id, blockId: scene.blockId, props: scene.props, mediaAssetId: "mediaAssetId" in scene ? scene.mediaAssetId : undefined, ...(scene.id === "hf-color-card" ? { layout: { version: 1, minFontSize: 28, insets: { left: .04, right: .04, top: .06, bottom: .08 } } } : {}) } });
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clip] });
    const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const early = await session.frame(.05), final = await session.frame(1.2);
      const frame = session.page.frames().find(f => f.url().endsWith("/hyperframes/runner.html"))!;
      expect(await frame.evaluate(() => getComputedStyle(document.getElementById("hf-stage")!).fontFamily)).toContain(customFontFamily(project.timeline.brand!.customFont!));
      if (scene.id === "hf-screen-focus") {
        expect(await frame.evaluate(() => {
          const detail = document.getElementById("hf-detail") as HTMLCanvasElement, source = document.getElementById("hf-media") as HTMLImageElement, expected = document.createElement("canvas");
          expected.width = 800; expected.height = 210; expected.getContext("2d")!.drawImage(source, 100, 250, 800, 210, 0, 0, 800, 210);
          return { exactSourcePixels: expected.toDataURL() === detail.toDataURL(), outline: getComputedStyle(document.getElementById("hf-outline")!).borderColor, dim: Number(getComputedStyle(document.getElementById("hf-dim")!).opacity) };
        })).toEqual({ exactSourcePixels: true, outline: "rgb(237, 35, 64)", dim: .65 });
      }
      if (scene.id === "hf-image-camera") {
        const point = await frame.evaluate(() => { const pin = document.getElementById("hf-pin")!.getBoundingClientRect(); return { x: pin.x + pin.width / 2, y: pin.y + pin.height / 2 }; });
        expect(point.x).toBeCloseTo(270, 0); expect(point.y).toBeCloseTo(480, 0);
      }
      if (scene.id === "hf-media-hook") {
        await session.frame(.4);
        expect(await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>('[id^="hf-word-"]')].map(el => Number(getComputedStyle(el).opacity)))).toEqual([1, .625, 0]);
      }
      if (scene.id === "hf-color-card") {
        expect(await frame.evaluate(() => getComputedStyle(document.getElementById("hf-stage")!).backgroundColor)).toBe("rgb(237, 35, 64)");
        expect(await session.page.evaluate(async png => { const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode(); const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1; const ctx = canvas.getContext("2d")!; ctx.drawImage(image, 0, 0); return [...ctx.getImageData(0, 0, 1, 1).data]; }, final.toString("base64"))).toEqual([237, 35, 64, 255]);
      }
      if (scene.id === "hf-brand-outro") {
        expect(await frame.locator("#hf-cta").textContent()).toBe("JOIN NOW · FREE");
        expect(await frame.evaluate(() => getComputedStyle(document.getElementById("hf-media")!).filter)).toContain("drop-shadow");
      }
      expect(final).not.toEqual(early);
      expect(await session.frame(1.2)).toEqual(final);
      if (evidence) await writeFile(path.join(evidence, `${scene.id}-product.png`), final);
    } finally { await session.close(); }
  }
}, 90000);

it("exports and restores a keyword-built film with its original font and exact saved timing", async () => {
  const voiceFile = path.join(directory, "voice.wav");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=6", voiceFile]);
  project = (await store.addAsset(project.id, project.revision, voiceFile, { id: "voice-audio" })).project;
  project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: "voice-audio", start: 0, duration: 6 })] });
  const plan = { voiceClipId: "voice", words: scenes.map((scene, i) => ({ text: scene.id, start: i * 1.2, end: i * 1.2 + .4 })), beats: scenes.map((scene, i) => ({ wordIndex: i, sceneId: scene.id, mediaAssetId: "mediaAssetId" in scene ? scene.mediaAssetId : undefined, props: { ...scene.props, ...("wordTimes" in scene.props ? { wordTimes: [...scene.props.wordTimes] } : {}), ...("items" in scene.props ? { items: [...scene.props.items] } : {}) } })) };
  const preview = await buildProjectKeywordScenes(store, project.id, project.revision, plan, true);
  expect((await store.get(project.id)).revision).toBe(project.revision);
  const applied = await buildProjectKeywordScenes(store, project.id, project.revision, plan, false);
  project = await store.get(project.id);
  expect(applied.beats).toEqual(preview.beats); expect(project.timeline.clips[0].kind).toBe("audio");
  const bundle = await exportProjectArchive(store, project.id, project.revision);
  if (process.env.HYPERFRAMES_EVIDENCE) await writeFile(path.join(process.env.HYPERFRAMES_EVIDENCE, "product-scenes.v4v.zip"), bundle);
  const restored = await importProjectArchive(store, bundle);
  expect(restored.timeline).toEqual(project.timeline);
  const output = path.join(process.env.HYPERFRAMES_EVIDENCE || directory, "product-scenes.mp4");
  const render = await renderProject(store, restored.id, restored.revision, output, { overwrite: true });
  expect(render.frames).toBe(144); expect(render.checks.ok).toBe(true);
  await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-f", "null", "-"]);
  await expect(buildProjectKeywordScenes(store, project.id, project.revision - 1, plan, false)).rejects.toMatchObject({ code: "CONFLICT" });
}, 120000);

it("lets Studio create and edit a screen detail and import a brand font with undo", async () => {
  const studio = await startStudio(store.root, { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    await page.getByRole("button", { name: "Design", exact: true }).click();
    await page.getByRole("tab", { name: "Scenes", exact: true }).click();
    await page.getByRole("button", { name: /^Screen detail · HyperFrames/ }).click();
    const form = page.getByRole("form", { name: "Create your scene" });
    await form.getByLabel("Heading", { exact: true }).fill("REAL UI DETAIL");
    await form.getByLabel("Your image or video").selectOption("screen");
    await form.getByLabel("Detail left (0–1)").fill("0.1");
    await page.getByRole("button", { name: "Add scene", exact: true }).click();
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.cropX, { timeout: 10000 }).toBe(.1);
    await page.getByRole("button", { name: /^Screen detail · HyperFrames, / }).press("Enter");
    await page.getByLabel("Outline width (0–1)").fill("0.7");
    await page.getByLabel("Outline width (0–1)").press("Tab");
    await expect.poll(async () => (await store.get(project.id)).timeline.clips.at(-1)?.motion?.props.highlightWidth, { timeout: 10000 }).toBe(.7);
    await page.getByRole("tab", { name: "Styles", exact: true }).click();
    await page.getByText("Brand colors & font", { exact: true }).click();
    const face = fontManifest.find(f => f.id === "montserrat")!.faces.find(f => f.path.includes("latin."))!;
    const before = (await store.get(project.id)).timeline.brand!.customFont!;
    await page.getByLabel("Import brand font").setInputFiles(path.join(process.cwd(), "public", face.path));
    await expect.poll(async () => (await store.get(project.id)).timeline.brand?.customFont?.family, { timeout: 10000 }).toContain("montserrat");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await store.get(project.id)).timeline.brand?.customFont?.family, { timeout: 10000 }).toBe(before.family);
    if (process.env.HYPERFRAMES_EVIDENCE) await page.screenshot({ path: path.join(process.env.HYPERFRAMES_EVIDENCE, "product-studio.png") });
  } finally { await browser.close(); await studio.close(); }
}, 60000);

it("rasterizes an imported font and media hook for Canvas effects, and fails explicitly on corrupt font bytes", async () => {
  const clip = clipSchema.parse({ id: "raster", kind: "motion", trackId: "visual", start: 0, duration: 1, effects: [{ id: "pixelate", amount: 2 }], motion: { blockId: "title", htmlPackageId: "hf-media-hook", mediaAssetId: "screen", props: { title: "YOUR NEXT MOVE" } } });
  project = await store.update(project.id, (await store.get(project.id)).revision, { ...project.timeline, clips: [clip, clipSchema.parse({ id: "caption", kind: "text", trackId: "titles", start: 0, duration: 1, text: "BRAND CAPTION", useBrandFont: true, fontSize: 32, y: .8, height: .1, textBackground: false })] });
  const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
  try { expect((await session.frame(.8)).length).toBeGreaterThan(5000); }
  finally { await session.close(); }
  const corrupted = structuredClone(project.timeline);
  corrupted.brand!.customFont!.faces[0].sha256 = "0".repeat(64);
  project = await store.update(project.id, project.revision, corrupted);
  await expect(openFrameSession(store, await store.snapshot(project.id, project.revision))).rejects.toThrow("integrity check");
}, 45000);
