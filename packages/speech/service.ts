import { spawn } from "node:child_process";
import { copyFile, mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { SPEECH_MODELS } from "./catalog.js";
import { compareTranscript, parseVoiceRequest, speechId, speechJobSchema, transcriptSchema, transcribeRequestSchema, type SpeechJob } from "./schema.js";
import { hashFile, speechEnvironment, speechModel, speechProcess, speechPython, verifySpeechModel } from "./runtime.js";
import { atomicWrite, fileLock, hashBytes, inside, jsonBytes, readJson } from "../local/files.js";
import { errorResult, KitError } from "../local/errors.js";
import { ProjectStore, assetSchema, type ResolvedAsset } from "../local/project-store.js";
import { packageRoot } from "../local/render-host.js";
import { probeMedia, SAFE_MEDIA_INPUT } from "../local/probe.js";
import { runProcess } from "../local/process.js";
import { applyEditorOperations } from "../core/operations.js";

export class SpeechService {
  constructor(public root: string) { this.root = path.resolve(root); }
  async directory(id: string) { speechId.parse(id); await mkdir(this.root, { recursive: true }); return inside(this.root, `speech/runs/${id}`); }
  async write(job: SpeechJob) { await atomicWrite(await inside(await this.directory(job.id), "job.json"), jsonBytes(speechJobSchema.parse(job))); }
  async get(id: string) {
    const directory = await this.directory(id);
    let job: SpeechJob;
    try { job = speechJobSchema.parse(await readJson(await inside(directory, "job.json"))); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Speech run not found.", 404); throw error; }
    if (job.id !== id) throw new KitError("INVALID_INPUT", "Speech run ID does not match its directory.");
    if (["queued", "running"].includes(job.status) && Date.now() - Date.parse(job.updatedAt) > 15000) {
      let alive = false; if (job.pid) try { process.kill(job.pid, 0); alive = true; } catch { /* interrupted */ }
      if (!alive) { job.status = "failed"; job.error = { code: "RENDER_FAILED", message: "The speech worker stopped. Start a new operation explicitly to retry." }; await this.write(job); }
    }
    return job;
  }
  async status() {
    const models = await Promise.all(SPEECH_MODELS.map(async model => { let installed = false; try { await verifySpeechModel(this.root, model.id); installed = true; } catch { /* optional */ } return { ...model, installed }; }));
    let runtime = false;
    try { const result = await speechProcess(speechPython(this.root), ["-c", "import importlib.metadata as m; print(m.version('piper-tts')+' '+m.version('faster-whisper'))"], { timeout: 15000 }); runtime = result.stdout.trim() === "1.8.0 1.2.1"; } catch { /* optional */ }
    const voices = runtime ? models.filter(m => m.engine === "piper" && m.installed).map(m => ({ model: m.id, name: m.name, language: m.languages[0] })) : [];
    return { runtime, models, voices, voice: voices.length > 0, transcription: runtime && models.some(m => m.engine === "faster-whisper" && m.installed), spendsCredits: false };
  }
  async voice(raw: unknown) { const input = parseVoiceRequest(raw); return this.start("voice", input); }
  async transcribe(raw: unknown, source: ResolvedAsset) { const input = transcribeRequestSchema.parse(raw); return this.start("transcribe", input, source); }
  private async start(kind: "voice" | "transcribe", input: ReturnType<typeof parseVoiceRequest> | z.infer<typeof transcribeRequestSchema>, source?: ResolvedAsset) {
    const id = input.operation_id, directory = await this.directory(id), requestHash = hashBytes(jsonBytes({ kind, input, source: source ? { sha256: source.asset.sha256, assetId: source.asset.id } : null }));
    const runs = await inside(this.root, "speech/runs"); await mkdir(runs, { recursive: true });
    return fileLock(path.join(runs, ".queue.lock"), async () => {
      try { const existing = await this.get(id); if (existing.requestHash !== requestHash) throw new KitError("CONFLICT", "Speech operation ID already refers to a different request.", 409); return existing; }
      catch (error) { if (!(error instanceof KitError && error.code === "NOT_FOUND") && (error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      let active = 0;
      for (const item of await readdir(runs, { withFileTypes: true })) if (item.isDirectory()) {
        try { if (["queued", "running"].includes((await this.get(item.name)).status)) active++; } catch { /* incomplete directory is not a running job */ }
      }
      if (active >= 2) throw new KitError("CONFLICT", "Two speech runs are already active. Wait for one to finish.", 409);
      await verifySpeechModel(this.root, input.model);
      await mkdir(directory, { recursive: true });
      if (source) {
        if (!source.asset.hasAudio || source.asset.duration <= 0 || source.asset.duration > 600 || source.asset.bytes > 100 * 1024 ** 2) throw new KitError("INVALID_INPUT", "Transcription requires actual audio, up to ten minutes and 100 MiB.");
        const target = await inside(directory, "input.media"); await copyFile(source.file, target);
        if ((await stat(target)).size !== source.asset.bytes || await hashFile(target) !== source.asset.sha256) throw new KitError("MISSING_ASSET", "Speech source changed or failed its hash check.");
      }
      await atomicWrite(await inside(directory, "request.json"), jsonBytes(input));
      const job: SpeechJob = { id, requestHash, kind, model: input.model, language: input.language, status: "queued", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...(source ? { source: { sha256: source.asset.sha256, duration: source.asset.duration, assetId: source.asset.id } } : {}) };
      await this.write(job);
      const env = { ...speechEnvironment(), V4V_SPEECH_PYTHON: speechPython(this.root), ...(process.env.V4V_FFMPEG ? { V4V_FFMPEG: process.env.V4V_FFMPEG } : {}), ...(process.env.V4V_FFPROBE ? { V4V_FFPROBE: process.env.V4V_FFPROBE } : {}) };
      const worker = spawn(process.execPath, [path.join(packageRoot, "dist/speech/worker.js"), this.root, id], { detached: true, stdio: "ignore", windowsHide: true, env });
      try { await new Promise<void>((resolve, reject) => { worker.once("spawn", resolve); worker.once("error", reject); }); }
      catch { job.status = "failed"; job.error = { code: "UNSUPPORTED_CAPABILITY", message: "Cannot start speech worker." }; await this.write(job); }
      worker.unref(); return job;
    });
  }
  async cancel(id: string) {
    const directory = await this.directory(id);
    return fileLock(path.join(directory, ".state.lock"), async () => { const job = await this.get(id); if (["queued", "running"].includes(job.status)) { job.cancelRequested = true; await this.write(job); } return job; });
  }
  async execute(id: string) {
    const directory = await this.directory(id), lock = path.join(directory, ".state.lock"), abort = new AbortController();
    const mutate = (change: (job: SpeechJob) => void) => fileLock(lock, async () => { const job = await this.get(id); change(job); job.updatedAt = new Date().toISOString(); await this.write(job); return job; });
    const job = await mutate(job => { if (job.status !== "queued") throw new KitError("CONFLICT", "Speech job was already claimed.", 409); job.pid = process.pid; job.status = "running"; });
    const timer = setInterval(() => { void this.get(id).then(state => { if (state.cancelRequested) abort.abort(); }).catch(() => abort.abort()); }, 300);
    try {
      if (job.cancelRequested) abort.abort();
      const model = speechModel(job.model), modelDir = await verifySpeechModel(this.root, job.model), input = await readJson(await inside(directory, "request.json"));
      const request = job.kind === "voice" ? parseVoiceRequest(input) : transcribeRequestSchema.parse(input);
      if (hashBytes(jsonBytes({ kind: job.kind, input: request, source: job.source ? { sha256: job.source.sha256, assetId: job.source.assetId } : null })) !== job.requestHash) throw new KitError("INVALID_INPUT", "Speech request changed after it was queued.");
      const output = await inside(directory, "voice.wav"), prepared = await inside(directory, "source.wav");
      if (job.kind === "transcribe") {
        const source = await inside(directory, "input.media");
        if (!job.source || await hashFile(source) !== job.source.sha256) throw new KitError("MISSING_ASSET", "Speech input failed integrity verification.");
        const probe = await probeMedia(source); if (!probe.hasAudio || probe.duration > 600) throw new KitError("INVALID_INPUT", "Speech source has no audio or is too long.");
        await runProcess(process.env.V4V_FFMPEG || "ffmpeg", ["-v", "error", ...SAFE_MEDIA_INPUT, "-i", source, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-y", prepared], { timeout: 60000, signal: abort.signal });
      }
      const config = { engine: model.engine, model: job.kind === "voice" ? path.join(modelDir, model.files[0].file) : modelDir, language: request.language, ...("text" in request ? { text: request.text, output } : { input: prepared }) };
      const configFile = await inside(directory, "inference.json"); await atomicWrite(configFile, jsonBytes(config));
      const result = await speechProcess(speechPython(this.root), [path.join(packageRoot, "dist/speech/infer.py"), configFile], { signal: abort.signal, timeout: 300000 });
      const warnings = [...new Set(result.stderr.split(/\r?\n/).filter(line => /warn|missing|error/i.test(line)).map(line => line.slice(0, 1000)))].slice(0, 50);
      let completed: NonNullable<SpeechJob["result"]>;
      if (job.kind === "voice") {
        const probe = await probeMedia(output), bytes = (await stat(output)).size;
        if (probe.kind !== "audio" || !probe.hasAudio || probe.duration > 600 || bytes > 100 * 1024 ** 2) throw new KitError("INVALID_INPUT", "Voice output has an unsupported duration or format.");
        completed = { file: "voice.wav", sha256: await hashFile(output), bytes, duration: probe.duration, warnings: [model.notice, ...warnings] };
      } else {
        const transcript = transcriptSchema.parse(JSON.parse(result.stdout)), duration = job.source!.duration;
        if (transcript.words.some(word => word.end > duration + .05) || transcript.words.some((word, i) => i > 0 && word.start < transcript.words[i - 1].start)) throw new KitError("INVALID_INPUT", "Transcription contains invalid source timestamps.");
        const file = await inside(directory, "transcript.json"); await atomicWrite(file, jsonBytes(transcript));
        completed = { file: "transcript.json", sha256: await hashFile(file), bytes: (await stat(file)).size, duration, warnings: [model.notice, ...warnings, ...transcript.warnings], transcript, ...("reference_text" in request && request.reference_text ? { comparison: compareTranscript(request.reference_text, transcript.text) } : {}) };
      }
      await mutate(job => { if (job.cancelRequested || abort.signal.aborted) { job.status = "cancelled"; } else { job.status = "completed"; job.result = completed; } });
    } catch (error) { await mutate(job => { job.status = abort.signal.aborted ? "cancelled" : "failed"; job.error = errorResult(error).error; }); }
    finally { clearInterval(timer); }
  }
  async audio(id: string): Promise<ResolvedAsset> {
    const job = await this.get(id); if (job.status !== "completed" || job.kind !== "voice" || !job.result) throw new KitError("CONFLICT", "Voice audio is not complete.", 409);
    const file = await inside(await this.directory(id), "voice.wav"); if ((await stat(file)).size !== job.result.bytes || await hashFile(file) !== job.result.sha256) throw new KitError("MISSING_ASSET", "Voice audio failed integrity verification.");
    const probe = await probeMedia(file);
    return { file, asset: assetSchema.parse({ id: `speech:${hashBytes(id).slice(0, 32)}`, name: `Voice ${id}.wav`, sha256: job.result.sha256, bytes: job.result.bytes, kind: "audio", mimeType: "audio/wav", duration: probe.duration, hasAudio: true, provenance: { source: `local-speech:${job.model}:${id}`, license: speechModel(job.model).license } }) };
  }
  async attach(store: ProjectStore, id: string, projectId: string, revision: number) {
    const media = await this.audio(id), project = await store.get(projectId);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed. Reload before importing the voice.", 409);
    const existing = project.assets.find(asset => asset.id === media.asset.id);
    if (existing?.sha256 === media.asset.sha256) return { project: store.view(project), assetId: existing.id };
    const updated = await store.updateResolved(projectId, revision, project.timeline, [media]);
    return { project: store.view(updated), assetId: media.asset.id };
  }
  async captions(store: ProjectStore, id: string, projectId: string, revision: number, sourceClipId: string) {
    const job = await this.get(id), project = await store.get(projectId), clip = project.timeline.clips.find(clip => clip.id === sourceClipId);
    if (job.status !== "completed" || !job.result?.transcript || !job.source) throw new KitError("CONFLICT", "Transcript is not complete.", 409);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed. Reload before adding captions.", 409);
    if (!clip?.assetId || !["video", "audio"].includes(clip.kind) || project.assets.find(asset => asset.id === clip.assetId)?.sha256 !== job.source.sha256) throw new KitError("CONFLICT", "The selected clip is not the transcribed source.", 409);
    if (!job.result.transcript.cues.length) throw new KitError("INVALID_INPUT", "No speech was detected. Import corrected captions or use a source with clear speech.");
    const timeline = applyEditorOperations(project.timeline, [{ type: "add_captions", cues: job.result.transcript.cues, sourceClipId }]);
    return store.view(await store.update(projectId, revision, timeline));
  }
}
