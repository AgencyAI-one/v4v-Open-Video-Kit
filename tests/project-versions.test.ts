import { expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSchema, emptyTimeline, type Timeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { errorResult } from "../packages/local/errors.js";
import { applyProductionDefaults } from "../packages/core/production-defaults.js";
import { planLanguageVersion, reframeTimeline, summarizeTimelineEdit } from "../packages/core/project-versions.js";
import { planLibraryScene } from "../packages/core/library-scene-plan.js";
import { mixAudio } from "../packages/local/audio.js";
import { FactoryStore } from "../packages/local/factory.js";
import { openFrameSession } from "../packages/local/render-host.js";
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

it("preserves cover, fills contained backgrounds and only reports specific reframe problems", () => {
  const clip = (id: string, properties: Record<string, unknown>) =>
    clipSchema.parse({ id, name: id, trackId: "visual", kind: "image", start: 0, duration: 2, assetId: "photo", ...properties });
  const portrait = { ...source, clips: [
    clip("cover", { fit: "cover" }),
    clip("contain", { start: 2 }),
    clip("inset", { start: 4, x: .2, y: .2, width: .6, height: .6 }),
    clip("responsive", { start: 6, kind: "motion", assetId: undefined, motion: { blockId: "title", props: { title: "Responsive" } } }),
    clip("off-canvas", { start: 8, x: 1.1, rotation: 3 }),
    clip("tilted-photo", { start: 10, rotation: 15 }),
    { ...title, start: 12, height: .04, text: "Line one\nLine two", fontSize: 56 },
  ] };
  for (const width of [1920, 1080]) {
    const { timeline, cannotFit } = reframeTimeline(portrait, { width, height: 1080 });
    expect(timeline.clips.slice(0, 3).map(item => item.fit)).toEqual(["cover", "contain-blur", "contain"]);
    expect(timeline.clips[3]).toEqual(portrait.clips[3]);
    expect(cannotFit.map(item => item.clipId)).toEqual(["off-canvas", "tilted-photo", "title"]);
    expect(cannotFit.map(item => item.reason)).toEqual([
      expect.stringContaining("completely outside"),
      expect.stringContaining("uncovered"),
      expect.stringContaining("exceed"),
    ]);
  }
  expect(reframeTimeline(portrait, { width: 540, height: 960 }).timeline.clips[1].fit).toBe("contain");
});

it("renders full-bleed cover and blurred contain at both destination aspect ratios", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-reframe-photos-"));
  try {
    const photo = path.join(root, "slab.svg");
    await writeFile(photo, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><path fill="#f24" d="M0 0h200v200H0z"/><path fill="#2df" d="M200 0h200v200H200z"/></svg>');
    const store = new ProjectStore(root);
    let project = await store.create({ ...emptyTimeline(), version: 2, width: 180, height: 320 });
    project = (await store.addAsset(project.id, project.revision, photo, { id: "photo" })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: (["cover", "contain"] as const).map((fit, start) =>
      clipSchema.parse({ id: fit, kind: "image", trackId: "visual", assetId: "photo", fit, start, duration: 1 })) });
    for (const width of [320, 180]) {
      const snapshot = await store.snapshot(project.id, project.revision);
      const { timeline } = reframeTimeline(snapshot.timeline, { width, height: 180 });
      const frames = await openFrameSession(store, { ...snapshot, timeline });
      try {
        for (const time of [.5, 1.5]) {
          await frames.frame(time);
          const pixels = await frames.page.evaluate(([w, h]) => {
            const ctx = document.querySelector("canvas")!.getContext("2d")!;
            return [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
          }, [width, 180]);
          expect(pixels).toEqual([[255, 34, 68, 255], [34, 221, 255, 255], [255, 34, 68, 255], [34, 221, 255, 255]]);
        }
      } finally { await frames.close(); }
    }
  } finally { await rm(root, { recursive: true, force: true }); }
}, 30000);


it("names a cross-track transition and reports it as invalid input", () => {
  const from = clipSchema.parse({ id: "opening", trackId: "visual", kind: "image", start: 0, duration: 2, assetId: "photo" });
  const to = clipSchema.parse({ ...from, id: "composition", trackId: "overlay", start: 2 });
  const timeline = { ...emptyTimeline(), clips: [from, to] };
  const edit = () => applyEditorOperations(timeline, [{ type: "set_transition", transition: {
    id: "intro-cut", fromClipId: from.id, toClipId: to.id, kind: "dissolve", duration: .3,
  } }]);
  expect(edit).toThrow(/intro-cut.*opening.*composition.*different tracks/);
  try { edit(); }
  catch (error) {
    expect(errorResult(error).error).toMatchObject({ code: "INVALID_INPUT", message: expect.stringContaining("Move both clips to the same visual track.") });
  }
});
