import { guideProgressSchema, guideProgressView, guideCohortMetrics, improvementProposalsSchema, type GuideProgress } from "../core/guide-progress.js";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { FACTORY_ROLES, FACTORY_STAGES, canRepairFactoryStage, factoryRunSchema, factorySubmissionSchema, factoryBriefSchema, factoryFactsSchema, factoryAssemblySchema, factoryJudgementSchema, factoryFrameReviewSchema, type FactoryRun, type FactorySubmission } from "../core/factory-schema.js";
import { validateFactoryStage } from "../core/factory-rules.js";
import { BrandKitStore } from "./brand-kits.js";
import { ProjectStore } from "./project-store.js";
import { atomicWrite, fileLock, hashBytes, inside, jsonBytes, readJson, safeId } from "./files.js";
import { KitError } from "./errors.js";
import { prepareFactoryReviewEvidence } from "./factory-review.js";
import { inspectFactoryExport } from "./factory-export.js";
import { getExport, startExport } from "./jobs.js";
import { exportProjectArchive } from "./bundle.js";
import { ffmpegPath } from "./audio.js";
import { runProcess } from "./process.js";

const invalid = (message: string): never => { throw new KitError("INVALID_INPUT", message); };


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
  async create(request: string, id: string = randomUUID(), onboarding?: Pick<GuideProgress, "path" | "language">, brandKitId?: string) {
    const directory = await this.directory(id); await mkdir(directory, { recursive: true });
    return fileLock(path.join(directory, ".lock"), async () => {
      const file = await inside(directory, "run.json");
      try { await stat(file); throw new KitError("CONFLICT", "Factory run already exists.", 409); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      const brands = new BrandKitStore(this.projects);
      const preferred = brandKitId || (await brands.list()).filter(kit => kit.hasDefaults).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id;
      const brand = preferred ? await brands.get(preferred) : undefined;
      const now = new Date().toISOString(), run = factoryRunSchema.parse({ format: "v4v-factory-run", version: 1, id, request, revision: 1, iteration: 0, stage: "brief", status: "active", createdAt: now, updatedAt: now, records: [], repairReasons: [], ...(onboarding ? { onboarding: guideProgressSchema.parse(onboarding) } : {}), ...(brand ? { brandKitId: brand.id, productionDefaults: brand.defaults } : {}) });
      await atomicWrite(file, jsonBytes(run)); return run;
    });
  }
  async beginGuide(request: string, id: string, input: Pick<GuideProgress, "path" | "language">) {
    request = z.string().trim().min(1).max(10000).parse(request);
    const guide = guideProgressSchema.parse(input);
    try { return await this.create(request, id, guide); }
    catch (error) {
      if (!(error instanceof KitError && error.code === "CONFLICT")) throw error;
      const run = await this.load(id);
      if (run.request !== request || run.onboarding?.path !== guide.path || run.onboarding?.language !== guide.language) throw new KitError("CONFLICT", "This guide ID belongs to another request.", 409);
      return run;
    }
  }
  async get(id: string) {
    const run = await this.load(id), artifacts: Record<string, unknown> = {};
    for (const stage of FACTORY_STAGES) if (this.current(run, stage)) artifacts[stage] = await this.artifact(run, stage);
    return { run, artifacts, roles: FACTORY_ROLES, ...(run.onboarding ? { guide: guideProgressView(run), next_suggestions: guideProgressView(run)!.next_suggestions } : {}), ...(run.exportId ? { export: await getExport(this.projects, run.exportId) } : {}) };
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
    await validateFactoryStage(run, submission, {
      artifact: stage => this.artifact(run, stage), project: (id, revision) => this.projects.snapshot(id, revision),
      assembly: () => this.assembly(run), verifyEvidence: () => this.verifyEvidence(run),
      timelineHash: timeline => hashBytes(jsonBytes(timeline)), invalid,
    });
    if (submission.stage === "assembly") { run.evidence = undefined; run.exportId = undefined; }
  }
  async offerImprovements(id: string, revision: number, operationId: string, raw: unknown) {
    safeId(operationId); const proposals = improvementProposalsSchema.parse(raw), requestHash = hashBytes(jsonBytes(proposals));
    return this.locked(id, async run => {
      const guide = run.onboarding; if (!guide) return invalid("Start a guided run before recording improvement choices.");
      const replay = guide.offers.find(o => o.operationId === operationId);
      if (replay) { if (replay.requestHash !== requestHash) throw new KitError("CONFLICT", "This improvement operation has different content.", 409); return run; }
      this.expected(run, revision);
      if (guide.stoppedByUserAt || run.iteration >= 2 || run.status !== "active") return invalid("The guided improvement rounds have stopped. Deliver the reviewed result or explain the unresolved draft.");
      if (!["judgement", "release"].includes(run.stage)) return invalid("Inspect actual evidence and submit the frame critic's findings before offering improvements.");
      if (guide.offers.some(o => o.iteration === run.iteration)) return invalid("This round already has suggestions; record the choice or finish it first.");
      await this.assembly(run); await this.verifyEvidence(run);
      const review = factoryFrameReviewSchema.parse(await this.artifact(run, "frame-review"));
      if (proposals.some(p => p.findingIds.some(f => !review.findings.some(finding => finding.id === f)))) return invalid("Every suggestion must cite actual findings from this round's frame review.");
      guide.offers.push({ iteration: run.iteration, operationId, requestHash, timelineHash: run.evidence!.timelineHash, reviewHash: hashBytes(jsonBytes(review)), createdAt: new Date().toISOString(), suggestions: proposals });
      return this.save(run);
    });
  }
  async chooseImprovements(id: string, revision: number, chosenIds: string[], done = false) {
    z.array(z.string().min(1).max(100)).max(3).parse(chosenIds);
    if (new Set(chosenIds).size !== chosenIds.length || done && chosenIds.length) return invalid("Choose distinct suggestions or finish without a further improvement.");
    return this.locked(id, async run => {
      const guide = run.onboarding; if (!guide) return invalid("This is not a guided run.");
      const offer = guide.offers.find(o => o.iteration === run.iteration);
      if (done && guide.stoppedByUserAt || !done && offer?.chosenIds && JSON.stringify(offer.chosenIds) === JSON.stringify(chosenIds)) return run;
      this.expected(run, revision);
      if (done) { guide.stoppedByUserAt = new Date().toISOString(); return this.save(run); }
      if (guide.stoppedByUserAt || run.iteration >= 2 || !offer || !chosenIds.length || chosenIds.some(id => !offer.suggestions.some(s => s.id === id))) return invalid("Choose current suggestions before the three-round limit, or finish the guide.");
      if (offer.chosenIds) return invalid("This round already has a recorded choice.");
      offer.chosenIds = chosenIds; offer.chosenAt = new Date().toISOString(); return this.save(run);
    });
  }
  async metrics() {
    await this.projects.init(); const base = await inside(this.projects.root, "factory");
    let names: string[];
    try { names = (await readdir(base, { withFileTypes: true })).filter(e => e.isDirectory() && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(e.name)).map(e => e.name); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return guideCohortMetrics([]); throw error; }
    const runs: FactoryRun[] = [];
    for (const name of names) { try { runs.push(await this.load(name)); } catch (error) { if (!(error instanceof KitError && error.code === "NOT_FOUND")) throw error; } }
    return guideCohortMetrics(runs);
  }
  async prepareReview(id: string, revision: number, operationId: string) {
    safeId(operationId);
    return this.locked(id, async run => {
      if (run.evidence?.operationId === operationId) { await this.verifyEvidence(run); return run; }
      this.expected(run, revision); if (run.stage !== "frame-review" || run.status !== "active") invalid("Submit an assembly before preparing review frames.");
      const { assembly } = await this.assembly(run), directory = await this.directory(id), output = await inside(directory, `previews/${run.iteration}-${randomUUID()}`);
      const report = await prepareFactoryReviewEvidence(this.projects, assembly.projectId, assembly.revision, output);
      if (run.onboarding && !run.onboarding.firstPreviewAt) run.onboarding.firstPreviewAt = new Date().toISOString();
      const audio = report.audio ? { ...report.audio, file: path.relative(directory, report.audio.file) } : undefined;
      run.evidence = { iteration: run.iteration, operationId, projectId: assembly.projectId, revision: assembly.revision, timelineHash: report.timelineHash, frames: report.frames.map(frame => ({ time: frame.time, file: path.relative(directory, frame.path), sha256: frame.sha256 })), contactSheet: path.relative(directory, report.contactSheet), contactSheetSha256: report.contactSheetSha256, ...(audio ? { audio } : {}), checks: report.checks };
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
      this.expected(run, revision); if (run.status === "completed" || !canRepairFactoryStage(run.stage, restartStage)) invalid("Before assembly, restart at brief after saving the original brief. Other repair stages open after assembly.");
      if (run.exportId && ["queued", "rendering"].includes((await getExport(this.projects, run.exportId)).status)) invalid("Cancel or finish the current export before repairing.");
      if (run.onboarding?.stoppedByUserAt) invalid("The user finished this guided run. Do not start another improvement round.");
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
      const brief = factoryBriefSchema.parse(await this.artifact(run, "brief"));
      const probe = await inspectFactoryExport(output, project.timeline, brief.audio !== "silent");
      const directory = await this.directory(id), bundleFile = `release/project.v4v.zip`, coverFile = `release/cover.png`, reviewFile = `release/REVIEW.md`;
      const cover = run.evidence!.frames.find(frame => frame.time > 0) || run.evidence!.frames[0], coverBytes = await readFile(await inside(directory, cover.file)); if (hashBytes(coverBytes) !== cover.sha256) invalid("Cover evidence changed after review.");
      await atomicWrite(await inside(directory, bundleFile), await exportProjectArchive(this.projects, assembly.projectId, assembly.revision));
      await atomicWrite(await inside(directory, coverFile), coverBytes);
      const uk = factoryBriefSchema.parse(await this.artifact(run, "brief")).language === "uk";
      const report = uk
        ? `# Звіт про перевірку\n\nПроцес: ${run.id}; проєкт: ${assembly.projectId}; ревізія: ${assembly.revision}; цикли виправлень: ${run.iteration}/2.\n\nЕкспорт технічно перевірено: ${probe.duration} с, ${probe.width}×${probe.height}. SHA-256: ${job.report!.sha256}.\n\nТворчі та фактологічні рішення є записаними висновками рев'юера. Рев'юер: ${judge.reviewer}. Перегляд руху: ${judge.motionReviewed ? "підтверджено рев'юером" : "не підтверджено"}; прослуховування: ${judge.audioReviewed ? "підтверджено рев'юером" : "не підтверджено / тихий ролик"}.\n\n${judge.reviewEvidence}\n\n${judge.criteria.map(item => `- ${item.criterion}: ${item.passed ? "пройдено" : "не пройдено"}. ${item.evidence}`).join("\n")}\n\nПрийняті зауваження:\n${judge.acceptedWarnings.map(item => `- ${item.code}: ${item.reason}`).join("\n") || "Немає."}\n\nЦей локальний процес не виконував платних генерацій і не публікував відео.\n`
        : `# REVIEW\n\nRun: ${run.id}; project: ${assembly.projectId}; revision: ${assembly.revision}; repairs: ${run.iteration}/2.\n\nTechnical export verified: ${probe.duration}s, ${probe.width}×${probe.height}. SHA-256: ${job.report!.sha256}.\n\nCreative and factual decisions are reviewer-reported evidence. Reviewer: ${judge.reviewer}. Motion reviewed: ${judge.motionReviewed}; audio reviewed: ${judge.audioReviewed}.\n\n${judge.reviewEvidence}\n\n${judge.criteria.map(item => `- ${item.criterion}: ${item.passed ? "pass" : "fail"}. ${item.evidence}`).join("\n")}\n\nAccepted warnings:\n${judge.acceptedWarnings.map(item => `- ${item.code}: ${item.reason}`).join("\n") || "None."}\n\nThis local run made no paid generation calls and did not publish the film.\n`;
      await atomicWrite(await inside(directory, reviewFile), report);
      const brands = new BrandKitStore(this.projects), brandKit = await brands.save(assembly.projectId, assembly.revision, `brand-${hashBytes(id).slice(0, 32)}`);
      const brandKitFile = await inside(directory, "release/brand-kit.json"); await atomicWrite(brandKitFile, jsonBytes(brandKit));
      const artifact = { brandKitId: brandKit.id, brandKit: brandKitFile, output, exportId: job.export_id, report: job.report, decode: probe, bundle: path.join(directory, bundleFile), cover: path.join(directory, coverFile), review: path.join(directory, reviewFile) };
      await this.record(run, "release", artifact, randomUUID(), hashBytes(jsonBytes({ exportId: job.export_id, format }))); run.status = "completed"; if (run.onboarding && !run.onboarding.firstExportAt) run.onboarding.firstExportAt = job.updatedAt; return this.save(run);
    });
  }
}
