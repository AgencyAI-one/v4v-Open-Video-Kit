import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, copyFile, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { FACTORY_ROLES, FACTORY_STAGES, factoryRunSchema, factorySubmissionSchema, factoryBriefSchema, factorySourcesSchema, factoryScriptSchema, factoryFactsSchema, factoryStoryboardSchema, factoryAssemblySchema, factoryFrameReviewSchema, factoryJudgementSchema, type FactoryRun, type FactorySubmission } from "../core/factory-schema.js";
import { creativeStyle } from "../core/library.js";
import { timelineDuration } from "../core/schema.js";
import { checkTimeline } from "../core/check.js";
import { ProjectStore, type DiskProject } from "./project-store.js";
import { atomicWrite, fileLock, hashBytes, inside, jsonBytes, readJson, safeId } from "./files.js";
import { KitError } from "./errors.js";
import { snapshotProject } from "./render.js";
import { getExport, startExport } from "./jobs.js";
import { exportProjectArchive } from "./bundle.js";
import { probeMedia } from "./probe.js";
import { audibleClips, mixAudio, measureLoudness, measureAudioSignal, ffmpegPath, type AudioSource } from "./audio.js";
import { runProcess } from "./process.js";

const invalid = (message: string): never => { throw new KitError("INVALID_INPUT", message); };
const unique = (values: string[], label: string) => { if (new Set(values).size !== values.length) invalid(`Duplicate ${label}.`); };
const refs = (values: string[], known: Set<string>, label: string) => { for (const value of values) if (!known.has(value)) invalid(`Unknown ${label}: ${value}.`); };
const audible = (project: Pick<DiskProject, "timeline" | "assets">) => project.timeline.clips.some(clip => ["audio", "video", "shot"].includes(clip.kind) && clip.volume > 0 && !project.timeline.tracks.find(track => track.id === clip.trackId)?.muted && !project.timeline.tracks.find(track => track.id === clip.trackId)?.hidden && project.assets.some(asset => asset.hasAudio && asset.id === (clip.assetId || clip.shot?.resultAssetId)));

/** A resumable coordinator. Creative decisions are supplied by an agent/person, never fabricated by this store. */
export class FactoryStore {
  constructor(public projects: ProjectStore) {}
  private async directory(id: string) { await this.projects.init(); return inside(this.projects.root, `factory/${safeId(id)}`); }
  private async load(id: string) {
    try { const run = factoryRunSchema.parse(await readJson(await inside(await this.directory(id), "run.json"))); if (run.id !== id) invalid("Run ID does not match its directory."); return run; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Factory run not found.", 404); throw error; }
  }
  private async save(run: FactoryRun) { run.revision++; run.updatedAt = new Date().toISOString(); await atomicWrite(await inside(await this.directory(run.id), "run.json"), jsonBytes(factoryRunSchema.parse(run))); return run; }
  private current(run: FactoryRun, stage: typeof FACTORY_STAGES[number]) { return run.records.find(record => record.stage === stage && record.operationId === run.active[stage]); }
  private async artifact(run: FactoryRun, stage: typeof FACTORY_STAGES[number]) {
    const record = this.current(run, stage); if (!record) return invalid(`Missing ${stage} artifact.`);
    const directory = await this.directory(run.id), bytes = await readFile(await inside(directory, record.file)); if (hashBytes(bytes) !== record.sha256) invalid(`The ${stage} artifact has changed since its review.`);
    for (const additional of record.additionalFiles || []) if (hashBytes(await readFile(await inside(directory, additional.file))) !== additional.sha256) invalid(`An additional ${stage} artifact changed after review.`);
    return JSON.parse(bytes.toString()) as unknown;
  }
  private async record(run: FactoryRun, stage: typeof FACTORY_STAGES[number], artifact: unknown, operationId: string, requestHash: string) {
    const bytes = jsonBytes(artifact), digest = hashBytes(bytes), name = FACTORY_ROLES.find(role => role.stage === stage)!.output;
    const file = `artifacts/${run.iteration}/${safeId(operationId)}-${digest.slice(0, 12)}/${name}`, directory = await this.directory(run.id), additionalFiles: Array<{ file: string; sha256: string }> = [];
    await atomicWrite(await inside(directory, file), bytes);
    if (stage === "facts") {
      const script = factoryFactsSchema.parse(artifact).approvedScript;
      const documents = { "script.md": `# ${script.title}\n\n${script.scenes.map(scene => `## ${scene.id}\n\n${scene.onScreen}\n\n${scene.voiceover}\n\nSources: ${scene.sourceIds.join(", ")}; claims: ${scene.claimIds.join(", ")}.`).join("\n\n")}\n`, "voiceover.txt": script.scenes.map(scene => scene.voiceover).filter(Boolean).join("\n\n") + "\n" };
      for (const [name, content] of Object.entries(documents)) { const extra = path.join(path.dirname(file), name); await atomicWrite(await inside(directory, extra), content); additionalFiles.push({ file: extra, sha256: hashBytes(content) }); }
    }
    run.active[stage] = operationId;
    run.records.push({ stage, iteration: run.iteration, operationId, requestHash, file, sha256: digest, createdAt: new Date().toISOString(), ...(additionalFiles.length ? { additionalFiles } : {}) });
  }
  private expected(run: FactoryRun, revision: number) { if (run.revision !== revision) throw new KitError("CONFLICT", `Expected run revision ${revision}; current revision is ${run.revision}.`, 409); }
  private async locked<T>(id: string, action: (run: FactoryRun) => Promise<T>) { const directory = await this.directory(id); return fileLock(path.join(directory, ".lock"), async () => action(await this.load(id))); }
  async create(request: string, id: string = randomUUID()) {
    const directory = await this.directory(id); await mkdir(directory, { recursive: true });
    return fileLock(path.join(directory, ".lock"), async () => {
      const file = await inside(directory, "run.json");
      try { await stat(file); throw new KitError("CONFLICT", "Factory run already exists.", 409); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      const now = new Date().toISOString(), run = factoryRunSchema.parse({ format: "v4v-factory-run", version: 1, id, request, revision: 1, iteration: 0, stage: "brief", status: "active", createdAt: now, updatedAt: now, records: [], repairReasons: [] });
      await atomicWrite(file, jsonBytes(run)); return run;
    });
  }
  async get(id: string) {
    const run = await this.load(id), artifacts: Record<string, unknown> = {};
    for (const stage of FACTORY_STAGES) if (this.current(run, stage)) artifacts[stage] = await this.artifact(run, stage);
    return { run, artifacts, roles: FACTORY_ROLES, ...(run.exportId ? { export: await getExport(this.projects, run.exportId) } : {}) };
  }
  async submit(id: string, revision: number, operationId: string, raw: unknown) {
    safeId(operationId); if (Buffer.byteLength(jsonBytes(raw)) > 1_048_576) invalid("Factory artifact exceeds 1 MiB.");
    const submission = factorySubmissionSchema.parse(raw), requestHash = hashBytes(jsonBytes(submission));
    return this.locked(id, async run => {
      const replay = run.records.find(record => record.operationId === operationId);
      if (replay) { if (replay.requestHash !== requestHash) throw new KitError("CONFLICT", "Operation ID was used for different content.", 409); return run; }
      this.expected(run, revision); if (run.status !== "active" || run.stage !== submission.stage) invalid(`The next stage is ${run.stage}; run status is ${run.status}.`);
      await this.validate(run, submission);
      await this.record(run, submission.stage, submission.artifact, operationId, requestHash);
      run.stage = FACTORY_STAGES[FACTORY_STAGES.indexOf(submission.stage) + 1];
      if (submission.stage === "judgement" && submission.artifact.decision === "draft") run.status = "draft";
      return this.save(run);
    });
  }
  private async assembly(run: FactoryRun) {
    const assembly = factoryAssemblySchema.parse(await this.artifact(run, "assembly")), project = await this.projects.get(assembly.projectId);
    if (project.revision !== assembly.revision) throw new KitError("CONFLICT", "The montage changed after assembly. Start a repair pass and review the new revision.", 409);
    for (const asset of project.assets) await this.projects.assetPath(project, asset.id, true);
    return { assembly, project };
  }
  private async verifyEvidence(run: FactoryRun) {
    if (!run.evidence) return invalid("Prepare review evidence first.");
    const directory = await this.directory(run.id);
    for (const item of [...run.evidence.frames, { file: run.evidence.contactSheet, sha256: run.evidence.contactSheetSha256 }, ...(run.evidence.audio ? [run.evidence.audio] : [])]) {
      if (hashBytes(await readFile(await inside(directory, item.file))) !== item.sha256) invalid("Preview evidence changed after capture. Prepare new frames.");
    }
  }
  private async validate(run: FactoryRun, submission: FactorySubmission) {
    if (submission.stage === "brief") { for (const style of submission.artifact.styles) creativeStyle(style); return; }
    if (submission.stage === "sources") { unique(submission.artifact.sources.map(source => source.id), "source IDs"); return; }
    const sources = factorySourcesSchema.parse(await this.artifact(run, "sources")), sourceIds = new Set(sources.sources.map(source => source.id));
    const checkScript = (script: z.infer<typeof factoryScriptSchema>) => { unique(script.scenes.map(scene => scene.id), "scene IDs"); for (const scene of script.scenes) refs(scene.sourceIds, sourceIds, "script source"); };
    if (submission.stage === "script") { checkScript(submission.artifact); return; }
    if (submission.stage === "facts") {
      const facts = submission.artifact; unique(facts.claims.map(claim => claim.id), "claim IDs"); checkScript(facts.approvedScript);
      for (const claim of facts.claims) { refs(claim.sourceIds, sourceIds, "claim source"); if (claim.status === "verified" && !claim.sourceIds.length) invalid("A verified claim needs a source."); }
      const verified = new Set(facts.claims.filter(claim => claim.status === "verified").map(claim => claim.id)); for (const scene of facts.approvedScript.scenes) refs(scene.claimIds, verified, "verified claim");
      return;
    }
    const brief = factoryBriefSchema.parse(await this.artifact(run, "brief")), facts = factoryFactsSchema.parse(await this.artifact(run, "facts"));
    if (submission.stage === "storyboard") {
      const board = submission.artifact; creativeStyle(board.styleId); if (!brief.styles.includes(board.styleId)) invalid("Storyboard style must come from the brief.");
      unique(board.scenes.map(scene => scene.id), "storyboard scene IDs"); const scriptIds = facts.approvedScript.scenes.map(scene => scene.id);
      if (jsonBytes(scriptIds) !== jsonBytes(board.scenes.map(scene => scene.id))) invalid("Storyboard scenes must match the approved script in order.");
      let end = 0; for (const scene of board.scenes) { if (Math.abs(scene.start - end) > 1 / brief.fps) invalid("Storyboard timing must be contiguous."); end = scene.start + scene.duration; refs(scene.sourceIds, sourceIds, "storyboard source"); }
      if (Math.abs(end - brief.duration) > 1 / brief.fps) invalid("Storyboard duration differs from the brief."); return;
    }
    if (submission.stage === "assembly") {
      const { projectId, revision, sceneClips } = submission.artifact, snapshot = await this.projects.snapshot(projectId, revision), board = factoryStoryboardSchema.parse(await this.artifact(run, "storyboard"));
      const [w, h] = brief.aspect.split(":").map(Number);
      if (Math.abs(snapshot.timeline.width / snapshot.timeline.height - w / h) > .01 || snapshot.timeline.fps !== brief.fps || Math.abs(timelineDuration(snapshot.timeline) - brief.duration) > 1 / brief.fps) invalid("Montage format, fps or duration differs from the approved brief.");
      if (audible(snapshot) !== (brief.audio !== "silent")) invalid("Montage audio differs from the approved brief. Supply the requested sound or explicitly revise the brief.");
      unique(sceneClips.map(scene => scene.sceneId), "assembly scene IDs");
      if (sceneClips.length !== board.scenes.length) invalid("Map every storyboard scene to editable clips.");
      for (const scene of board.scenes) {
        const mapping = sceneClips.find(item => item.sceneId === scene.id); if (!mapping) invalid(`Missing scene ${scene.id}.`);
        refs(mapping!.clipIds, new Set(snapshot.timeline.clips.map(clip => clip.id)), "montage clip");
        if (!snapshot.timeline.clips.some(clip => mapping!.clipIds.includes(clip.id) && clip.kind !== "audio" && !snapshot.timeline.tracks.find(track => track.id === clip.trackId)?.hidden && clip.start < scene.start + scene.duration && clip.start + clip.duration > scene.start)) invalid(`Scene ${scene.id} has no visible clip in its time range.`);
      }
      run.evidence = undefined; run.exportId = undefined; return;
    }
    const { project } = await this.assembly(run);
    if (!run.evidence || run.evidence.iteration !== run.iteration || run.evidence.timelineHash !== hashBytes(jsonBytes(project.timeline))) invalid("Prepare actual preview evidence before reviewing this revision.");
    await this.verifyEvidence(run);
    if (submission.stage === "frame-review") {
      const review = submission.artifact; unique(review.findings.map(finding => finding.id), "finding IDs");
      for (const time of review.inspectedTimes) if (!run.evidence!.frames.some(frame => Math.abs(frame.time - time) < .000001)) invalid("A reviewed frame must exist in the recorded evidence.");
      for (const finding of review.findings) { if (finding.time >= timelineDuration(project.timeline)) invalid("Review finding is outside the movie."); if (finding.clipId) refs([finding.clipId], new Set(project.timeline.clips.map(clip => clip.id)), "review clip"); }
      return;
    }
    if (submission.stage === "judgement" && submission.artifact.decision === "accept") {
      const judge = submission.artifact, review = factoryFrameReviewSchema.parse(await this.artifact(run, "frame-review")), checks = checkTimeline(project.timeline, project.assets.map(asset => asset.id));
      if (!checks.ok || review.findings.some(finding => finding.severity === "P0") || judge.criteria.some(criterion => !criterion.passed)) invalid("Blocking findings or failed criteria cannot be accepted.");
      const warnings = new Set(judge.acceptedWarnings.map(warning => warning.code)); for (const issue of [...checks.issues, ...review.findings]) if (!warnings.has(issue.code)) invalid(`Review or repair warning ${issue.code} explicitly.`);
      if (!judge.motionReviewed || audible(project) && !judge.audioReviewed) invalid("Acceptance needs a recorded motion review and an audio review for audible sources.");
      if (brief.audio !== "silent" && (!run.evidence?.audio || run.evidence.audio.silent)) invalid("Acceptance needs a measured, non-silent audio mix for this revision. Prepare fresh review evidence.");
    }
  }
  async prepareReview(id: string, revision: number, operationId: string) {
    safeId(operationId);
    return this.locked(id, async run => {
      if (run.evidence?.operationId === operationId) { await this.verifyEvidence(run); return run; }
      this.expected(run, revision); if (run.stage !== "frame-review" || run.status !== "active") invalid("Submit an assembly before preparing review frames.");
      const { assembly } = await this.assembly(run), directory = await this.directory(id), output = await inside(directory, `previews/${run.iteration}-${randomUUID()}`);
      const report = await snapshotProject(this.projects, assembly.projectId, assembly.revision, output, { limit: 6 });
      const snapshot = await this.projects.snapshot(assembly.projectId, assembly.revision), sources = new Map<string, AudioSource>();
      let audio: NonNullable<FactoryRun["evidence"]>["audio"];
      if (audible(snapshot)) {
        for (const clip of audibleClips(snapshot.timeline)) {
          const assetId = (clip.assetId || clip.shot?.resultAssetId)!;
          if (!sources.has(assetId)) { const file = await this.projects.assetPath(snapshot, assetId, true), probe = await probeMedia(file); sources.set(assetId, { path: file, hasAudio: probe.hasAudio, duration: probe.duration }); }
        }
        const temporary = await mkdtemp(path.join(output, ".audio-"));
        try {
          const mixed = await mixAudio(snapshot.timeline, sources, temporary, { normalize: true });
          if (!mixed) invalid("The requested audio mix is missing.");
          const measured = await measureLoudness(mixed!), signal = await measureAudioSignal(mixed!);
          if (signal.silent) invalid("The requested audio mix contains silence. Supply actual sound and review the new revision.");
          const file = path.join(output, "audio.wav"); await copyFile(mixed!, file);
          audio = { file: path.relative(directory, file), sha256: hashBytes(await readFile(file)), duration: timelineDuration(snapshot.timeline), integratedLufs: measured.integratedLufs, truePeakDbtp: measured.truePeakDbtp, ...signal };
        } finally { await rm(temporary, { recursive: true, force: true }); }
      }
      run.evidence = { iteration: run.iteration, operationId, projectId: assembly.projectId, revision: assembly.revision, timelineHash: report.timelineHash, frames: report.frames.map(frame => ({ time: frame.time, file: path.relative(directory, frame.path), sha256: frame.sha256 })), contactSheet: path.relative(directory, report.contactSheet), contactSheetSha256: hashBytes(await readFile(report.contactSheet)), ...(audio ? { audio } : {}), checks: report.checks };
      return this.save(run);
    });
  }
  async audioPreview(id: string, revision: number, start = 0, duration = 15) {
    z.number().finite().nonnegative().parse(start); z.number().finite().positive().max(30).parse(duration);
    const run = await this.load(id); this.expected(run, revision); await this.assembly(run); await this.verifyEvidence(run);
    const audio = run.evidence?.audio;
    if (!audio || start >= audio.duration) invalid("Choose a time inside the recorded audio review.");
    const directory = await this.directory(id), temporary = await mkdtemp(path.join(directory, ".listen-"));
    try {
      const length = Math.min(duration, audio!.duration - start), file = path.join(temporary, "excerpt.wav");
      await runProcess(ffmpegPath(), ["-v", "error", "-nostdin", "-ss", String(start), "-i", await inside(directory, audio!.file), "-t", String(length), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", file], { timeout: 30000 });
      return { start, duration: length, audioSha256: audio!.sha256, mimeType: "audio/wav" as const, data: (await readFile(file)).toString("base64") };
    } finally { await rm(temporary, { recursive: true, force: true }); }
  }
  async repair(id: string, revision: number, reason: string, restartStage: FactorySubmission["stage"] = "assembly") {
    reason = z.string().trim().min(1).max(10000).parse(reason);
    if (FACTORY_STAGES.indexOf(restartStage) < 0 || FACTORY_STAGES.indexOf(restartStage) > 5) invalid("A repair must restart at brief, sources, script, facts, storyboard or assembly.");
    return this.locked(id, async run => {
      this.expected(run, revision); if (run.status === "completed" || FACTORY_STAGES.indexOf(run.stage) < 5) invalid("Repair is available after assembly and before final release.");
      if (run.exportId && ["queued", "rendering"].includes((await getExport(this.projects, run.exportId)).status)) invalid("Cancel or finish the current export before repairing.");
      if (run.iteration >= 2) invalid("Two repair passes have been used. Keep the unresolved draft; start a separately requested run for further work.");
      for (const stage of FACTORY_STAGES.slice(FACTORY_STAGES.indexOf(restartStage))) delete run.active[stage];
      run.iteration++; run.repairReasons.push(reason); run.stage = restartStage; run.status = "active"; run.evidence = undefined; run.exportId = undefined; return this.save(run);
    });
  }
  async release(id: string, revision: number, format: "mp4" | "webm" = "mp4") {
    return this.locked(id, async run => {
      if (run.status === "completed") return run;
      this.expected(run, revision); if (run.stage !== "release" || !["active", "rendering"].includes(run.status)) invalid("A reviewed run is required for release.");
      for (const stage of FACTORY_STAGES.slice(0, -1)) await this.artifact(run, stage);
      await this.verifyEvidence(run);
      const judge = factoryJudgementSchema.parse(await this.artifact(run, "judgement")); if (judge.decision !== "accept") invalid("The judge requested a repair or draft.");
      const { assembly, project } = await this.assembly(run);
      if (!run.exportId) { const job = await startExport(this.projects, assembly.projectId, assembly.revision, format, run.iteration > 0); run.exportId = job.export_id; run.status = "rendering"; return this.save(run); }
      const job = await getExport(this.projects, run.exportId); if (job.format !== format) invalid("This run already has a different export format.");
      if (["queued", "rendering"].includes(job.status)) return run;
      if (job.status !== "completed") throw new KitError("RENDER_FAILED", job.error?.message || `Export ${job.status}. Repair explicitly before another attempt.`);
      const output = await inside(this.projects.root, job.output), bytes = await readFile(output);
      if (job.report?.sha256 !== hashBytes(bytes) || job.report?.timelineHash !== hashBytes(jsonBytes(project.timeline))) invalid("Export bytes or revision no longer match their report.");
      const probe = await probeMedia(output); if (Math.abs(probe.duration - timelineDuration(project.timeline)) > 1 / project.timeline.fps + .05) invalid("Export duration differs from the reviewed montage.");
      const brief = factoryBriefSchema.parse(await this.artifact(run, "brief"));
      if (brief.audio !== "silent" && (!probe.hasAudio || (await measureAudioSignal(output)).silent)) invalid("The final export does not contain the requested non-silent audio.");
      const directory = await this.directory(id), bundleFile = `release/project.v4v.zip`, coverFile = `release/cover.png`, reviewFile = `release/REVIEW.md`;
      const cover = run.evidence!.frames.find(frame => frame.time > 0) || run.evidence!.frames[0], coverBytes = await readFile(await inside(directory, cover.file)); if (hashBytes(coverBytes) !== cover.sha256) invalid("Cover evidence changed after review.");
      await atomicWrite(await inside(directory, bundleFile), await exportProjectArchive(this.projects, assembly.projectId, assembly.revision));
      await atomicWrite(await inside(directory, coverFile), coverBytes);
      const uk = factoryBriefSchema.parse(await this.artifact(run, "brief")).language === "uk";
      const report = uk
        ? `# Звіт про перевірку\n\nПроцес: ${run.id}; проєкт: ${assembly.projectId}; ревізія: ${assembly.revision}; цикли виправлень: ${run.iteration}/2.\n\nЕкспорт технічно перевірено: ${probe.duration} с, ${probe.width}×${probe.height}. SHA-256: ${job.report!.sha256}.\n\nТворчі та фактологічні рішення є записаними висновками рев'юера. Рев'юер: ${judge.reviewer}. Перегляд руху: ${judge.motionReviewed ? "підтверджено рев'юером" : "не підтверджено"}; прослуховування: ${judge.audioReviewed ? "підтверджено рев'юером" : "не підтверджено / тихий ролик"}.\n\n${judge.reviewEvidence}\n\n${judge.criteria.map(item => `- ${item.criterion}: ${item.passed ? "пройдено" : "не пройдено"}. ${item.evidence}`).join("\n")}\n\nПрийняті зауваження:\n${judge.acceptedWarnings.map(item => `- ${item.code}: ${item.reason}`).join("\n") || "Немає."}\n\nЦей локальний процес не виконував платних генерацій і не публікував відео.\n`
        : `# REVIEW\n\nRun: ${run.id}; project: ${assembly.projectId}; revision: ${assembly.revision}; repairs: ${run.iteration}/2.\n\nTechnical export verified: ${probe.duration}s, ${probe.width}×${probe.height}. SHA-256: ${job.report!.sha256}.\n\nCreative and factual decisions are reviewer-reported evidence. Reviewer: ${judge.reviewer}. Motion reviewed: ${judge.motionReviewed}; audio reviewed: ${judge.audioReviewed}.\n\n${judge.reviewEvidence}\n\n${judge.criteria.map(item => `- ${item.criterion}: ${item.passed ? "pass" : "fail"}. ${item.evidence}`).join("\n")}\n\nAccepted warnings:\n${judge.acceptedWarnings.map(item => `- ${item.code}: ${item.reason}`).join("\n") || "None."}\n\nThis local run made no paid generation calls and did not publish the film.\n`;
      await atomicWrite(await inside(directory, reviewFile), report);
      const artifact = { output, exportId: job.export_id, report: job.report, bundle: path.join(directory, bundleFile), cover: path.join(directory, coverFile), review: path.join(directory, reviewFile) };
      await this.record(run, "release", artifact, randomUUID(), hashBytes(jsonBytes({ exportId: job.export_id, format }))); run.status = "completed"; return this.save(run);
    });
  }
}
