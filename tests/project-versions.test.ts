import { expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSchema, emptyTimeline, type Timeline } from "../packages/core/schema.js";
import { applyProductionDefaults } from "../packages/core/production-defaults.js";
import { planLanguageVersion, reframeTimeline, summarizeTimelineEdit } from "../packages/core/project-versions.js";
import { planLibraryScene } from "../packages/core/library-scene-plan.js";
import { mixAudio } from "../packages/local/audio.js";
import { FactoryStore } from "../packages/local/factory.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { fillHookFormula, getProductHook } from "../packages/core/product-hooks.js";

const title = clipSchema.parse({ id: "title", trackId: "titles", kind: "text", text: "Example", start: 0, duration: 2, x: -.1, y: .91, width: .95, height: .2 });
const voice = clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "english", start: 0, duration: 2 });
const source: Timeline = { ...emptyTimeline(), version: 2, width: 1080, height: 1920, clips: [title, voice] };

it("reframes layout and reports changed IDs while preserving narration timing and the original", () => {
  const { timeline, cannotFit } = reframeTimeline(source, { width: 1920, height: 1080 });
  expect(timeline.safeAreaProfile?.id).toBe("editorial-landscape");
  expect(timeline.clips[1]).toEqual(voice);
  expect(timeline.clips[0]).toMatchObject({ start: 0, duration: 2 });
  expect(timeline.clips[0].x).toBeGreaterThanOrEqual(.04);
  expect(timeline.clips[0].y + timeline.clips[0].height).toBeCloseTo(.92);
  expect(cannotFit).toEqual([]);
  expect(source.clips[0].x).toBe(-.1);
  expect(summarizeTimelineEdit(source, timeline, 2)).toMatchObject({ revision: 2, changedClipIds: ["title"], createdClipIds: [] });
});

it("retimes narration and text, then uses the remembered caption treatment with actual word times", () => {
  const branded = applyProductionDefaults(source, { voice: { voice: "Kore", delivery: "Warm" }, captions: { preset: "word-pop", fontSize: 72, color: "#ffff00" } });
  const { timeline, missingText } = planLanguageVersion(branded, { language: "es-MX", translations: { "title/text": "Ejemplo" },
    narration: { clipId: "voice", assetId: "spanish", cues: [{ start: .1, end: .9, text: "Una prueba", words: [{ start: .1, end: .4, text: "Una" }, { start: .4, end: .9, text: "prueba" }] }] } }, 3);
  expect(missingText).toEqual([]);
  expect(timeline.language).toBe("es-MX");
  expect(timeline.clips[0]).toMatchObject({ text: "Ejemplo", duration: 3 });
  expect(timeline.clips[1]).toMatchObject({ assetId: "spanish", duration: 3, speed: 1 });
  expect(timeline.clips[2]).toMatchObject({ kind: "text", text: "Una prueba", fontSize: 72, color: "#ffff00" });
  expect(timeline.clips[2].wordTimings).toHaveLength(2);
});

it("explicitly rejects a landscape-only vertical composition and diagnoses an audio overrun", async () => {
  expect(() => planLibraryScene(source, { id: "launch", start: 0, duration: 2, props: { recipeId: "launch-sequence", title: "Launch" } }, [])).toThrow(/requires a 16:9 canvas/);
  await expect(mixAudio(source, new Map([["english", { file: "owned-fixture.wav", duration: 1.9, hasAudio: true }]]), tmpdir())).rejects.toThrow(/\(voice\) exceeds its source by 0.100 s/);
});

it("allows localized hook formulas only when the original verified bindings survive", () => {
  const hook = getProductHook("pain-still");
  expect(fillHookFormula(hook, "en", { problem: "cambiando de pestaña" }, [], "¿Sigues {{problem}}?")).toBe("¿Sigues cambiando de pestaña?");
  expect(() => fillHookFormula(hook, "en", { problem: "x" }, [], "Inventa {{proof}}")).toThrow(/original placeholders/);
});

it("accepts a corrected brief before assembly while retaining its original record", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "factory-early-repair-"));
  try {
    const factory = new FactoryStore(new ProjectStore(root));
    let run = await factory.create("Original narration film", "duration-repair");
    const brief = { purpose: "Review source", audience: "Creators", message: "Original guide", cta: "Try it", language: "en", aspect: "9:16", duration: 31, fps: 24, styles: ["paper-notes"], audio: "speech", maxCredits: 0 };
    run = await factory.submit(run.id, run.revision, "initial", { stage: "brief", artifact: brief });
    run = await factory.repair(run.id, run.revision, "Approved narration measures 34 seconds.", "brief");
    run = await factory.submit(run.id, run.revision, "corrected", { stage: "brief", artifact: { ...brief, duration: 34 } });
    expect(run.records).toHaveLength(2);
    expect((await factory.get(run.id)).artifacts.brief).toMatchObject({ duration: 34 });
  } finally { await rm(root, { recursive: true, force: true }); }
});
