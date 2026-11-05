import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ProjectStore } from "./project-store.js";
import { atomicWrite, fileLock, inside, jsonBytes, readJson, safeId } from "./files.js";
import { packageRoot } from "./render-host.js";
import { getHookBatch } from "./hook-variants.js";
import { KitError } from "./errors.js";

export const LOCAL_EXPORT_FORMATS = ["mp4", "webm", "mp3", "mp4-cover"] as const;
export type LocalExportFormat = typeof LOCAL_EXPORT_FORMATS[number];
export const jobSchema = z.object({ export_id: z.string(), project_id: z.string(), revision: z.number().int(), format: z.enum(LOCAL_EXPORT_FORMATS), status: z.enum(["queued", "rendering", "completed", "failed", "cancelled"]), stage: z.string(), progress: z.number(), createdAt: z.string(), updatedAt: z.string(), snapshotId: z.string(), output: z.string(), assetId: z.string().optional(), hookBatchId: z.string().optional(), warning: z.string().optional(), pid: z.number().optional(), cancelRequested: z.boolean().optional(), error: z.object({ code: z.string(), message: z.string() }).optional(), report: z.record(z.string(), z.unknown()).optional() }).strict();
export type ExportJob = z.infer<typeof jobSchema>;
export async function jobFile(store: ProjectStore, id: string) { await store.init(); return inside(store.root, `jobs/${safeId(id)}.json`); }
export async function writeJob(store: ProjectStore, job: ExportJob) { await atomicWrite(await jobFile(store, job.export_id), jsonBytes(jobSchema.parse(job))); }
export async function getExport(store: ProjectStore, id: string) {
  let job;
  try { job = jobSchema.parse(await readJson(await jobFile(store, id))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Export job not found.", 404); throw error; }
  if (["queued", "rendering"].includes(job.status) && Date.now() - Date.parse(job.updatedAt) > 10000) {
    let alive = false; if (job.pid) { try { process.kill(job.pid, 0); alive = true; } catch { /* worker ended */ } }
    if (!alive) { job.status = "failed"; job.stage = "interrupted"; job.error = { code: "RENDER_FAILED", message: "The render worker stopped. Explicitly retry the export to restart it." }; await writeJob(store, job); }
  }
  return job;
}
export async function startExport(store: ProjectStore, projectId: string, revision: number, format: LocalExportFormat = "mp4", retryFailed = false) {
  await store.init(); const jobsDir = await inside(store.root, "jobs"); await mkdir(jobsDir, { recursive: true });
  return fileLock(path.join(jobsDir, ".queue.lock"), async () => {
    for (const name of (await readdir(jobsDir)).filter(name => name.endsWith(".json"))) {
      const job = await getExport(store, name.slice(0, -5));
      if (!job.hookBatchId && job.project_id === projectId && job.revision === revision && job.format === format && (!retryFailed || !["failed", "cancelled"].includes(job.status))) return job;
    }
    const snapshot = await store.snapshot(projectId, revision), id = randomUUID();
    const output = await inside(await store.directory(projectId), `exports/${id}.${format === "mp4-cover" ? "mp4" : format}`);
    const job: ExportJob = { export_id: id, project_id: projectId, revision, format, status: "queued", stage: "queued", progress: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), snapshotId: snapshot.id, output };
    await writeJob(store, job);
    const worker = spawn(process.execPath, [path.join(packageRoot, "dist/local/render-worker.js"), store.root, id], { detached: true, stdio: "ignore", windowsHide: true });
    await new Promise<void>((resolve, reject) => { worker.once("spawn", resolve); worker.once("error", reject); });
    job.pid = worker.pid;
    // Worker owns all subsequent writes, including its PID; don't race a progress update.
    worker.unref(); return job;
  });
}
export async function cancelExport(store: ProjectStore, id: string) {
  const file = await jobFile(store, id);
  return fileLock(`${file}.lock`, async () => { const job = await getExport(store, id); if (["queued", "rendering"].includes(job.status)) { job.cancelRequested = true; await writeJob(store, job); } return job; });
}

export async function startHookExport(store: ProjectStore, batchId: string, retryFailed = false) {
  const batch = await getHookBatch(store, batchId);
  if (batch.variants.some(v => !v.snapshot)) throw new KitError("CONFLICT", "Finish building the hook batch first.", 409);
  const jobsDir = await inside(store.root, "jobs"); await mkdir(jobsDir, { recursive: true });
  return fileLock(path.join(jobsDir, ".queue.lock"), async () => {
    for (const name of (await readdir(jobsDir)).filter(name => name.endsWith(".json"))) {
      const job = await getExport(store, name.slice(0, -5));
      if (job.hookBatchId === batchId && (!retryFailed || !["failed", "cancelled"].includes(job.status))) return job;
    }
    const id = randomUUID(), directory = await inside(await store.directory(batch.source.projectId), `exports/hooks-${id}`);
    const job: ExportJob = { export_id: id, project_id: batch.source.projectId, revision: batch.source.revision, snapshotId: batch.source.id, hookBatchId: batchId,
      format: "mp4", status: "queued", stage: "queued", progress: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), output: path.join(directory, "variant-1.mp4") };
    await writeJob(store, job);
    const worker = spawn(process.execPath, [path.join(packageRoot, "dist/local/render-worker.js"), store.root, id], { detached: true, stdio: "ignore", windowsHide: true });
    await new Promise<void>((resolve, reject) => { worker.once("spawn", resolve); worker.once("error", reject); });
    job.pid = worker.pid; worker.unref(); return job;
  });
}
