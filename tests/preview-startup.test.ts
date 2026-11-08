import { it, expect } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startStudio } from "../packages/local/studio-server.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { quietAudio } from "./fixtures/quiet-audio.js";

it("waits for real visual pixels before audio starts and supports pause, seek and replay", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-preview-startup-")), studio = await startStudio(root, { port: 0 });
  const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
  try {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAMUlEQVRIie3QMQ0AAAjAMPybBgm7+FoDSzb7bASKRcmiZFGyKFmULEoWJYuSRel90QGLVfSmL9cHVAAAAABJRU5ErkJggg==", "base64");
    await writeFile(path.join(root, "visual.png"), png); await writeFile(path.join(root, "voice.wav"), quietAudio());
    let project = await studio.store.create({ ...emptyTimeline(), width: 320, height: 320 });
    for (const [id, file] of [["visual", "visual.png"], ["voice", "voice.wav"]]) project = (await studio.store.addAsset(project.id, project.revision, path.join(root, file), { id })).project;
    const visual = project.assets.find(asset => asset.id === "visual")!;
    project = await studio.store.update(project.id, project.revision, { ...project.timeline, clips: [
      clipSchema.parse({ id: "image", trackId: "visual", kind: "image", assetId: "visual", start: 0, duration: 3 }),
      clipSchema.parse({ id: "audio", trackId: "voice", kind: "audio", assetId: "voice", start: 0, duration: 3 }),
    ] });
    const page = await browser.newPage(); const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      const original = AudioBufferSourceNode.prototype.start;
      const samples: number[][] = []; (window as unknown as { audioStartPixels: number[][] }).audioStartPixels = samples;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const canvas = document.querySelector('canvas[aria-label="Video preview"]') as HTMLCanvasElement;
        samples.push(canvas ? Array.from(canvas.getContext("2d")!.getImageData(160, 160, 1, 1).data) : []);
        return original.apply(this, args);
      };
    });
    let release!: () => void; const blocked = new Promise<void>(resolve => { release = resolve; });
    await page.route(`**/api/assets/${visual.sha256}`, async route => { await blocked; await route.continue(); });
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (window as unknown as { audioStartPixels: number[][] }).audioStartPixels)).toEqual([]);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    release();
    await expect.poll(() => page.evaluate(() => (window as unknown as { audioStartPixels: number[][] }).audioStartPixels.length), { timeout: 10000 }).toBeGreaterThan(0).catch(async error => { throw new Error(`${error}\n${await page.locator("body").innerText()}\n${JSON.stringify(errors)}`); });
    const pixels = await page.evaluate(() => (window as unknown as { audioStartPixels: number[][] }).audioStartPixels[0]);
    expect(pixels[0]).toBeGreaterThan(200); expect(pixels[3]).toBe(255);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    const seek = page.getByRole("slider", { name: "Seek video", exact: true }); await seek.press("Home");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { audioStartPixels: number[][] }).audioStartPixels.length)).toBeGreaterThan(1);
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); await rm(root, { recursive: true, force: true }); }
}, 45000);
