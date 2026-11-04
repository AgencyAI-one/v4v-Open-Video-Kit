import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { get } from "node:http";
import { startStudio } from "../packages/local/studio-server.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { CAPTURE_BROWSER_ARGS } from "../packages/local/capture.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { quietAudio, musicAudio } from "./fixtures/quiet-audio.js";

let directory: string, alias: string | undefined, studio: Awaited<ReturnType<typeof startStudio>>, browser: Browser;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-studio-test-"));
  // macOS /var resolves to /private/var. Exercise a root alias on Linux as well.
  if (process.platform !== "win32") { alias = `${directory}-alias`; await symlink(directory, alias); }
  studio = await startStudio(alias || directory, { port: 0, capturePorts: {
    browser: () => chromium.launch({ headless: true, args: [...CAPTURE_BROWSER_ARGS, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] }),
    request: async url => ({ url, status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: Buffer.from('<html lang="uk"><title>Місто Нотатки</title><body style="background:#f4eedf;color:#27221e;font:32px Arial;padding:40px"><h1>Ідеї завжди поруч</h1><p>Оригінальна сторінка для перевірки capture.</p></body></html>') }),
  } });
  await studio.store.create({ ...emptyTimeline(), version: 2, width: 320, height: 320, clips: ["Intro", "Outro"].map((name, i) => clipSchema.parse({ id: `scene-${i}`, trackId: "visual", kind: "motion", name, start: i, duration: 1, motion: { blockId: "title", props: { title: name } } })) }, "ui");
  browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
});
afterAll(async () => { await browser?.close(); await studio?.close(); if (alias) await rm(alias, { force: true }); await rm(directory, { recursive: true, force: true }); });

describe("local Studio", () => {
  it("creates the user's scene without importing a demo and shows the actual added or restyled frame", async () => {
    let project = await studio.store.create({ ...emptyTimeline(), width: 540, height: 960 }, "own-scenes");
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(`${studio.url}/video-editor?project=${project.id}`);
      await page.getByRole("button", { name: "Design", exact: true }).click();
      await page.getByRole("button", { name: "Review Paper Notes", exact: true }).click();
      expect(await page.getByRole("button", { name: "Apply Paper Notes", exact: true }).innerText()).toBe("Вибрати для нових сцен");
      await page.getByRole("button", { name: "Apply Paper Notes", exact: true }).click();
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.style?.id, { timeout: 10000 }).toBe("paper-notes");
      project = await studio.store.get(project.id); expect(project.timeline.clips).toEqual([]); expect(project.assets).toEqual([]);
      await page.getByText("Paper Notes selected for new scenes.", { exact: false }).waitFor();
      await page.getByRole("tab", { name: "Scenes", exact: true }).click(); await page.getByRole("button", { name: /^Opening title/ }).click();
      const form = page.getByRole("form", { name: "Create your scene" });
      expect(await form.getByLabel("Heading", { exact: true }).inputValue()).toBe("");
      await page.getByRole("button", { name: "Add scene", exact: true }).click();
      expect((await studio.store.get(project.id)).timeline.clips).toEqual([]);
      await form.getByLabel("Heading", { exact: true }).fill("Моя власна історія"); await form.getByLabel("Supporting text", { exact: true }).fill("Жодних чужих демонстрацій");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      expect((await studio.store.get(project.id)).timeline.clips).toEqual([]);
      await page.getByRole("button", { name: /^Opening title/ }).click();
      await form.getByLabel("Heading", { exact: true }).fill("Моя власна історія"); await form.getByLabel("Supporting text", { exact: true }).fill("Мій текст і мій монтаж");
      await page.getByRole("button", { name: "Add scene", exact: true }).click();
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(1);
      project = await studio.store.get(project.id); const first = project.timeline.clips[0];
      expect(first.motion).toMatchObject({ styleId: "paper-notes", props: { title: "Моя власна історія", subtitle: "Мій текст і мій монтаж" } }); expect(project.assets).toEqual([]);
      expect(Number(await page.getByRole("slider", { name: "Seek video", exact: true }).inputValue())).toBeCloseTo(.8);
      await expect.poll(() => page.getByLabel("Video preview", { exact: true }).evaluate((canvas: HTMLCanvasElement) => {
        const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data; let dark = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] < 100 && data[i + 1] < 100 && data[i + 2] < 100 && data[i + 3] > 200) dark++;
        return dark;
      })).toBeGreaterThan(100);
      await page.getByRole("button", { name: /^Type poster/ }).click();
      await form.getByLabel("Heading", { exact: true }).fill("Друга власна сцена"); await page.getByRole("button", { name: "Add scene", exact: true }).click();
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(2);
      project = await studio.store.get(project.id); expect(project.timeline.clips[1].motion?.htmlPackageId).toBe("type-poster");
      expect(Number(await page.getByRole("slider", { name: "Seek video", exact: true }).inputValue())).toBeCloseTo(5.8);
      await page.getByRole("button", { name: "Undo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(1);
      await page.getByRole("button", { name: "Redo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(2);
      await page.getByRole("tab", { name: "Styles", exact: true }).click(); await page.getByRole("button", { name: "Review Signal Type", exact: true }).click(); await page.getByRole("button", { name: "Apply Signal Type", exact: true }).click();
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.style?.id, { timeout: 10000 }).toBe("signal-type");
      expect(Number(await page.getByRole("slider", { name: "Seek video", exact: true }).inputValue())).toBeCloseTo(.8);
      project = await studio.store.get(project.id); expect(project.timeline.clips[0].motion?.props).toEqual(first.motion!.props); expect(project.assets).toEqual([]);
      await page.reload(); await page.getByRole("button", { name: /^Opening title, / }).press("Enter");
      expect(await page.getByLabel("Heading", { exact: true }).inputValue()).toBe("Моя власна історія");
      if (process.env.TEST_SCENE_ARTIFACTS) {
        await page.getByRole("button", { name: "Design", exact: true }).click();
        await page.getByRole("button", { name: "Review Paper Notes", exact: true }).click(); await page.getByRole("button", { name: "Apply Paper Notes", exact: true }).click();
        await page.getByText("Preparing preview…", { exact: true }).waitFor({ state: "hidden" });
        await page.screenshot({ path: `${process.env.TEST_SCENE_ARTIFACTS}.png` });
        await page.getByRole("tab", { name: "Scenes", exact: true }).click(); await page.getByRole("button", { name: /^Product focus/ }).click();
        await form.getByLabel("Heading", { exact: true }).fill("Мій продукт"); await page.screenshot({ path: `${process.env.TEST_SCENE_ARTIFACTS}-compose.png` });
      }
      expect(errors).toEqual([]);
    } finally { await page.close(); }
  }, 60000);
  it("edits masks, undoes/redoes and persists their geometry through reload and ZIP", async () => {
    const project = await studio.store.create({ ...emptyTimeline(), version: 2, width: 480, height: 320, clips: [clipSchema.parse({ id: "masked-ui", kind: "motion", trackId: "visual", name: "Masked scene", start: 0, duration: 4, motion: { blockId: "title", htmlPackageId: "type-poster", props: { title: "Маски у Studio" } } })] }, "mask-ui");
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    try {
      await page.goto(`${studio.url}/video-editor?project=${project.id}`);
      await page.getByRole("button", { name: /^Masked scene, / }).press("Enter");
      await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Effects", exact: true }).click();
      await page.getByLabel("Mask shape", { exact: true }).waitFor({ timeout: 5000 }).catch(async error => { if (process.env.TEST_MASK_ARTIFACTS) await page.screenshot({ path: path.join(process.env.TEST_MASK_ARTIFACTS, "studio-mask-failure.png") }); throw new Error(`${error}\n${await page.locator("body").innerText()}`); });
      await page.getByLabel("Mask shape", { exact: true }).selectOption("circle");
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask?.shape, { timeout: 10000 }).toBe("circle");
      await page.getByRole("button", { name: "Undo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask, { timeout: 10000 }).toBeUndefined();
      await page.getByRole("button", { name: "Redo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask?.shape, { timeout: 10000 }).toBe("circle");
      await page.getByLabel("Mask width, %", { exact: true }).fill("80"); await page.getByLabel("Mask width, %", { exact: true }).press("Tab");
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask?.width, { timeout: 10000 }).toBe(.8);
      await page.getByLabel("Mask x, %", { exact: true }).fill("10"); await page.getByLabel("Mask x, %", { exact: true }).press("Tab");
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask?.x, { timeout: 10000 }).toBe(.1);
      await page.getByLabel("Mask shape", { exact: true }).selectOption("rounded-rect");
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask?.shape, { timeout: 10000 }).toBe("rounded-rect");
      await page.getByLabel("Mask corner radius, %", { exact: true }).fill("25"); await page.getByLabel("Mask corner radius, %", { exact: true }).press("Tab");
      await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask, { timeout: 10000 }).toMatchObject({ radius: .25, x: .1, width: .8 });
      const saved = await studio.store.get(project.id); await page.reload();
      expect((await studio.store.get(project.id)).timeline).toEqual(saved.timeline);
      const { exportProjectArchive, importProjectArchive } = await import("../packages/local/bundle.js");
      const restored = await importProjectArchive(studio.store, await exportProjectArchive(studio.store, project.id, saved.revision)); expect(restored.timeline).toEqual(saved.timeline);
      await page.getByRole("button", { name: /^Masked scene, / }).press("Enter"); await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Effects", exact: true }).click();
      await page.getByRole("slider", { name: "Seek video", exact: true }).press("End"); await page.getByRole("slider", { name: "Seek video", exact: true }).press("ArrowLeft");
      await page.getByText("Preparing preview…", { exact: true }).waitFor({ state: "hidden" });
      if (process.env.TEST_MASK_ARTIFACTS) await page.screenshot({ path: path.join(process.env.TEST_MASK_ARTIFACTS, "studio-mask.png") });
      await page.getByRole("button", { name: "Clear mask", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].mask, { timeout: 10000 }).toBeUndefined();
    } finally { await page.close(); }
  }, 45000);

  it("reviews measured music balance, applies and undoes automation, persists it and invalidates changed proposals", async () => {
    let project = await studio.store.create({ ...emptyTimeline(), width: 320, height: 320 }, "ducking-ui");
    for (const [id, bytes] of [["voice", quietAudio()], ["music", musicAudio()]] as const) {
      const file = path.join(directory, `ducking-ui-${id}.wav`); await writeFile(file, bytes);
      project = (await studio.store.addAsset(project.id, project.revision, file, { id })).project;
    }
    project = await studio.store.update(project.id, project.revision, { ...project.timeline, clips: [
      clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", name: "Balance voice", start: .5, duration: 3, volume: .25 }),
      clipSchema.parse({ id: "music", trackId: "music", kind: "audio", assetId: "music", name: "Balance music", start: 0, duration: 4 }),
    ] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    try {
      await page.goto(`${studio.url}/video-editor?project=${project.id}`);
      await page.getByRole("button", { name: /^Balance voice, / }).waitFor(); await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click();
      const panel = page.getByRole("region", { name: "Music ducking", exact: true });
      await panel.getByLabel("Voice clips", { exact: true }).selectOption(["voice"]); await panel.getByLabel("Music clips", { exact: true }).selectOption(["music"]);
      await panel.getByRole("button", { name: "Propose music ducking", exact: true }).click();
      const apply = panel.getByRole("button", { name: "Apply music ducking", exact: true }); await apply.waitFor();
      expect((await studio.store.get(project.id)).timeline).toEqual(project.timeline);
      expect(await panel.getByRole("alert").count()).toBe(0);
      if (process.env.TEST_DUCKING_SCREENSHOT) { await apply.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.TEST_DUCKING_SCREENSHOT}.proposal.png` }); }
      await panel.getByText("Balance & timing", { exact: true }).click(); await panel.getByLabel("Voice above music (dB)", { exact: true }).fill("13");
      await apply.waitFor({ state: "hidden" }); await panel.getByRole("button", { name: "Propose music ducking", exact: true }).click(); await apply.waitFor();
      await apply.click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[1].audioEnvelope?.purpose, { timeout: 10000 }).toBe("ducking");
      const saved = await studio.store.get(project.id);
      await page.getByRole("button", { name: "Undo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline, { timeout: 10000 }).toEqual(project.timeline);
      await page.getByRole("button", { name: "Redo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline, { timeout: 10000 }).toEqual(saved.timeline);
      await page.reload(); expect((await studio.store.get(project.id)).timeline).toEqual(saved.timeline);
      const stale = await page.request.post(`${studio.url}/api/video-editor/${project.id}/ducking`, { headers: { Origin: studio.url }, data: { revision: project.revision, voiceClipIds: ["voice"], musicClipIds: ["music"] } }); expect(stale.status()).toBe(409);
      const foreign = await page.request.post(`${studio.url}/api/video-editor/${project.id}/ducking`, { headers: { Origin: "https://outside.invalid" }, data: { revision: saved.revision, voiceClipIds: ["voice"], musicClipIds: ["music"] } }); expect(foreign.status()).toBe(403);
    } finally { await page.close(); }
  }, 45000);
  it("reviews measured pauses, explicitly ripples synchronized tracks, undoes and persists after reload", async () => {
    const file = path.join(directory, "silence-ui.wav"); await writeFile(file, quietAudio());
    let project = await studio.store.create({ ...emptyTimeline(), width: 320, height: 320 }, "silence-ui"); project = (await studio.store.addAsset(project.id, project.revision, file, { id: "voice" })).project;
    project = await studio.store.update(project.id, project.revision, { ...project.timeline, clips: [
      clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", name: "Pause test voice", start: 0, duration: 3 }),
      clipSchema.parse({ id: "caption", trackId: "titles", kind: "text", text: "До Після", start: 0, duration: 3, wordTimings: [{ text: "До", start: .1, end: .8 }, { text: "Після", start: 2.1, end: 2.8 }] }),
    ] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    try {
      await page.goto(`${studio.url}/video-editor?project=${project.id}`);
      await page.getByRole("button", { name: /^Pause test voice, / }).press("Enter"); await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click();
      await page.getByRole("button", { name: "Propose quiet cuts", exact: true }).click();
      const apply = page.getByRole("button", { name: "Apply 1 cut to all layers", exact: true }); await apply.waitFor();
      expect((await studio.store.get(project.id)).timeline).toEqual(project.timeline);
      if (process.env.TEST_SILENCE_SCREENSHOT) await page.screenshot({ path: `${process.env.TEST_SILENCE_SCREENSHOT}.proposal.png` });
      await page.getByRole("button", { name: /^Review at / }).click();
      expect(Number(await page.getByRole("slider", { name: "Seek video", exact: true }).inputValue())).toBeGreaterThan(.5);
      await apply.click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(4);
      const edited = await studio.store.get(project.id);
      await page.getByRole("button", { name: "Undo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline, { timeout: 10000 }).toEqual(project.timeline);
      await page.getByRole("button", { name: "Redo", exact: true }).click(); await expect.poll(async () => (await studio.store.get(project.id)).timeline, { timeout: 10000 }).toEqual(edited.timeline);
      await page.reload(); expect((await studio.store.get(project.id)).timeline).toEqual(edited.timeline);
      if (process.env.TEST_SILENCE_SCREENSHOT) { await page.getByRole("button", { name: /^Pause test voice, / }).first().press("Enter"); await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click(); await page.screenshot({ path: process.env.TEST_SILENCE_SCREENSHOT }); }
      const stale = await page.request.post(`${studio.url}/api/video-editor/${project.id}/silence`, { headers: { Origin: studio.url }, data: { revision: project.revision, clipId: "voice" } }); expect(stale.status()).toBe(409);
      const foreign = await page.request.post(`${studio.url}/api/video-editor/${project.id}/silence`, { headers: { Origin: "https://outside.invalid" }, data: { revision: edited.revision, clipId: "voice" } }); expect(foreign.status()).toBe(403);
    } finally { await page.close(); }
  }, 45000);
  it("plays the gallery film, filters packs and opens an editable example with original media", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    try {
      await page.goto(`${studio.url}/gallery`); await page.getByRole("button", { name: "Preview Paper Notes", exact: true }).click();
      const film = page.getByLabel("Paper Notes preview film");
      await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2);
      expect(await film.evaluate((video: HTMLVideoElement) => video.duration)).toBe(12);
      await film.evaluate((video: HTMLVideoElement) => video.play());
      await expect.poll(() => film.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(.1);
      await film.evaluate((video: HTMLVideoElement) => video.pause());
      await page.getByRole("button", { name: "Продукт", exact: true }).click(); expect(await page.getByRole("button", { name: /^Preview / }).count()).toBe(10);
      await page.getByRole("button", { name: "Усі", exact: true }).click();
      await page.getByRole("tab", { name: "JSON", exact: true }).click(); await page.getByText('"style-illustration"', { exact: false }).waitFor();
      const previous = await studio.store.list();
      await page.getByRole("button", { name: "Відкрити приклад у Studio ↗", exact: true }).click();
      await page.waitForURL(/\/video-editor\?project=/);
      const project = await studio.store.get(new URL(page.url()).searchParams.get("project")!);
      expect(previous.some(p => p.id === project.id)).toBe(false); expect(project.assets).toHaveLength(1); expect(project.timeline.style?.id).toBe("paper-notes");
      await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${studio.url}/gallery?style=paper-notes`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect((await page.request.get(`${studio.url}/creative-assets/styles/paper-notes/preview.mp4`, { headers: { Range: "bytes=0-63" } })).status()).toBe(206);
      expect((await page.request.get(`${studio.url}/creative-assets/styles/paper-notes/../../../../package.json`)).status()).toBe(404);
    } finally { await page.close(); }
  }, 30000);
  it("edits HTML scenes, matches preview pixels to the export host and completes a background MP4", async () => {
    await studio.store.create({ ...emptyTimeline(), width: 480, height: 320 }, "html-ui");
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    try {
      await page.goto(`${studio.url}/video-editor?project=html-ui`);
      await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByRole("tab", { name: "Scenes", exact: true }).click();
      await page.getByRole("button", { name: /^Type poster/ }).click();
      await page.getByRole("form", { name: "Create your scene" }).getByLabel("Heading", { exact: true }).fill("Від ідеї до кадру"); await page.getByRole("button", { name: "Add scene", exact: true }).click();
      await page.getByLabel("Heading", { exact: true }).fill("Від ідеї до кадру"); await page.getByLabel("Heading", { exact: true }).press("Tab");
      await page.getByText("Timing & audio", { exact: true }).click();
      await page.getByLabel("Duration (s)", { exact: true }).fill("1"); await page.getByLabel("Duration (s)", { exact: true }).press("Tab");
      await expect.poll(async () => (await studio.store.get("html-ui")).timeline.clips[0]?.duration, { timeout: 10000 }).toBe(1);
      await page.reload();
      const preview = page.getByRole("img", { name: "Video composition preview", exact: true }); await preview.waitFor();
      await preview.evaluate(element => { element.parentElement!.style.width = "480px"; element.parentElement!.style.height = "320px"; });
      const seek = page.getByRole("slider", { name: "Seek video", exact: true }); await seek.press("End"); await seek.press("ArrowLeft");
      await page.getByText("Preparing preview…", { exact: true }).waitFor({ state: "hidden" });
      const time = Number(await seek.inputValue()), pixels = await preview.screenshot({ animations: "disabled" });
      const project = await studio.store.get("html-ui"); expect(project.timeline.clips[0].motion).toMatchObject({ htmlPackageId: "type-poster", props: { title: "Від ідеї до кадру" } });
      const session = await openFrameSession(studio.store, await studio.store.snapshot(project.id, project.revision));
      try {
        const exported = await session.frame(time);
        const difference = await session.page.evaluate(async sources => {
          const pixels = await Promise.all(sources.map(async source => { const image = new Image(); image.src = `data:image/png;base64,${source}`; await image.decode(); const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height; const c = canvas.getContext("2d")!; c.drawImage(image, 0, 0); return { width: image.width, height: image.height, data: c.getImageData(0, 0, image.width, image.height).data }; }));
          if (pixels[0].width !== pixels[1].width || pixels[0].height !== pixels[1].height) return 255;
          let difference = 0; for (let i = 0; i < pixels[0].data.length; i++) difference += Math.abs(pixels[0].data[i] - pixels[1].data[i]); return difference / pixels[0].data.length;
        }, [pixels.toString("base64"), exported.toString("base64")]);
        expect(difference).toBeLessThan(.1);
      } finally { await session.close(); }
      await page.getByRole("button", { name: "Export video", exact: true }).click(); await page.getByRole("button", { name: "Export MP4", exact: true }).click();
      await page.getByRole("button", { name: "Download video", exact: true }).waitFor({ timeout: 45000 });
    } finally { await page.close(); }
  }, 90000);
  it("captures a public product URL through the shared UI and persists the source with an editable clip", async () => {
    await studio.store.create({ ...emptyTimeline(), width: 640, height: 360 }, "capture-ui");
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    try {
      await page.goto(`${studio.url}/video-editor?project=capture-ui`);
      await page.getByText("Capture a product page", { exact: true }).click();
      await page.getByLabel("Public page URL").fill("https://product.example.test/");
      await page.getByRole("button", { name: "Capture and add screen", exact: true }).click();
      await expect.poll(async () => (await studio.store.get("capture-ui")).timeline.clips.length, { timeout: 15000 }).toBe(1);
      const saved = await studio.store.get("capture-ui");
      expect(saved.timeline.clips[0]).toMatchObject({ kind: "capture", capture: { url: "https://product.example.test/", viewport: { width: 1280, height: 800 } } });
      expect(saved.assets[0].provenance).toMatchObject({ source: "https://product.example.test/", license: "unknown" });
      await page.getByRole("button", { name: "Download source report" }).waitFor();
      await page.reload(); await page.getByRole("button", { name: /Місто Нотатки — screen,/ }).waitFor();
      expect((await studio.store.get("capture-ui")).timeline).toEqual(saved.timeline);
    } finally { await page.close(); }
  }, 40000);
  it("rejects cross-origin mutations, missing sessions and foreign Host headers", async () => {
    expect((await fetch(`${studio.url}/api/video-editor`)).status).toBe(403);
    const home = await fetch(studio.url), cookie = home.headers.get("set-cookie")!.split(";")[0];
    expect((await fetch(`${studio.url}/api/video-editor`, { method: "POST", headers: { Cookie: cookie, Origin: "https://unrelated.example", "Content-Type": "application/json" }, body: JSON.stringify({ timeline: emptyTimeline() }) })).status).toBe(403);
    const foreignHostStatus = await new Promise<number | undefined>((resolve, reject) => { const request = get(studio.url, { headers: { Host: "unrelated.example" } }, response => { response.resume(); resolve(response.statusCode); }); request.on("error", reject); });
    expect(foreignHostStatus).toBe(403);
    expect((await fetch(`${studio.url}/api/video-editor/ui`, { headers: { Cookie: cookie } })).status).toBe(200);
  });
  it("edits styles, motion content, effects, keys and transitions in the shared browser UI", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(`${studio.url}/video-editor?project=ui`);
      await page.getByRole("button", { name: "Design", exact: true }).click();
      await page.getByRole("button", { name: "Review Paper Notes", exact: true }).click();
      const before = await studio.store.get("ui");
      await page.getByRole("dialog", { name: "Style preview and application plan" }).waitFor();
      await page.keyboard.press("Escape"); expect(await page.getByRole("dialog").count()).toBe(0);
      expect((await studio.store.get("ui")).revision).toBe(before.revision);
      await page.getByRole("button", { name: "Review Paper Notes", exact: true }).click();
      await page.getByRole("button", { name: "Apply Paper Notes", exact: true }).click();
      await expect.poll(async () => (await studio.store.get("ui")).timeline.style?.id, { timeout: 10000 }).toBe("paper-notes");
      await page.getByRole("button", { name: /^Intro, / }).press("Enter");
      await page.getByLabel("Heading", { exact: true }).fill("Змінено у Studio"); await page.getByLabel("Heading", { exact: true }).press("Tab");
      await expect.poll(async () => (await studio.store.get("ui")).timeline.clips[0].motion?.props.title, { timeout: 10000 }).toBe("Змінено у Studio");
      await page.getByRole("tab", { name: "Effects", exact: true }).click(); await page.getByLabel("Grayscale", { exact: true }).check();
      await page.getByLabel("grayscale amount").press("ArrowRight");
      await expect.poll(async () => (await studio.store.get("ui")).timeline.clips[0].effects?.find(e => e.id === "grayscale")?.amount, { timeout: 10000 }).toBe(0.05);
      await page.getByRole("tab", { name: "Animate", exact: true }).click(); await page.getByRole("button", { name: /^Add keyframe/ }).click();
      await expect.poll(async () => (await studio.store.get("ui")).timeline.clips[0].animations?.[0].keyframes.length, { timeout: 10000 }).toBe(1);
      await page.getByRole("tab", { name: "Transitions", exact: true }).click(); await page.getByLabel("Transition to next clip").selectOption("wipe-left");
      await expect.poll(async () => (await studio.store.get("ui")).timeline.transitions?.[0].kind, { timeout: 10000 }).toBe("wipe-left");
      await page.getByText("All changes saved", { exact: true }).waitFor();
      await page.route("**/api/video-editor/ui", async route => {
        if (route.request().method() !== "PUT") return route.continue();
        await route.fetch(); await route.abort("connectionfailed");
      });
      await page.getByRole("tab", { name: "Scenes", exact: true }).click(); await page.getByRole("button", { name: /^Step list/ }).click();
      await page.getByRole("form", { name: "Create your scene" }).getByLabel("Heading", { exact: true }).fill("Власні кроки"); await page.getByRole("button", { name: "Add scene", exact: true }).click();
      await expect.poll(async () => (await studio.store.get("ui")).timeline.clips.length, { timeout: 10000 }).toBe(3);
      expect((await studio.store.get("ui")).timeline.clips[2].motion?.props.items).toEqual([]);
      // The server saved the edit, but its acknowledgement was lost on the network.
      await page.getByText("Saved locally · sync needed", { exact: true }).waitFor();
      await page.unroute("**/api/video-editor/ui");
      await page.reload();
      await page.getByRole("button", { name: /^Step list, / }).waitFor().catch(async error => { throw new Error(`${String(error)}\nURL: ${page.url()}\nPage: ${await page.locator("body").innerText()}\nSaved: ${JSON.stringify((await studio.store.get("ui")).timeline)}`); });
      await page.getByText("All changes saved", { exact: true }).waitFor();
      expect((await studio.store.get("ui")).timeline.clips[0].motion?.props.title).toBe("Змінено у Studio");
      await page.getByRole("button", { name: "Export video", exact: true }).click();
      await page.getByRole("button", { name: "Export MP4", exact: true }).click();
      try { await page.getByRole("button", { name: "Download video", exact: true }).waitFor({ timeout: 25000 }); }
      catch (error) {
        const jobs = await readdir(path.join(directory, "jobs")).catch(() => []);
        const logs = await Promise.all(jobs.filter(f => f.endsWith(".json")).map(f => readFile(path.join(directory, "jobs", f), "utf8")));
        throw new Error(`${String(error)}\nDialog: ${await page.locator('[role="dialog"]').innerText()}\nJobs: ${logs.join("\n")}`);
      }
      const preview = page.locator("video").last(); expect(await preview.getAttribute("src")).toMatch(/^blob:/);
      await page.getByRole("button", { name: "Close export", exact: true }).click();
      await page.getByRole("button", { name: "Projects", exact: true }).click();
      const downloaded = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download project with media", exact: true }).click();
      const stream = await (await downloaded).createReadStream(), chunks: Buffer[] = [];
      for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Open project ZIP", exact: true }).click();
      await (await chooser).setFiles({ name: "round-trip.v4v.zip", mimeType: "application/zip", buffer: Buffer.concat(chunks) });
      await expect.poll(() => new URL(page.url()).searchParams.get("project"), { timeout: 10000 }).not.toBe("ui");
      const importedId = new URL(page.url()).searchParams.get("project")!;
      expect((await studio.store.get(importedId)).timeline).toEqual((await studio.store.get("ui")).timeline);
      expect(errors).toEqual([]);
    } finally { await page.close(); }
  }, 90000);
});
