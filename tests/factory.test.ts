import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { FactoryStore } from "../packages/local/factory.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { clipSchema, emptyTimeline, timelineSchema } from "../packages/core/schema.js";
import type { FactoryRun, FactorySubmission } from "../packages/core/factory-schema.js";
import { runProcess } from "../packages/local/process.js";
import { inspectFactoryExport } from "../packages/local/factory-export.js";

let root: string, projects: ProjectStore, factory: FactoryStore;
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), "v4v-factory-")); projects = new ProjectStore(root); factory = new FactoryStore(projects); });
afterAll(async () => { await rm(root, { recursive: true, force: true }); });
const script = { title: "Власна історія", scenes: [{ id: "intro", purpose: "Назвати тему", onScreen: "Власна історія", voiceover: "", claimIds: ["own-example"], sourceIds: ["brief-source"] }] };
const brief = { purpose: "Показати власний демонстраційний приклад", audience: "Автори відео", message: "Створити власну історію", cta: "Почніть з ідеї", language: "uk", aspect: "1:1", duration: .5, fps: 24, styles: ["paper-notes"], audio: "silent", maxCredits: 0 };
const source = { sources: [{ id: "brief-source", location: "user:brief", excerpt: "Це власний демонстраційний приклад.", observedAt: "2026-11-03T10:00:00Z", rights: "owned", assetIds: [] }], gaps: [] };
const facts = { claims: [{ id: "own-example", statement: "Власний демонстраційний приклад", status: "verified", sourceIds: ["brief-source"], evidence: "Source explicitly identifies this as our authored demonstration.", checkedAt: "2026-11-03T10:05:00Z" }], approvedScript: script };
const board = { styleId: "paper-notes", scenes: [{ id: "intro", start: 0, duration: .5, visual: "Заголовок на світлому тлі", sourceIds: ["brief-source"], techniqueIds: [], sound: "Тиша" }] };
async function submit(run: FactoryRun, stage: FactorySubmission["stage"], artifact: unknown, operationId = randomUUID()) { return factory.submit(run.id, run.revision, operationId, { stage, artifact }); }
async function assemble(id: string, guided = false) {
  let run = guided ? await factory.beginGuide("Підготуй короткий оригінальний ролик без голосу.", id, { path: "product", language: "uk" }) : await factory.create("Підготуй короткий оригінальний ролик без голосу.", id);
  for (const [stage, artifact] of [["brief", brief], ["sources", source], ["script", script], ["facts", facts], ["storyboard", board]] as const) run = await submit(run, stage, artifact);
  const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 320, height: 320, fps: 24, clips: [clipSchema.parse({ id: "title", kind: "motion", trackId: "visual", start: 0, duration: .5, motion: { blockId: "title", styleId: "paper-notes", props: { title: "Власна історія" } } })] });
  const project = await projects.create(timeline, `${id}-project`);
  run = await submit(run, "assembly", { projectId: project.id, revision: project.revision, sceneClips: [{ sceneId: "intro", clipIds: ["title"] }] }); return { run, project };
}

it("records finding-based priced choices without spending and stops after three reviews or user done", async () => {
  let { run, project } = await assemble("guided-rounds", true);
  expect(await factory.beginGuide("Підготуй короткий оригінальний ролик без голосу.", run.id, { path: "product", language: "uk" })).toEqual(run);
  await expect(factory.beginGuide("Another brief", run.id, { path: "product", language: "uk" })).rejects.toThrow(/another request/);
  const suggestions = [{ id: "crop", kind: "ui-crop", title: "Focus on the title", reason: "The recorded frame needs a closer view.", findingIds: ["focus"] }, { id: "voice", kind: "voice", title: "Add narration", reason: "Consider explaining the visible action aloud.", findingIds: ["focus"] }];
  await expect(factory.offerImprovements(run.id, run.revision, "too-early", suggestions)).rejects.toThrow(/actual evidence/);
  for (let round = 0; round < 3; round++) {
    run = await factory.prepareReview(run.id, run.revision, `frames-${round}`);
    run = await submit(run, "frame-review", { reviewer: "automated guide fixture", inspectedTimes: run.evidence!.frames.map(f => f.time), findings: [{ id: "focus", severity: "P1", code: "FOCUS", message: "A simulated reviewer asks for clearer focus.", time: .2, clipId: "title" }], notes: "Workflow fixture, not a human review or beta." });
    if (round === 2) {
      await expect(factory.offerImprovements(run.id, run.revision, "fourth-round", suggestions)).rejects.toThrow(/stopped/);
      await expect(factory.repair(run.id, run.revision, "Another change")).rejects.toThrow(/Two repair/);
      expect((await factory.get(run.id)).guide).toMatchObject({ reviewRound: 3, remainingRepairRounds: 0, stopReason: "round_limit", next_suggestions: [] });
      break;
    }
    await expect(factory.offerImprovements(run.id, run.revision, `wrong-${round}`, [{ ...suggestions[0], findingIds: ["invented"] }])).rejects.toThrow(/actual findings/);
    const offered = await factory.offerImprovements(run.id, run.revision, `offer-${round}`, suggestions);
    expect(await factory.offerImprovements(run.id, run.revision, `offer-${round}`, suggestions)).toEqual(offered); run = offered;
    const view = (await factory.get(run.id)).guide!;
    expect(view.next_suggestions.map(s => s.price)).toEqual([{ kind: "free", credits: 0 }, { kind: "quote_required" }]);
    await expect(factory.chooseImprovements(run.id, run.revision, ["invented"])).rejects.toThrow(/current suggestions/);
    const chosen = await factory.chooseImprovements(run.id, run.revision, ["crop", "voice"]);
    expect(await factory.chooseImprovements(run.id, run.revision, ["crop", "voice"])).toEqual(chosen); run = chosen;
    expect((await projects.get(project.id)).revision).toBe(project.revision);
    run = await factory.repair(run.id, run.revision, "The user chose the recorded improvements.");
    run = await submit(run, "assembly", { projectId: project.id, revision: project.revision, sceneClips: [{ sceneId: "intro", clipIds: ["title"] }] });
  }
  let stopped = (await assemble("guided-done", true)).run;
  stopped = await factory.chooseImprovements(stopped.id, stopped.revision, [], true);
  await expect(factory.repair(stopped.id, stopped.revision, "An unsolicited next round")).rejects.toThrow(/user finished/);
  expect((await factory.get(stopped.id)).guide?.stopReason).toBe("user_done");
  const metrics = await factory.metrics();
  expect(metrics).toMatchObject({ unit: "guided-runs", suggestionsOffered: 4, suggestionsAccepted: 4, suggestionAcceptanceRate: 1, reachedRoundLimit: 1, stoppedByUser: 1 });
  expect(JSON.stringify(metrics)).not.toContain("guided-rounds"); expect(JSON.stringify(metrics)).not.toContain("Підготуй");
}, 60000);

it("resumes nine roles, captures actual evidence and releases a real video with editable bundle", async () => {
  let { run } = await assemble("finished", true);
  expect((await new FactoryStore(new ProjectStore(root)).get(run.id)).run).toEqual(run);
  await expect(submit(run, "frame-review", { reviewer: "test fixture", inspectedTimes: [0], findings: [], notes: "Uncaptured frame" })).rejects.toThrow(/actual preview/);
  run = await factory.prepareReview(run.id, run.revision, "capture-evidence");
  expect(run.evidence!.frames.length).toBeGreaterThan(1);
  await expect(submit(run, "frame-review", { reviewer: "fixture", inspectedTimes: [run.evidence!.frames[0].time], findings: [], notes: "Only one frame inspected" })).rejects.toThrow(/every recorded/);
  run = await submit(run, "frame-review", { reviewer: "automated workflow fixture", inspectedTimes: run.evidence!.frames.map(frame => frame.time), findings: [], notes: "The fixture submits a reviewer response; it does not prove human review." });
  run = await submit(run, "judgement", { reviewer: "automated workflow fixture", decision: "accept", criteria: [{ criterion: "Власний приклад", passed: true, evidence: "Source and approved title refer to the authored fixture." }], motionReviewed: true, audioReviewed: false, reviewEvidence: "Simulated review input for workflow acceptance testing, not a human beta result.", acceptedWarnings: [] });
  run = await factory.release(run.id, run.revision); const exportId = run.exportId;
  for (let attempt = 0; run.status !== "completed" && attempt < 20; attempt++) { await new Promise(resolve => setTimeout(resolve, 500)); run = await factory.release(run.id, run.revision); }
  expect(run.onboarding?.firstPreviewAt).toBeDefined(); expect(run.onboarding?.firstExportAt).toBeDefined();
  expect(run).toMatchObject({ status: "completed", exportId, iteration: 0 }); expect(run.records.map(record => record.stage)).toHaveLength(9);
  const result = await factory.get(run.id), release = result.artifacts.release as { brandKit: string; brandKitId: string; output: string; bundle: string; cover: string; review: string };
  expect((await readFile(release.output)).subarray(4, 8).toString()).toBe("ftyp"); expect((await readFile(release.bundle)).subarray(0, 2).toString()).toBe("PK"); expect((await readFile(release.cover)).subarray(1, 4).toString()).toBe("PNG");
  expect(JSON.parse(await readFile(release.brandKit, "utf8"))).toMatchObject({ format: "v4v-brand-kit", id: release.brandKitId });
  expect(await readFile(release.review, "utf8")).toContain("записаними висновками рев'юера");
  expect((await factory.release(run.id, 1)).exportId).toBe(exportId);
}, 60000);

it("decodes every export frame and rejects incorrect geometry and truncated video", async () => {
  const file = path.join(root, "decode.mp4"), damaged = path.join(root, "damaged.mp4");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x320:r=24:d=0.5", "-c:v", "libx264", "-movflags", "+faststart", file]);
  const timeline = timelineSchema.parse({ ...emptyTimeline(), width: 320, height: 320, fps: 24, clips: [clipSchema.parse({ id: "fixture", trackId: "titles", kind: "text", text: "Own fixture", start: 0, duration: .5 })] });
  expect(await inspectFactoryExport(file, timeline, false)).toMatchObject({ decodedFrames: 12, fullDecodeVerified: true });
  await expect(inspectFactoryExport(file, { ...timeline, width: 640 }, false)).rejects.toThrow(/format, fps or duration/);
  await expect(inspectFactoryExport(file, timeline, true)).rejects.toThrow(/non-silent audio/);
  const bytes = await readFile(file); await writeFile(damaged, bytes.subarray(0, Math.floor(bytes.length * .7)));
  await expect(inspectFactoryExport(damaged, timeline, false)).rejects.toThrow();
});

it("rejects unverified claims, detects artifact tampering and makes retries idempotent", async () => {
  let run = await factory.create("Validate factual gates", "facts");
  const originalRevision = run.revision; run = await submit(run, "brief", brief, "same-brief");
  expect((await factory.submit(run.id, originalRevision, "same-brief", { stage: "brief", artifact: brief })).revision).toBe(run.revision);
  await expect(factory.submit(run.id, originalRevision, "same-brief", { stage: "brief", artifact: { ...brief, audience: "Other audience" } })).rejects.toMatchObject({ code: "CONFLICT" });
  run = await submit(run, "sources", source); run = await submit(run, "script", script);
  await expect(submit(run, "facts", { ...facts, claims: [] })).rejects.toThrow(/verified claim/);
  run = await submit(run, "facts", facts);
  const record = run.records.find(record => record.stage === "facts")!; await writeFile(path.join(root, "factory", run.id, record.file), "{}");
  await expect(submit(run, "storyboard", board)).rejects.toThrow(/changed since/);
  await expect(factory.get("../outside")).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

it("requires a fresh review after montage edits and bounds repair passes without losing earlier artifacts", async () => {
  let { run, project } = await assemble("repairs");
  project = await projects.update(project.id, project.revision, { ...project.timeline, title: "A deliberate edit" });
  await expect(factory.prepareReview(run.id, run.revision, "stale")).rejects.toMatchObject({ code: "CONFLICT" });
  const originalFacts = (await factory.get(run.id)).artifacts.facts;
  run = await factory.repair(run.id, run.revision, "Review the deliberate edit", "facts");
  expect(run.stage).toBe("facts"); expect((await factory.get(run.id)).artifacts.facts).toBeUndefined(); expect(run.records.some(record => record.stage === "facts")).toBe(true);
  run = await submit(run, "facts", originalFacts); run = await submit(run, "storyboard", board);
  run = await submit(run, "assembly", { projectId: project.id, revision: project.revision, sceneClips: [{ sceneId: "intro", clipIds: ["title"] }] });
  run = await factory.repair(run.id, run.revision, "Last permitted repair"); expect(run.iteration).toBe(2);
  run = await submit(run, "assembly", { projectId: project.id, revision: project.revision, sceneClips: [{ sceneId: "intro", clipIds: ["title"] }] });
  await expect(factory.repair(run.id, run.revision, "Third repair")).rejects.toThrow(/Two repair passes/);
});

it("rejects competing writes, tampered preview evidence and a silent assembly for a speech brief", async () => {
  const concurrent = await factory.create("Competing authors", "concurrent");
  const writes = await Promise.allSettled([submit(concurrent, "brief", brief, "writer-one"), submit(concurrent, "brief", brief, "writer-two")]);
  expect(writes.filter(result => result.status === "fulfilled")).toHaveLength(1); expect(writes.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
  let { run, project } = await assemble("evidence"); run = await factory.prepareReview(run.id, run.revision, "frames");
  await writeFile(path.join(root, "factory", run.id, run.evidence!.frames[0].file), "changed frame");
  await expect(factory.prepareReview(run.id, run.revision, "frames")).rejects.toThrow(/evidence changed/);
  await expect(submit(run, "frame-review", { reviewer: "fixture", inspectedTimes: [run.evidence!.frames[0].time], findings: [], notes: "Attempt to accept modified evidence" })).rejects.toThrow(/evidence changed/);
  run = await factory.repair(run.id, run.revision, "The requested deliverable needs a real voice", "brief");
  for (const [stage, artifact] of [["brief", { ...brief, audio: "speech" }], ["sources", source], ["script", script], ["facts", facts], ["storyboard", board]] as const) run = await submit(run, stage, artifact);
  await expect(submit(run, "assembly", { projectId: project.id, revision: project.revision, sceneClips: [{ sceneId: "intro", clipIds: ["title"] }] })).rejects.toThrow(/audio differs/);
}, 30000);

it("measures the actual review mix, rejects a silent audio stream and protects listening evidence", async () => {
  for (const [silent, duration] of [[true, 2], [false, 2], [false, .15]] as const) {
    const id = silent ? "silent-stream" : `real-sound-${duration * 1000}`, file = path.join(root, `${id}.wav`);
    await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", silent ? "anullsrc=r=48000:cl=stereo" : "sine=frequency=997:sample_rate=48000", "-t", String(duration), "-y", file]);
    let run = await factory.create("Review supplied audio without claiming speech recognition.", id);
    for (const [stage, artifact] of [["brief", { ...brief, duration, audio: "supplied" }], ["sources", source], ["script", script], ["facts", facts], ["storyboard", { ...board, scenes: [{ ...board.scenes[0], duration, sound: "Supplied test sound" }] }]] as const) run = await submit(run, stage, artifact);
    let project = await projects.create({ ...emptyTimeline(), version: 2, width: 320, height: 320, fps: 24 }, `${id}-project`);
    project = (await projects.addAsset(project.id, project.revision, file, { id: "sound" })).project;
    expect(project.assets[0].hasAudio).toBe(true);
    project = await projects.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "title", trackId: "visual", kind: "motion", start: 0, duration, motion: { blockId: "title", props: { title: "Звук" } } }), clipSchema.parse({ id: "sound-clip", trackId: "voice", kind: "audio", assetId: "sound", start: 0, duration })] });
    run = await submit(run, "assembly", { projectId: project.id, revision: project.revision, sceneClips: [{ sceneId: "intro", clipIds: ["title"] }] });
    if (silent) {
      await expect(factory.prepareReview(run.id, run.revision, "listen")).rejects.toThrow(/contains silence/);
      expect((await factory.get(run.id)).run).toEqual(run);
    } else {
      run = await factory.prepareReview(run.id, run.revision, "listen");
      expect(run.evidence?.audio).toMatchObject({ silent: false, duration });
      expect(run.evidence!.audio!.peakDbfs).not.toBeNull();
      if (duration >= .4) {
        expect(run.evidence!.audio!.integratedLufs).toBeGreaterThanOrEqual(-15);
        expect(run.evidence!.audio!.integratedLufs).toBeLessThanOrEqual(-13);
      } else expect(run.evidence!.audio!.integratedLufs).toBeNull();
      const audioFile = path.join(root, "factory", run.id, run.evidence!.audio!.file);
      expect((await readFile(audioFile)).subarray(0, 4).toString()).toBe("RIFF");
      const excerpt = await factory.audioPreview(run.id, run.revision, 0, 30);
      expect(excerpt).toMatchObject({ start: 0, duration, audioSha256: run.evidence!.audio!.sha256, mimeType: "audio/wav" });
      expect(Buffer.from(excerpt.data, "base64").subarray(0, 4).toString()).toBe("RIFF");
      expect(Buffer.from(excerpt.data, "base64").length).toBeLessThan(65000);
      await expect(factory.audioPreview(run.id, run.revision - 1)).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(factory.audioPreview(run.id, run.revision, duration)).rejects.toThrow(/inside the recorded audio/);
      run = await submit(run, "frame-review", { reviewer: "fixture", inspectedTimes: run.evidence!.frames.map(frame => frame.time), findings: [], notes: "Workflow fixture only." });
      await expect(submit(run, "judgement", { reviewer: "fixture", decision: "accept", criteria: [{ criterion: "Sound", passed: true, evidence: "Measured tone fixture" }], motionReviewed: true, audioReviewed: false, reviewEvidence: "No listening reported", acceptedWarnings: [] })).rejects.toThrow(/audio review/);
      await writeFile(audioFile, "Replaced sound");
      await expect(factory.prepareReview(run.id, run.revision, "listen")).rejects.toThrow(/evidence changed/);
      await expect(factory.audioPreview(run.id, run.revision)).rejects.toThrow(/evidence changed/);
    }
  }
}, 60000);
