import { setTimeout as delay } from "node:timers/promises";
import { open, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { ProjectStore, renderSnapshotSchema } from "./project-store.js";
import { getExport, jobFile, writeJob } from "./jobs.js";
import { renderProject } from "./render.js";
import { errorResult } from "./errors.js";
import { fileLock, inside, readJson } from "./files.js";

const [root, id] = process.argv.slice(2);
if (!root || !id) throw new Error("Render worker requires a store root and export ID.");
const store = new ProjectStore(root), controller = new AbortController();
let job = await getExport(store, id), stage = "preparing", progress = 0, finished = false;
const file = await jobFile(store, id);
const run = async () => {
  job = await getExport(store, id); job.pid = process.pid; job.status = "rendering"; job.stage = stage; job.updatedAt = new Date().toISOString(); await writeJob(store, job);
  const monitor = (async () => {
    while (!finished) {
      await delay(500); if (finished) break;
      await fileLock(`${file}.lock`, async () => {
        const current = await getExport(store, id); if (current.cancelRequested) controller.abort();
        job = { ...current, pid: process.pid, stage, progress, updatedAt: new Date().toISOString() }; await writeJob(store, job);
      });
    }
  })();
  try {
    const snapshot = renderSnapshotSchema.parse(await readJson(await inside(await store.directory(job.project_id), `snapshots/${job.snapshotId}.json`)));
    const report = await renderProject(store, job.project_id, job.revision, job.output, { format: job.format, signal: controller.signal, snapshot, onProgress: event => { stage = event.stage; progress = event.progress; } });
    finished = true; await monitor;
    job.status = "completed"; job.stage = "completed"; job.progress = 1; job.report = report;
  } catch (error) {
    finished = true; await monitor.catch(() => undefined); job.status = controller.signal.aborted ? "cancelled" : "failed"; job.stage = job.status; job.error = errorResult(error).error;
  }
  job.updatedAt = new Date().toISOString(); await writeJob(store, job);
};
// A detached worker survives MCP disconnects. A single cross-process slot bounds resource use.
const slot = path.join(store.root, "jobs", ".render-slot");
let acquired = false;
try {
  while (!acquired) {
    await fileLock(`${file}.lock`, async () => { job = await getExport(store, id); job.pid = process.pid; job.updatedAt = new Date().toISOString(); await writeJob(store, job); });
    if (job.cancelRequested) { job.status = "cancelled"; job.stage = "cancelled"; await writeJob(store, job); break; }
    try { const handle = await open(slot, "wx", 0o600); await handle.writeFile(String(process.pid)); await handle.close(); acquired = true; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const pid = Number(await readFile(slot, "utf8"));
        if ((await stat(slot)).mtimeMs < Date.now() - 10000) {
          let alive = true; try { if (pid > 0) process.kill(pid, 0); else alive = false; } catch (error) { alive = (error as NodeJS.ErrnoException).code !== "ESRCH"; }
          if (!alive) await rm(slot, { force: true });
        }
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      await delay(500);
    }
  }
  if (acquired) await run();
} catch (error) { job.status = "failed"; job.error = errorResult(error).error; await writeJob(store, job); process.exitCode = 1; }
finally { if (acquired) await rm(slot, { force: true }); }
