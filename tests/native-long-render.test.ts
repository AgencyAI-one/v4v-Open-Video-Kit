import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { renderProject } from "../packages/local/render.js";

// Real native path (Chromium → FFmpeg), deliberately small pixels, full frame count.
it.each([300, 1800, 3600])("renders all frames of a %i-second native MP4", async duration => {
  const directory = await mkdtemp(path.join(tmpdir(), "ovk-long-native-"));
  try {
    const store = new ProjectStore(path.join(directory, "store"));
    const project = await store.create({ ...emptyTimeline(), version: 2, width: 128, height: 128, fps: 24, clips: [
      clipSchema.parse({ id: "title", kind: "text", trackId: "titles", start: 0, duration, text: "Long render", fontSize: 16 }),
    ] });
    const report = await renderProject(store, project.id, project.revision, path.join(directory, "long.mp4"));
    expect(report.frames).toBe(duration * 24); expect(report.duration).toBeCloseTo(duration, 1);
    expect(report.bytes).toBeGreaterThan(1000); expect(report.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.parse(await readFile(`${report.output}.report.json`, "utf8")).frames).toBe(duration * 24);
    console.log("Native long render", { duration, frames: report.frames, elapsedMs: report.elapsedMs, bytes: report.bytes });
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 900000);
