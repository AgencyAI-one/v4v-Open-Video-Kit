import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { TECHNIQUES, TECHNIQUE_CATEGORIES, techniquePrompt } from "../packages/core/techniques.js";
import { techniqueExampleTimeline } from "../packages/core/technique-example.js";
import { creativeLibrary, searchCreativeLibrary } from "../packages/core/library.js";
import { getCreativeItem } from "../packages/core/creative-item.js";
import { clipSchema, splitClip, timelineSchema } from "../packages/core/schema.js";
import { factoryStoryboardSchema } from "../packages/core/factory-schema.js";
import { checkTimeline } from "../packages/core/check.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { validateTechniquePack } from "../packages/local/technique-packs.js";
import { hashBytes } from "../packages/local/files.js";
import { startStudio } from "../packages/local/studio-server.js";

let directory: string;
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-techniques-")); });
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

describe("150 original technique studies", () => {
  it("discovers real definitions/prompts and rejects unknown shot, motion and storyboard references", () => {
    expect(TECHNIQUES).toHaveLength(150); expect(new Set(TECHNIQUES.map(item => item.id)).size).toBe(150); expect(TECHNIQUE_CATEGORIES).toHaveLength(10);
    expect(creativeLibrary().filter(item => item.kind === "technique")).toHaveLength(150);
    expect(searchCreativeLibrary("переведення різкості", "technique").map(item => item.id)).toContain("rack-focus");
    for (const item of TECHNIQUES) {
      const detail = getCreativeItem("technique", item.id); expect(detail.example).toEqual(techniqueExampleTimeline(item.id));
      expect(checkTimeline(detail.example, []).issues).toEqual([]);
      expect(techniquePrompt(item.id, { family: "kling", subject: "an authorized red vase" }).prompt).toContain(item.direction);
      expect(item.avoidUk.length).toBeGreaterThan(15);
    }
    const timeline = techniqueExampleTimeline("dolly-in"); timeline.clips[0].motion!.props.techniqueId = "invented-id";
    expect(timelineSchema.safeParse(timeline).success).toBe(false);
    expect(clipSchema.safeParse({ id: "shot", kind: "shot", trackId: "visual", duration: 2, shot: { prompt: "A vase", techniqueId: "invented-id" } }).success).toBe(false);
    expect(factoryStoryboardSchema.safeParse({ styleId: "signal-type", scenes: [{ id: "one", start: 0, duration: 2, visual: "A vase", sourceIds: [], techniqueIds: ["invented-id"], sound: "Silent" }] }).success).toBe(false);
    expect(() => techniquePrompt("dolly-in", { subject: "" })).toThrow();
  });
  it("validates every authored pack against real MP4 probes and rejects altered bytes or executable additions", async () => {
    for (const item of TECHNIQUES) {
      const pack = await validateTechniquePack(path.resolve("library/techniques", item.id), { probe: true });
      expect(pack.manifest.status, item.id).toBe("verified"); expect(pack.review.kind).toBe("original-schematic-study");
    }
    const source = path.resolve("library/techniques/dolly-in"), copy = path.join(directory, "modified");
    await cp(source, copy, { recursive: true });
    const poster = await readFile(path.join(copy, "poster.png")); await writeFile(path.join(copy, "poster.png"), "invalid");
    await expect(validateTechniquePack(copy)).rejects.toThrow(/integrity/);
    await writeFile(path.join(copy, "poster.png"), poster); await writeFile(path.join(copy, "plugin.js"), "throw Error('never execute')");
    await expect(validateTechniquePack(copy)).rejects.toThrow(/Unexpected/); await rm(path.join(copy, "plugin.js"));
    if (process.platform !== "win32") { await rm(path.join(copy, "poster.png")); await symlink(path.join(source, "poster.png"), path.join(copy, "poster.png")); await expect(validateTechniquePack(copy)).rejects.toThrow(/symlink|Symlink/); }
  }, 90000);
  it("renders every technique against its reviewed poster and retains exact seek/split phase", async () => {
    const store = await new ProjectStore(path.join(directory, "frames")).init(), project = await store.create(techniqueExampleTimeline("dolly-in")), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      for (const item of TECHNIQUES) {
        const timeline = techniqueExampleTimeline(item.id);
        await session.page.evaluate(async timeline => { await window.__v4vKit.prepare(timeline, []); }, timeline);
        const actual = await session.frame(2), expected = (await readFile(path.resolve("library/techniques", item.id, "poster.png"))).toString("base64");
        const difference = await session.page.evaluate(async expected => {
          const image = new Image(); image.src = `data:image/png;base64,${expected}`; await image.decode();
          const canvas = document.getElementById("canvas") as HTMLCanvasElement, c = canvas.getContext("2d")!, actual = c.getImageData(0, 0, canvas.width, canvas.height).data;
          const other = document.createElement("canvas"); other.width = canvas.width; other.height = canvas.height; const oc = other.getContext("2d")!; oc.drawImage(image, 0, 0); const reference = oc.getImageData(0, 0, other.width, other.height).data;
          let sum = 0; for (let i = 0; i < actual.length; i++) if (i % 4 !== 3) sum += Math.abs(actual[i] - reference[i]);
          return sum / (canvas.width * canvas.height * 3);
        }, expected);
        if (difference >= 2.5 && process.env.TEST_TECHNIQUE_DIAGNOSTIC) {
          const prefix = `${process.env.TEST_TECHNIQUE_DIAGNOSTIC}-${item.id}`;
          await mkdir(path.dirname(prefix), { recursive: true });
          await writeFile(`${prefix}.png`, actual);
          await writeFile(`${prefix}.json`, JSON.stringify({ id: item.id, difference, platform: process.platform }));
        }
        expect.soft(difference, item.id).toBeLessThan(2.5);
        await session.frame(.5); expect(hashBytes(await session.frame(2)), `${item.id}: repeated seek`).toBe(hashBytes(actual));
        await session.page.evaluate(async timeline => { await window.__v4vKit.prepare(timeline, []); }, splitClip(timeline, "technique-study", 1.25, "second"));
        expect(hashBytes(await session.frame(2)), `${item.id}: split phase`).toBe(hashBytes(actual));
      }
    } finally { await session.close(); }
  }, 180000);
  it("measures camera behavior on actual pixels and distinguishes teaching scenes from the old title placeholder", async () => {
    const store = await new ProjectStore(path.join(directory, "geometry")).init(), project = await store.create(techniqueExampleTimeline("dolly-zoom")), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      const bounds = async (id: string, time: number) => {
        await session.page.evaluate(async timeline => { await window.__v4vKit.prepare(timeline, []); }, techniqueExampleTimeline(id)); await session.frame(time);
        return session.page.evaluate(() => {
          const canvas = document.getElementById("canvas") as HTMLCanvasElement, data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
          let min = canvas.width, max = -1, count = 0;
          for (let y = Math.floor(canvas.height * .2); y < canvas.height * .89; y++) for (let x = 0; x < canvas.width; x++) { const i = (y * canvas.width + x) * 4; if (data[i] < 35 && data[i + 1] > 55 && data[i + 2] > 55 && Math.abs(data[i + 1] - data[i + 2]) < 30) { min = Math.min(min, x); max = Math.max(max, x); count++; } }
          return { width: max - min + 1, center: (min + max) / 2, count };
        });
      };
      const early = await bounds("dolly-zoom", .5), late = await bounds("dolly-zoom", 3.5);
      expect(early.count).toBeGreaterThan(1000); expect(Math.abs(late.width - early.width)).toBeLessThanOrEqual(2);
      expect((await bounds("dolly-in", 3.5)).width).toBeGreaterThan((await bounds("dolly-in", .5)).width * 1.25);
      expect((await bounds("pan-left", 3.5)).center).toBeGreaterThan((await bounds("pan-left", .5)).center + 100);
      const timeline = techniqueExampleTimeline("dolly-in"); timeline.clips[0].motion!.blockId = "title"; timeline.clips[0].motion!.props = { title: "Наїзд" };
      await session.page.evaluate(async timeline => { await window.__v4vKit.prepare(timeline, []); }, timeline);
      const old = hashBytes(await session.frame(2)); await bounds("dolly-in", 2); expect(hashBytes(await session.frame(2))).not.toBe(old);
      for (const [width, height] of [[270, 480], [480, 270], [320, 320], [320, 400]]) {
        const resized = { ...techniqueExampleTimeline("rack-focus"), width, height, fps: 60 as const };
        await session.page.evaluate(async timeline => { await window.__v4vKit.prepare(timeline, []); }, resized);
        const frame = await session.frame(3); await session.frame(.5); expect(hashBytes(await session.frame(3))).toBe(hashBytes(frame));
      }
    } finally { await session.close(); }
  }, 60000);
  it("plays the actual gallery film, builds a prompt and adds an editable study through Studio", async () => {
    const studio = await startStudio(path.join(directory, "studio"), { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message)); await page.goto(`${studio.url}/gallery?technique=dolly-zoom`);
      expect(await (await page.request.get(`${studio.url}/creative-assets/techniques/models.json`)).json()).toMatchObject({ checkedAt: "2026-11-04", guidance: { veo: { source: expect.stringContaining("deepmind.google") } } });
      await expect.poll(() => page.locator("video").evaluate((video: HTMLVideoElement) => video.readyState)).toBeGreaterThanOrEqual(2);
      expect(await page.locator("video").evaluate((video: HTMLVideoElement) => video.duration)).toBe(4);
      await page.getByRole("tab", { name: "Промпт", exact: true }).click(); await page.getByLabel("Prompt subject").fill("a handmade red vase"); await page.getByLabel("Prompt model family").selectOption("veo");
      expect(await page.locator("pre").innerText()).toContain("a handmade red vase");
      await page.getByLabel("Find a technique").fill("туман"); await page.getByRole("button", { name: "Preview technique Fog", exact: true }).click();
      await page.getByRole("tab", { name: "Застосування", exact: true }).click();
      if (process.env.TEST_TECHNIQUE_SCREENSHOT) await page.screenshot({ path: process.env.TEST_TECHNIQUE_SCREENSHOT });
      await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.getByRole("button", { name: "Відкрити етюд у Studio ↗", exact: true }).click(); await page.waitForURL(/video-editor\?project=/);
      const id = new URL(page.url()).searchParams.get("project")!; expect((await studio.store.get(id)).timeline.clips[0].motion?.props.techniqueId).toBe("fog");
      await page.setViewportSize({ width: 1440, height: 1000 }); await page.getByRole("button", { name: "Design", exact: true }).click();
      await page.getByRole("button", { name: "Learn: 150 techniques", exact: true }).click(); await page.getByLabel("Find a technique").fill("rack-focus");
      await page.getByRole("button", { name: "Preview technique Rack focus", exact: true }).click(); await page.getByRole("button", { name: "Додати навчальну сцену", exact: true }).click();
      await expect.poll(async () => (await studio.store.get(id)).timeline.clips.length, { timeout: 10000 }).toBe(2);
      expect((await studio.store.get(id)).timeline.clips[1].motion?.props.techniqueId).toBe("rack-focus"); expect(errors).toEqual([]);
    } finally { await browser.close(); await studio.close(); }
  }, 60000);
});
