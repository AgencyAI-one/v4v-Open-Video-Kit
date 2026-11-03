import os from "node:os";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { demoTimeline, clipSchema, ENGINE_VERSION } from "../dist/core/index.js";
import { ProjectStore, renderProject, capturePublicPage, CAPTURE_BROWSER_ARGS } from "../dist/local/index.js";
import { runProcess } from "../dist/local/process.js";

const { values } = parseArgs({ options: { output: { type: "string", default: ".cache/benchmark" }, sizes: { type: "string", default: "540,1080" } } });
const widths = values.sizes.split(",").map(Number);
if (widths.some(width => ![540, 1080].includes(width))) throw new Error("Benchmark sizes are 540 and 1080.");
const directory = path.resolve(values.output); await mkdir(directory, { recursive: true });
const runId = randomUUID(), store = new ProjectStore(path.join(directory, "workspace"));
const capture = await capturePublicPage("https://misto.example.test/", path.join(directory, `sources-${runId}`), { viewport: { width: 1280, height: 800 }, settleMs: 0, maxImages: 0 }, {
  // Original controlled fixture, never remote code. Requests cannot leave this function.
  browser: () => chromium.launch({ headless: true, args: [...CAPTURE_BROWSER_ARGS, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] }),
  request: async url => ({ url, status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: Buffer.from('<html lang="uk"><title>Місто Нотаток</title><body style="margin:0;background:#f4eedf;color:#27221e;font:24px Arial"><header style="padding:28px 48px;border-bottom:1px solid #c5bdaa;font-weight:bold">Місто Нотаток</header><main style="padding:40px 48px"><p style="color:#b73531">МОЇ ІДЕЇ</p><h1 style="font-size:54px">Зберіть думки в історію</h1><section style="display:flex;gap:24px"><article style="background:#fff;padding:28px;width:30%"><h2>Нова нотатка</h2><p>Почніть із головного.</p></article><article style="background:#fff;padding:28px;width:30%"><h2>План історії</h2><p>Знайдіть послідовність.</p></article><article style="background:#fff;padding:28px;width:30%"><h2>Наступний крок</h2><p>Поділіться результатом.</p></article></section><p>Вигаданий продукт · авторський benchmark</p></main></body></html>') }),
});
const audio = path.join(directory, `signal-${runId}.wav`);
await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=35", "-ac", "2", audio]);
const results = [];
for (const width of widths) {
  let timeline = demoTimeline({ styleId: "paper-notes" }); timeline.width = width; timeline.height = Math.round(width * 16 / 9);
  for (const clip of timeline.clips) {
    const id = { title: "type-poster", list: "feature-columns", browser: "browser-stage" }[clip.motion?.blockId];
    if (id) clip.motion.htmlPackageId = id;
  }
  let project = await store.create(timeline, `benchmark-${width}-${runId}`);
  for (const [id, file] of [["screen", path.join(capture.directory, "screen.png")], ["signal", audio]]) project = (await store.addAsset(project.id, project.revision, file, { id, name: id, provenance: { source: "Original technical benchmark fixture", license: "Apache-2.0" } })).project;
  timeline.clips.find(clip => clip.motion?.blockId === "browser").motion.mediaAssetId = "screen";
  timeline.clips.push(clipSchema.parse({ id: "technical-audio", kind: "audio", trackId: "music", start: 0, duration: 35, assetId: "signal", volume: .3 }));
  project = await store.update(project.id, project.revision, timeline);
  const report = await renderProject(store, project.id, project.revision, path.join(directory, `mixed-${width}-${runId}.mp4`));
  const targetMs = width === 540 ? 20000 : 60000;
  results.push({ ...report, targetMs, meetsTimeTarget: report.elapsedMs <= targetMs });
  process.stdout.write(JSON.stringify({ width, elapsedMs: report.elapsedMs, composition: report.composition, targetMs, meetsTimeTarget: report.elapsedMs <= targetMs }) + "\n");
}
const report = { engineVersion: ENGINE_VERSION, measuredAt: new Date().toISOString(), platform: os.platform(), arch: os.arch(), cpu: os.cpus()[0]?.model, cpuCount: os.cpus().length, memoryGiB: os.totalmem() / 1024 ** 3, fixture: "35 s, 9:16, 30 fps, three HTML and four native scenes, original product screen, stereo test tone. No speech-quality claim.", setupExcluded: "Dependencies, source capture, media probing and project creation are outside render elapsedMs.", results };
await writeFile(path.join(directory, "benchmark.json"), JSON.stringify(report, null, 2) + "\n");
