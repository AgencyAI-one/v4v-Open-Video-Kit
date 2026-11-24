import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { planEditorialAnimation } from "../packages/core/editorial-animation.js";
import { alignNarrationWords } from "../packages/core/narration-alignment.js";
import { reframeTimeline } from "../packages/core/project-versions.js";
import { planLibraryScene } from "../packages/core/library-scene-plan.js";
import { buildKeywordScenes } from "../packages/core/keyword-scenes.js";
import { compactSpeechCaptions } from "../packages/core/montage-quality.js";
import { getMusicTrack, planLibraryMusic } from "../packages/core/music.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { clipSchema, emptyTimeline, remapTimelineMedia, timelineMediaIds } from "../packages/core/schema.js";
import { appendNarrationTakes } from "../packages/local/narration-takes.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { runProcess } from "../packages/local/process.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { renderProject } from "../packages/local/render.js";
import { measureLoudness, mixAudio } from "../packages/local/audio.js";

const base = () => ({ ...emptyTimeline(), version: 2 as const, width: 320, height: 568 });
const voice = () => clipSchema.parse({ id: "voice", trackId: "voice", assetId: "voice-file", kind: "audio", start: .5, duration: 4, trimStart: .3,
  wordTimings: [{ text: "Choose", start: .18, end: .25 }, { text: "Color", start: .9, end: 1.2 }, { text: "now.", start: 1.4, end: 1.65 }, { text: "Next", start: 2.5, end: 2.8 }] });

it("resolves editorial cues from retained narration and remaps each owned media ID", () => {
  const timeline = { ...base(), clips: [voice()] };
  const assets = [{ id: "photo", kind: "image" }];
  const photo = {
    id: "detail", start: .5, duration: 2, voiceClipId: "voice",
    props: { recipeId: "editorial-photo" as const, assetIds: ["photo"], editorial: {
      marks: [{ kind: "double-ring" as const, point: [.45, .53] as [number, number], wordIndex: 1 }],
    } },
  };
  const result = planLibraryScene(timeline, photo, assets);
  const next = applyEditorOperations(timeline, result.operations);
  expect(next.clips[1].motion?.props.editorial).toMatchObject({ marks: [{ at: expect.closeTo(.6) }] });
  expect(JSON.stringify(next.clips[1])).not.toContain("wordIndex");
  expect(timelineMediaIds(remapTimelineMedia(next, new Map([["photo", "restored"], ["voice-file", "restored-audio"]])))).toContain("restored");
  expect(() => planLibraryScene(timeline, { ...photo, start: 2 }, assets)).toThrow("inside the planned scene");
  expect(() => planLibraryScene(timeline, { ...photo, voiceClipId: undefined }, assets)).toThrow("retained narration word");
  expect(() => planLibraryScene(timeline, photo, [{ id: "photo", kind: "audio" }])).toThrow("actual image/video");
  expect(() => planLibraryScene(timeline, { ...photo, props: { ...photo.props, editorial: { ...photo.props.editorial, script: "throw 0" } } } as never, assets)).toThrow();
});

it("preserves manual motion and uses lesson cuts, sentence counters, and short joins", () => {
  const source = voice(), timeline = { ...base(), clips: [source] };
  const keyword = buildKeywordScenes(timeline, { voiceClipId: source.id, cutTiming: {}, counterEndAtSentence: true,
    beats: [{ wordIndex: 1, sceneId: "hf-color-card", props: { title: "A verified value", counterTo: 10 } }, { wordIndex: 3, sceneId: "hf-image-camera", mediaAssetId: "photo", props: {} }] });
  const next = applyEditorOperations(timeline, keyword.operations);
  expect(next.clips[1].start).toBe(1);
  expect(next.clips[1].motion?.props.counterDuration).toBeCloseTo(.85);
  const ids = next.clips.filter(clip => clip.kind === "motion").map(clip => clip.id);
  const pass = planEditorialAnimation(next, { clipIds: ids, preset: "lesson" });
  expect(pass.operations.map(op => op.type)).toEqual(["set_animations", "set_transition"]);
  expect(pass.operations[1]).toMatchObject({ transition: { kind: "dissolve", duration: .2 } });
  const dressed = applyEditorOperations(next, pass.operations);
  expect(dressed.clips[0]).toEqual(source);
  expect(planEditorialAnimation(dressed, { clipIds: ids, preset: "lesson" }).operations).toEqual([]);
});

it("aligns written numbers and pronunciation aliases to genuine source spans, and breaks captions", () => {
  const text = ["ві", "фор", "ві", "сто", "тридцять", "чотири", "зараз", "зайве"];
  const words = text.map((word, i) => ({ text: word, start: i * .15, end: i * .15 + .12 }));
  const aligned = alignNarrationWords({ script: "V4V 134 далі", words, pronunciation: [{ written: "V4V", spoken: "ві фор ві" }] });
  expect(aligned.words.map(({ text, sourceFrom, sourceTo }) => [text, sourceFrom, sourceTo])).toEqual([["V4V", 0, 2], ["134", 3, 5]]);
  expect(aligned.unmatchedScript.map(word => word.text)).toEqual(["далі"]);
  expect(aligned.status).toBe("review");
  const english = alignNarrationWords({ script: "134", words: ["one", "hundred", "and", "thirty-four"].map((text, i) => ({ text, start: i * .1, end: i * .1 + .09 })) });
  expect(english.words[0]).toMatchObject({ text: "134", sourceFrom: 0, sourceTo: 3 });
  expect(compactSpeechCaptions([{ text: "Hello,", start: 0, end: .35 }, { text: "world", start: .5, end: .9 }]).map(cue => [cue.text, cue.end])).toEqual([["Hello,", .5], ["world", .9]]);
});

it("fits music to the timeline with complementary fades at each loop", () => {
  const music = getMusicTrack("open-lane");
  const timeline = { ...base(), clips: [clipSchema.parse({ id: "long", kind: "image", assetId: "photo", trackId: "visual", start: 0, duration: 2 * music.duration + 5 })] };
  const plan = planLibraryMusic(timeline, music.id, "track-file", { loopToFit: true });
  const pieces = plan.operations.map(op => op.clip);
  expect(pieces).toHaveLength(3);
  expect(pieces[1].start).toBeCloseTo(pieces[0].duration - .65);
  expect(pieces[0].fadeOut).toBe(.65);
  expect(pieces[1].fadeIn).toBe(.65);
  expect(pieces.at(-1)!.start + pieces.at(-1)!.duration).toBeCloseTo(timeline.clips[0].duration);
});

let root: string;
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), "ovk-editorial-")); });
afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("assembles measured quiet-edge takes while preserving the original and masters an opted-in voice stem", async () => {
  const file = path.join(root, "takes.wav");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=350:sample_rate=48000:duration=1.3", "-af", "volume=0.65,adelay=250:all=1,apad=pad_dur=0.25", "-y", file]);
  const store = new ProjectStore(root);
  let project = await store.create(base());
  project = (await store.addAsset(project.id, project.revision, file, { id: "take" })).project;
  const assembled = await appendNarrationTakes(store, project.id, project.revision, ["take", "take"], "voice", .45, { trimEdges: {} });
  const [a, b] = assembled.timeline.clips;
  expect(a.start).toBe(.5);
  expect(a.trimStart).toBeCloseTo(.24, 1);
  expect(a.sourceDuration).toBeCloseTo(1.8);
  expect(b.start - a.start - a.duration).toBeCloseTo(.45);
  const timeline = { ...assembled.timeline, audioSettings: { ...assembled.timeline.audioSettings!, voiceMastering: { trackId: "voice" } } };
  const mastered = await mixAudio(timeline, new Map([["take", { path: file, hasAudio: true, duration: 1.8 }]]), root);
  const level = await measureLoudness(mastered!);
  expect(level.integratedLufs).toBeGreaterThan(-15.2);
  expect(level.integratedLufs).toBeLessThan(-13.2);
  expect(level.truePeakDbtp).toBeLessThan(-1.5);
}, 30000);

it("plays actual video inside the landed cascade and reuses only static overview frames", async () => {
  const store = new ProjectStore(root), photo = path.join(root, "flat.png"), video = path.join(root, "colors.mp4");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=gray:s=320x568", "-frames:v", "1", "-threads", "1", "-y", photo]);
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=320x568:r=24:d=1.25", "-f", "lavfi", "-i", "color=blue:s=320x568:r=24:d=1.25", "-filter_complex", "concat=n=2:v=1:a=0", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", video]);
  let project = await store.create({ ...base(), fps: 24 });
  project = (await store.addAsset(project.id, project.revision, photo, { id: "still" })).project;
  project = (await store.addAsset(project.id, project.revision, video, { id: "gameplay" })).project;
  const media = store.view(project).media;
  const add = async (plan: Parameters<typeof planLibraryScene>[1]) => {
    project = await store.edit(project.id, project.revision, planLibraryScene(project.timeline, plan, media).operations);
  };
  await add({ id: "cascade", start: 0, duration: 2, props: { recipeId: "media-cascade", assetIds: ["gameplay", "gameplay", "gameplay"], title: "Watch gameplay" } });
  await add({ id: "photo", start: 2, duration: 2, props: { recipeId: "editorial-photo", assetIds: ["still"], editorial: {
    marks: [{ kind: "dot", point: [.4, .5], color: "#00ff00", at: .6 }],
  } } });
  project = await store.edit(project.id, project.revision, [{ type: "set_animations", clipId: "photo", animations: [
    { property: "x", keyframes: [{ time: 0, value: 0 }, { time: 1, value: .05 }] },
    { property: "y", keyframes: [{ time: 0, value: 0 }, { time: 1, value: .025 }] },
    { property: "scale", keyframes: [{ time: 0, value: 1 }, { time: 1, value: 1.10 }] },
  ] }]);
  await add({ id: "overview", start: 4, duration: 1, props: { recipeId: "overview-lens", assetIds: ["still"], title: "Overview", editorial: { detailCrop: [.2, .3, .5, .3] } } });
  const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
  try {
    const pixel = async (time: number, x: number, y: number) => {
      await session.frame(time);
      return session.page.evaluate(([x, y]) => [...document.querySelector("canvas")!.getContext("2d")!.getImageData(x, y, 1, 1).data], [x, y]);
    };
    const red = await pixel(1, 160, 310), blue = await pixel(1.6, 160, 310);
    expect(red[0]).toBeGreaterThan(red[2] + 100);
    expect(blue[2]).toBeGreaterThan(blue[0] + 100);
    const before = await pixel(2.2, 139, 298), anchored = await pixel(3, 139, 298);
    expect(before[1] - before[0]).toBeLessThan(10);
    expect(anchored[1]).toBeGreaterThan(anchored[0] + 100);
    const [first, second] = await session.batch([4.65, 4.75]);
    expect(first.equals(second)).toBe(true);
    expect(session.metrics().reusedFrames).toBe(1);
  } finally { await session.close(); }
  const destination = path.join(root, "editorial.mp4");
  const render = await renderProject(store, project.id, project.revision, destination);
  expect(render.frames).toBe(120);
  expect(render.composition.reusedFrames).toBeGreaterThan(0);
  await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", destination, "-f", "null", "-"]);
}, 120000);

it("identifies cropped photo annotations in plans and destination versions", () => {
  const timeline = { ...base(), width: 180, height: 320 };
  const media = [{ id: "slab", kind: "image", width: 400, height: 200 }];
  const input = { id: "slab-scene", start: 0, duration: 2, props: { recipeId: "editorial-photo" as const, assetIds: ["slab"], editorial: {
    marks: [{ kind: "ring" as const, point: [.03, .45] as [number, number] }, { kind: "dot" as const, point: [.5, .5] as [number, number] }],
    dimensions: [
      { from: [.03, .08] as [number, number], to: [.03, .88] as [number, number], label: '73"' },
      { from: [.03, .6] as [number, number], to: [.55, .6] as [number, number], label: '28"' },
      { from: [.48, .7] as [number, number], to: [.52, .7] as [number, number], label: '13"' },
    ],
  } } };
  const plan = planLibraryScene(timeline, input, media);
  expect(plan.warnings).toEqual([
    { code: "MARK_OUTSIDE_CROP", index: 0, message: expect.stringContaining("mark extends outside") },
    { code: "DIMENSION_OUTSIDE_CROP", index: 0, message: expect.stringContaining("label disappear") },
    { code: "DIMENSION_OUTSIDE_CROP", index: 1, message: expect.stringContaining("partly outside") },
  ]);
  const wide = { ...timeline, width: 320, height: 180 };
  const centered = { ...input, props: { ...input.props, editorial: { ...input.props.editorial, camera: { hold: true },
    marks: [{ kind: "ring" as const, point: [.2, .45] as [number, number] }], dimensions: [] } } };
  const widePlan = planLibraryScene(wide, centered, media);
  expect(widePlan.warnings).toEqual([]);
  const saved = applyEditorOperations(wide, widePlan.operations);
  expect(reframeTimeline(saved, timeline, media).cannotFit).toEqual([
    { clipId: "slab-scene", reason: expect.stringContaining("mark extends outside"), annotationIndex: 0 },
  ]);
});

it("renders a cropped-out measurement without its pill and keeps a crossing measurement visible", async () => {
  const store = new ProjectStore(root), photo = path.join(root, "slab.svg");
  await writeFile(photo, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><path fill="#777777" d="M0 0h400v200H0z"/></svg>');
  let project = await store.create({ ...base(), width: 180, height: 320 });
  project = (await store.addAsset(project.id, project.revision, photo, { id: "slab" })).project;
  const media = store.view(project).media;
  const hidden = planLibraryScene(project.timeline, { id: "hidden", start: 0, duration: 2, props: { recipeId: "editorial-photo", assetIds: ["slab"], editorial: {
    dimensions: [{ from: [.03, .08], to: [.03, .88], label: '73"' }],
  } } }, media);
  const crossing = planLibraryScene(project.timeline, { id: "crossing", start: 2, duration: 2, props: { recipeId: "editorial-photo", assetIds: ["slab"], editorial: {
    dimensions: [{ from: [.03, .6], to: [.97, .6], label: '73"' }],
  } } }, media);
  project = await store.edit(project.id, project.revision, hidden.operations.concat(crossing.operations.filter(op => op.type === "add_clip")));
  const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
  try {
    const nonPhotoPixels = async (time: number) => {
      await session.frame(time);
      return session.page.evaluate(() => {
        const canvas = document.querySelector("canvas")!;
        const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
        let changed = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i] !== 119 || pixels[i + 1] !== 119 || pixels[i + 2] !== 119) changed++;
        return changed;
      });
    };
    expect(await nonPhotoPixels(1)).toBe(0);
    expect(await nonPhotoPixels(2.1)).toBe(0);
    expect(await nonPhotoPixels(3)).toBeGreaterThan(500);
  } finally { await session.close(); }
}, 30000);
