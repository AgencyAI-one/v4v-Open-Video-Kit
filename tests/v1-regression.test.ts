import { it, expect } from "vitest";
import { build } from "esbuild";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { clipSchema, emptyTimeline, timelineSchema } from "../packages/core/schema.js";
import { textPreset } from "../packages/core/text-style.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { hashBytes } from "../packages/local/files.js";
import type {} from "./fixtures/v1-render.js";

it("matches the pre-extraction V4V v1 compositor pixel for pixel", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-v1-")), store = new ProjectStore(directory);
  try {
    const baseline = await build({ entryPoints: ["tests/fixtures/v1-render.ts"], bundle: true, write: false, format: "iife", target: "chrome120", alias: { os: "./packages/renderer/browser-os.ts" } });
    const bundle = await readFile("dist/browser/renderer.js", "utf8") + "\n" + baseline.outputFiles[0].text;
    const timeline = timelineSchema.parse({ ...emptyTimeline(), width: 320, height: 320, clips: [
      clipSchema.parse({ id: "title", trackId: "titles", kind: "text", start: 0, duration: 3, text: "Справжня історія", fontSize: 30, x: 0.07, y: 0.12, width: 0.86, height: 0.3, rotation: 7, opacity: 0.72, ...textPreset("title-magazine") }),
      clipSchema.parse({ id: "caption", trackId: "titles", kind: "text", start: 0.5, duration: 2, text: "Слово за словом", fontSize: 36, x: 0.05, y: 0.55, width: 0.9, height: 0.3, ...textPreset("word-pop"), wordTimings: [{ text: "Слово", start: 0, end: 0.5 }, { text: "за", start: 0.5, end: 0.8 }, { text: "словом", start: 0.8, end: 1.7 }] }),
    ] });
    const project = await store.create(timeline), session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      await session.page.route("**/renderer.js", route => route.fulfill({ contentType: "text/javascript", body: bundle }));
      await session.page.reload();
      await session.page.evaluate(t => window.__v4vKit.prepare(t, []), timeline);
      for (const time of [0, 0.51, 0.8, 1.2, 1.8, 2.7]) {
        const legacy = Buffer.from(await session.page.evaluate(({ timeline, time }) => window.__drawLegacy(timeline, [], time), { timeline, time }), "base64");
        expect(hashBytes(await session.frame(time)), `frame at ${time}s`).toBe(hashBytes(legacy));
      }
    } finally { await session.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 60000);
