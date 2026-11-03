import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CREATIVE_STYLES, creativeLibrary } from "../packages/core/library.js";
import { getCreativeItem } from "../packages/core/creative-item.js";
import { planStyleApplication, styleExampleTimeline } from "../packages/core/style-pack.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { clipSchema, timelineDuration } from "../packages/core/schema.js";
import { checkTimeline } from "../packages/core/check.js";
import { contrastRatio, readableColor } from "../packages/core/color.js";
import { bundledStyleDirectory, createStyleExample, installStylePack, validateStylePack } from "../packages/local/style-packs.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { hashBytes } from "../packages/local/files.js";

let directory: string;
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "v4v-style-library-")); });
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

describe("original complete style packs", () => {
  it("validates every pack's real media, 12-second film, hashes and all aspect/fps combinations", async () => {
    for (const style of CREATIVE_STYLES) {
      const pack = await validateStylePack(bundledStyleDirectory(style.id), { probe: true });
      expect(pack.style.descriptionUk).toBeTruthy(); expect(pack.manifest.status).toBe("verified");
      for (const aspect of ["9:16", "16:9", "1:1", "4:5"] as const) for (const fps of [24, 25, 30, 60] as const) {
        const timeline = { ...styleExampleTimeline(style.id, aspect), fps };
        expect(checkTimeline(timeline, pack.manifest.assets.map(a => a.id)).issues, `${style.id}/${aspect}/${fps}`).toEqual([]);
        expect(timelineDuration(timeline)).toBe(12);
      }
      expect(contrastRatio(style.tokens.background, readableColor(style.tokens.background, style.tokens.accent, style.tokens.foreground))).toBeGreaterThanOrEqual(4.5);
    }
    for (const item of creativeLibrary()) expect(getCreativeItem(item.kind, item.id).id).toBe(item.id);
  }, 60000);
  it("previews the exact application while preserving locks, manual overrides, media and timing", () => {
    const timeline = styleExampleTimeline("paper-notes"); timeline.clips[0].styleLocked = true;
    timeline.brand = { name: "Preserve my brand" };
    timeline.clips[1].motion!.styleOverrides = { accent: "#aa3322" };
    timeline.clips.push(clipSchema.parse({ id: "photo", kind: "image", trackId: "overlay", start: 1, duration: 1, assetId: "photo" }));
    const before = structuredClone(timeline), plan = planStyleApplication(timeline, "signal-type");
    expect(plan.timeline.clips[1].motion!.styleOverrides).not.toHaveProperty("name");
    const overridden = planStyleApplication(timeline, "signal-type", { overrides: { background: "#eeeeee" } });
    expect(overridden.timeline.style?.overrides).not.toHaveProperty("name");
    expect(overridden.timeline.brand?.name).toBe("Preserve my brand");
    expect(timeline).toEqual(before); expect(plan.preservedClipIds).toContain("scene-1"); expect(plan.unsupportedClipIds).toEqual(["photo"]);
    expect(plan.changedClipIds).not.toContain("scene-1");
    const scoped = planStyleApplication(timeline, "signal-type", { clipIds: ["scene-2"] });
    expect(scoped.transitions).toEqual(["join-1"]); expect(scoped.timeline.transitions?.[0].kind).toBe("wipe-up");
    expect(scoped.timeline.transitions?.slice(1)).toEqual(timeline.transitions?.slice(1));
    expect(plan.timeline.clips[1].motion!.styleOverrides?.accent).toBe("#aa3322");
    expect(plan.timeline.clips.map(c => [c.start, c.duration, c.assetId, c.trimStart, c.speed, c.text])).toEqual(before.clips.map(c => [c.start, c.duration, c.assetId, c.trimStart, c.speed, c.text]));
    expect(applyEditorOperations(timeline, [{ type: "apply_style", styleId: "signal-type" }])).toEqual(plan.timeline);
    expect(applyEditorOperations(plan.timeline, [{ type: "apply_style", styleId: "signal-type" }])).toEqual(plan.timeline);
  });
  it("rejects modified bytes, executable additions, missing media and escaping symlinks", async () => {
    const copy = path.join(directory, "pack"); await cp(bundledStyleDirectory("paper-notes"), copy, { recursive: true });
    const original = await readFile(path.join(copy, "style.json"));
    await writeFile(path.join(copy, "style.json"), "{}"); await expect(validateStylePack(copy)).rejects.toThrow(/integrity/);
    await writeFile(path.join(copy, "style.json"), original); await writeFile(path.join(copy, "plugin.js"), "throw new Error('never executed')"); await expect(validateStylePack(copy)).rejects.toThrow(/Unlisted/);
    await rm(path.join(copy, "plugin.js")); await rm(path.join(copy, "assets/illustration.png")); await expect(validateStylePack(copy)).rejects.toThrow();
    if (process.platform !== "win32") { await symlink(path.join(bundledStyleDirectory("paper-notes"), "assets/illustration.png"), path.join(copy, "assets/illustration.png")); await expect(validateStylePack(copy)).rejects.toThrow(/Symlink|symlink/); }
  });
  it("installs complete packs without overwriting edits and imports real editable sources", async () => {
    const result = await installStylePack(directory, "paper-notes"); expect(result.files).toBeGreaterThan(15);
    await writeFile(path.join(result.directory, "prompt.md"), "My edited prompt");
    await expect(installStylePack(directory, "paper-notes")).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await readFile(path.join(result.directory, "prompt.md"), "utf8")).toBe("My edited prompt");
    const store = new ProjectStore(directory), project = await createStyleExample(store, "paper-notes");
    expect(checkTimeline(project.timeline, project.assets.map(a => a.id)).issues).toEqual([]);
    expect(project.assets[0].sha256).toBe(hashBytes(await readFile(path.join(bundledStyleDirectory("paper-notes"), "assets/illustration.png"))));
  });
  it("renders source examples in four aspects with bundled fonts, media and deterministic seek", async () => {
    const store = new ProjectStore(path.join(directory, "aspect-render"));
    for (const [index, aspect] of (["9:16", "16:9", "1:1", "4:5"] as const).entries()) {
      let project = await createStyleExample(store, index % 2 ? "blueprint-lines" : "paper-notes");
      const timeline = styleExampleTimeline(index % 2 ? "blueprint-lines" : "paper-notes", aspect), scale = 320 / timeline.width;
      project = await store.update(project.id, project.revision, { ...timeline, width: 320, height: Math.round(timeline.height * scale / 2) * 2 });
      const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
      try {
        const title = await session.frame(1.8), media = await session.frame(6), end = await session.frame(10.8);
        expect(hashBytes(title)).not.toBe(hashBytes(media)); expect(hashBytes(media)).not.toBe(hashBytes(end));
        expect(hashBytes(await session.frame(1.8))).toBe(hashBytes(title));
        expect(await session.page.evaluate(() => document.fonts.status)).toBe("loaded");
      } finally { await session.close(); }
    }
  }, 30000);
  it("renders every registered style and compares it with its actual reviewed poster", async () => {
    const store = new ProjectStore(path.join(directory, "poster-regression"));
    const differences: Array<{ id: string; raw: number; missingTitle: number }> = [];
    for (const style of CREATIVE_STYLES) {
      const project = await createStyleExample(store, style.id), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
      try {
        const actualPng = await session.frame(1.2);
        const png = (await readFile(path.join(bundledStyleDirectory(style.id), "poster.png"))).toString("base64");
        const withoutTitle = structuredClone(project.timeline); withoutTitle.clips[0].motion!.props.title = " ";
        const difference = await session.page.evaluate(async ({ png, withoutTitle }) => {
          const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
          const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0); const expected = context.getImageData(0, 0, canvas.width, canvas.height).data;
          const actual = (document.getElementById("canvas") as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
          const meanDifference = (pixels: Uint8ClampedArray) => {
            let sum = 0; for (let i = 0; i < expected.length; i++) if (i % 4 !== 3) sum += Math.abs(expected[i] - pixels[i]);
            return sum / (expected.length / 4 * 3);
          };
          const raw = meanDifference(actual);
          // A real content regression must still fail despite native font antialiasing.
          await window.__v4vKit.prepare(withoutTitle, []); await window.__v4vKit.frame(1.2);
          const broken = (document.getElementById("canvas") as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
          return { raw, missingTitle: meanDifference(broken) };
        }, { png, withoutTitle });
        differences.push({ id: style.id, ...difference });
        if (process.env.TEST_STYLE_POSTER_DIAGNOSTIC && difference.raw >= 2.5) {
          const prefix = path.resolve(process.env.TEST_STYLE_POSTER_DIAGNOSTIC); await mkdir(path.dirname(prefix), { recursive: true });
          await writeFile(`${prefix}-${style.id}.png`, actualPng);
        }
        // macOS CoreText vs Linux FreeType differs by up to 1.98 / 255 in reviewed
        // glyph edges. Also require a clear separation from the missing-headline
        // control; a blank or partially broken renderer cannot pass on global mean alone.
        expect.soft(difference.raw, `${style.id}: mean 8-bit channel difference`).toBeLessThan(2.5);
        expect.soft(difference.missingTitle, `${style.id}: headline must contribute visible pixels`).toBeGreaterThan(1);
        expect.soft(difference.raw, `${style.id}: complete scene must be closer than missing headline`).toBeLessThan(difference.missingTitle * .75);
      } finally { await session.close(); }
    }
    if (process.env.TEST_STYLE_POSTER_DIAGNOSTIC) { const prefix = path.resolve(process.env.TEST_STYLE_POSTER_DIAGNOSTIC); await mkdir(path.dirname(prefix), { recursive: true }); await writeFile(`${prefix}-metrics.json`, JSON.stringify(differences, null, 2)); }
  }, 120000);
});
