import { z } from "zod";
import { ProjectStore, assetSchema, type DiskProject } from "../local/project-store.js";
import { atomicWrite, fileLock, hashBytes, inside, jsonBytes, readJson } from "../local/files.js";
import { probeMedia } from "../local/probe.js";
import { KitError } from "../local/errors.js";
import { applyEditorOperations } from "../core/operations.js";
import { V4VCloudClient } from "./client.js";
import { cloudOperationId, cloudResultSchema, cloudTaskId, shotSubmissionSchema, type ShotSubmission, type CloudTask } from "./schema.js";

const attemptSchema = z.object({
  version: z.literal(1), origin: z.string().url(), requestHash: z.string(), submission: shotSubmissionSchema,
  createdAt: z.string().datetime(), taskId: cloudTaskId.optional(), status: z.enum(["submitting", "queued", "processing", "completed", "failed", "cancelled"]),
  lastPollAt: z.number().nonnegative().optional(), creditsUsed: z.number().nonnegative().optional(), creditsReserved: z.number().nonnegative().optional(),
  results: z.array(z.object({ fileId: z.string(), type: z.string(), size: z.number().optional() }).strict()).optional(),
  error: z.object({ message: z.string(), remoteCode: z.string().optional() }).strict().optional(),
  resolved: z.object({ fileId: z.string(), assetId: z.string(), sha256: z.string(), revision: z.number().int().positive() }).strict().optional(),
}).strict();
type Attempt = z.infer<typeof attemptSchema>;
const canonical = (value: unknown): string => Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(value);
/** A durable local receipt for a paid attempt, separate from portable timeline data. */
export class CloudAttempts {
  constructor(readonly store: ProjectStore, readonly client: V4VCloudClient) {}
  async forProject(projectId: string) {
    const project = await this.store.get(projectId), results = [];
    for (const clip of project.timeline.clips.filter(clip => clip.kind === "shot")) {
      const claim = await inside(this.store.root, `cloud/shots/${hashBytes(`${project.id}:${clip.id}`)}.json`);
      let operationId: string;
      try { operationId = z.object({ operationId: cloudOperationId }).strict().parse(await readJson(claim)).operationId; }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
      const attempt = await this.read(operationId);
      if (attempt.submission.project_id !== project.id || attempt.submission.clip_id !== clip.id) throw new KitError("CONFLICT", "The stored shot receipt does not match this project.", 409);
      results.push(this.view(attempt));
    }
    return results;
  }
  /** Explicit recovery only: reuse the exact intent saved before the first paid HTTP call. */
  async retry(id: string) { return this.submit((await this.read(id)).submission); }
  private async file(id: string) { await this.store.init(); return inside(this.store.root, `cloud/attempts/${cloudOperationId.parse(id)}.json`); }
  private async read(id: string) {
    const result = attemptSchema.parse(await readJson(await this.file(id), 2 * 1024 ** 2));
    if (result.origin !== this.client.origin || result.submission.operation_id !== id) throw new KitError("CONFLICT", "This attempt belongs to another Cloud origin or operation.", 409);
    return result;
  }
  private async write(attempt: Attempt) { await atomicWrite(await this.file(attempt.submission.operation_id), jsonBytes(attemptSchema.parse(attempt))); }
  private view(attempt: Attempt) {
    const { submission, ...data } = attempt;
    return { ...data, projectId: submission.project_id, clipId: submission.clip_id, operationId: submission.operation_id, budgetId: submission.budget_id, maxCredits: submission.max_credits, approvedModel: submission.request.model, approvedPrompt: String(submission.request.input.prompt || ""),
      nextAction: attempt.status === "submitting" ? "Retry exactly the same submission and operation ID; the remote response was not confirmed." : attempt.status === "failed" || attempt.status === "cancelled" ? "Report the terminal result and creditsUsed. A replacement needs a separately approved paid attempt." : attempt.status === "completed" ? "Resolve a selected actual result into the latest project revision." : "Poll this attempt at least five seconds apart." };
  }
  private shot(project: DiskProject, clipId: string) {
    const clip = project.timeline.clips.find(c => c.id === clipId);
    if (!clip?.shot || clip.kind !== "shot") throw new KitError("INVALID_INPUT", "Choose a saved shot placeholder.");
    if (project.timeline.tracks.find(t => t.id === clip.trackId)?.locked) throw new KitError("INVALID_INPUT", "Unlock the shot's track first.");
    return clip;
  }
  async submit(raw: ShotSubmission) {
    const submission = shotSubmissionSchema.parse(raw), file = await this.file(submission.operation_id), requestHash = hashBytes(canonical(submission));
    const claim = await inside(this.store.root, `cloud/shots/${hashBytes(`${submission.project_id}:${submission.clip_id}`)}.json`);
    return fileLock(`${claim}.lock`, () => fileLock(`${file}.lock`, async () => {
      let attempt: Attempt | undefined;
      try { attempt = await this.read(submission.operation_id); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      if (attempt && attempt.requestHash !== requestHash) throw new KitError("CONFLICT", "This operation ID was used for another shot request. Preserve it for exact retries.", 409);
      if (attempt?.taskId) return this.view(attempt);
      let previous: { operationId: string } | undefined;
      try { previous = z.object({ operationId: cloudOperationId }).strict().parse(await readJson(claim)); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      if (previous && previous.operationId !== submission.operation_id) {
        let active: Attempt;
        try { active = await this.read(previous.operationId); }
        catch { throw new KitError("CONFLICT", `Restore/read the recorded receipt ${previous.operationId} before a replacement. Its remote outcome is unknown.`, 409); }
        if (!["failed", "cancelled"].includes(active.status)) throw new KitError("CONFLICT", `This shot already has attempt ${previous.operationId}. Recover/read that receipt before a separately approved replacement.`, 409);
      }
      if (!attempt) {
        const project = await this.store.get(submission.project_id);
        if (project.revision !== submission.revision) throw new KitError("CONFLICT", "Read the latest project before requesting generation.", 409);
        const clip = this.shot(project, submission.clip_id);
        if (!["planned", "failed"].includes(clip.shot!.status)) throw new KitError("CONFLICT", "This shot already has an active or completed attempt. Read it before starting another.", 409);
        if (submission.request.input.prompt !== clip.shot!.prompt) throw new KitError("INVALID_INPUT", "Use input.prompt equal to the saved shot prompt, so the approved content stays reviewable.");
        if (clip.shot!.model && submission.request.model !== clip.shot!.model) throw new KitError("INVALID_INPUT", "The request must use the shot's selected model.");
        attempt = { version: 1, origin: this.client.origin, requestHash, submission, createdAt: new Date().toISOString(), status: "submitting" };
        // Intent is durable before the network call. A lost response can only retry this key.
        await this.write(attempt);
      }
      await atomicWrite(claim, jsonBytes({ operationId: submission.operation_id }));
      let task: CloudTask;
      try { task = await this.client.generate(submission.request, { budgetId: submission.budget_id, maxCredits: submission.max_credits, quoteToken: submission.quote_token, operationId: `kit-${submission.operation_id}` }); }
      catch (error) {
        const details = error instanceof KitError ? error.details as { remoteCode?: string; taskId?: string; creditsUsed?: number } | undefined : undefined;
        attempt.error = { message: error instanceof Error ? error.message : "Cloud request failed.", remoteCode: details?.remoteCode };
        if (details?.taskId && details.creditsUsed !== undefined) { attempt.taskId = details.taskId; attempt.creditsUsed = details.creditsUsed; attempt.status = "failed"; }
        else if (["QUOTE_INVALID", "QUOTE_EXPIRED", "BUDGET_NOT_FOUND", "BUDGET_CLOSED", "BUDGET_EXCEEDED", "BUDGET_UNSUPPORTED", "INVALID_INPUT", "INSUFFICIENT_CREDITS"].includes(details?.remoteCode || "")) { attempt.status = "failed"; attempt.creditsUsed = 0; }
        await this.write(attempt); throw error;
      }
      attempt.taskId = task.task_id; this.recordTask(attempt, task); await this.write(attempt);
      let timelineApplied = false;
      try {
        const project = await this.store.get(submission.project_id), clip = this.shot(project, submission.clip_id);
        if (project.revision === submission.revision && clip.shot!.prompt === submission.request.input.prompt) {
          await this.store.edit(project.id, project.revision, [{ type: "update_clip", clipId: clip.id, changes: { shot: { ...clip.shot, resultAssetId: undefined, status: task.status === "failed" || task.status === "cancelled" ? "failed" : "queued", taskId: task.task_id, model: submission.request.model } } }]); timelineApplied = true;
        }
      } catch { /* The confirmed task receipt survives a concurrent local edit/deletion. */ }
      return { ...this.view(attempt), timelineApplied, ...(!timelineApplied ? { note: "The local project changed; read its revision and resolve this saved task without generating again." } : {}) };
    }));
  }
  private recordTask(attempt: Attempt, task: CloudTask) {
    if (attempt.taskId !== task.task_id || task.budget_id !== attempt.submission.budget_id || task.hard_credit_ceiling !== true) throw new KitError("CLOUD_ERROR", "Cloud task identity or budget does not match the recorded attempt.");
    attempt.status = task.status; attempt.creditsUsed = task.credits_used; attempt.creditsReserved = task.credits_reserved;
    attempt.results = (task.results || []).flatMap(raw => { const parsed = cloudResultSchema.safeParse(raw); return parsed.success ? [{ fileId: parsed.data.file_id, type: parsed.data.type, size: parsed.data.size }] : []; });
    attempt.error = task.error ? { message: typeof task.error.message === "string" ? task.error.message.slice(0, 2000) : "Cloud generation failed.", remoteCode: typeof task.error.code === "string" ? task.error.code.slice(0, 100) : undefined } : undefined;
  }
  private async poll(attempt: Attempt) {
    if (!attempt.taskId) throw new KitError("CONFLICT", "The submission response is unknown. Retry the original operation to recover its task ID.", 409);
    const remaining = 5000 - (Date.now() - (attempt.lastPollAt || 0));
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
    attempt.lastPollAt = Date.now(); await this.write(attempt);
    const task = await this.client.task(attempt.taskId); this.recordTask(attempt, task); await this.write(attempt); return task;
  }
  private async syncFailure(attempt: Attempt) {
    if (!["failed", "cancelled"].includes(attempt.status) || !attempt.taskId) return;
    try {
      const p = await this.store.get(attempt.submission.project_id), clip = this.shot(p, attempt.submission.clip_id);
      if (clip.shot!.status === "queued" && clip.shot!.taskId === attempt.taskId && clip.shot!.prompt === attempt.submission.request.input.prompt)
        await this.store.edit(p.id, p.revision, [{ type: "update_clip", clipId: clip.id, changes: { shot: { ...clip.shot, status: "failed" } } }]);
    } catch { /* Do not overwrite a locked, removed or concurrently edited shot. */ }
  }
  async get(id: string, refresh = true) {
    const file = await this.file(id);
    return fileLock(`${file}.lock`, async () => {
      const attempt = await this.read(id);
      if (refresh && attempt.taskId && Date.now() - (attempt.lastPollAt || 0) >= 5000) await this.poll(attempt);
      if (refresh) await this.syncFailure(attempt);
      return { ...this.view(attempt), retryAfterSeconds: Math.max(0, Math.ceil((5000 - (Date.now() - (attempt.lastPollAt || 0))) / 1000)) };
    });
  }
  async resolve(id: string, revision: number, fileId?: string) {
    const file = await this.file(id);
    return fileLock(`${file}.lock`, async () => {
      const attempt = await this.read(id), project = await this.store.get(attempt.submission.project_id), clip = this.shot(project, attempt.submission.clip_id);
      if (project.revision !== revision) throw new KitError("CONFLICT", "Read the latest revision before resolving the shot.", 409);
      if (attempt.resolved && clip.shot!.resultAssetId === attempt.resolved.assetId && (!fileId || fileId === attempt.resolved.fileId)) return { attempt: this.view(attempt), project: this.store.view(project) };
      if (clip.shot!.prompt !== attempt.submission.request.input.prompt || clip.shot!.taskId && clip.shot!.taskId !== attempt.taskId) throw new KitError("CONFLICT", "The shot's prompt or selected attempt changed. Keep the recorded result and resolve the intended shot explicitly.", 409);
      const task = await this.poll(attempt);
      if (task.status !== "completed") throw new KitError("CONFLICT", `The recorded task is ${task.status}; no completed source can be attached.`, 409);
      const candidates = (task.results || []).flatMap(value => { const result = cloudResultSchema.safeParse(value); return result.success && result.data.type !== "audio" ? [result.data] : []; });
      if (!fileId && candidates.length !== 1) throw new KitError("INVALID_INPUT", "Select one generated image/video file_id from the attempt results.");
      const result = fileId ? candidates.find(r => r.file_id === fileId) : candidates[0];
      if (!result) throw new KitError("INVALID_INPUT", "The selected file is not an image/video result of this task.");
      const cache = await inside(this.store.root, `cloud/results/${result.file_id}`);
      const bytes = await this.client.download(result); await atomicWrite(cache, bytes);
      const actual = await probeMedia(cache);
      if (actual.kind !== result.type) throw new KitError("INVALID_INPUT", "The downloaded source type does not match the Cloud result.");
      if (actual.kind === "video" && clip.trimStart + clip.duration * clip.speed > actual.duration + 1 / project.timeline.fps) throw new KitError("INVALID_INPUT", "Generated footage is shorter than the shot. Adjust duration/trim explicitly before resolving; the downloaded result is preserved.");
      const { codec: _codec, fps: _fps, ...media } = actual;
      const sha256 = hashBytes(bytes), asset = assetSchema.parse({ id: `cloud-${result.file_id}`, name: `Generated ${result.type} · ${attempt.submission.operation_id}`, ...media, sha256, bytes: bytes.length, provenance: { source: `${this.client.origin}/api/v1/tasks/${attempt.taskId}`, license: "Generated output; review applicable model/provider terms before publication." } });
      if (clip.shot!.status === "completed" && clip.shot!.resultAssetId === asset.id && project.assets.some(a => a.id === asset.id && a.sha256 === sha256)) {
        // Recover an interrupted receipt write after the atomic project save succeeded.
        await this.store.assetPath(project, asset.id, true);
        attempt.resolved = { fileId: result.file_id, assetId: asset.id, sha256, revision }; await this.write(attempt);
        return { attempt: this.view(attempt), project: this.store.view(project) };
      }
      const timeline = applyEditorOperations(project.timeline, [{ type: "update_clip", clipId: clip.id, changes: { shot: { ...clip.shot, status: "completed", taskId: attempt.taskId, resultAssetId: asset.id, model: attempt.submission.request.model, provenance: `V4V ${attempt.taskId}; source SHA-256 ${sha256}` } } }]);
      // Asset bytes and the shot reference become visible in the same project revision.
      const saved = await this.store.updateResolved(project.id, revision, timeline, [{ asset, file: cache }]);
      attempt.resolved = { fileId: result.file_id, assetId: asset.id, sha256, revision: saved.revision }; await this.write(attempt);
      return { attempt: this.view(attempt), project: this.store.view(saved) };
    });
  }
}
