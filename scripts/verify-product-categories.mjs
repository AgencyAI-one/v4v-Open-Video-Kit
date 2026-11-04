// Original fictional product-ad fixtures for plan §9. No provider calls or bought media.
// Run prepare, inspect the real contact sheets, then render and review actual outputs.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { ASPECTS, ENGINE_VERSION, applyEditorOperations, applyTemplateSceneLayout, clipSchema, emptyTimeline, timelineSchema } from "../dist/core/index.js";
import { ProjectStore, hashBytes, inspectProjectText, snapshotProject, renderProject, exportProjectArchive, importProjectArchive } from "../dist/local/index.js";
import { runProcess } from "../dist/local/process.js";

const { values } = parseArgs({ options: { output: { type: "string", default: ".cache/product-categories-028" }, stage: { type: "string", default: "prepare" } } });
assert(["prepare", "render"].includes(values.stage), "Use --stage prepare or --stage render.");
const directory = path.resolve(values.output), fixtures = fileURLToPath(new URL("./fixtures/product-categories/", import.meta.url));
const cases = JSON.parse(await readFile(path.join(fixtures, "cases.json"), "utf8"));
assert.equal(new Set(cases.map(c => c.category)).size, 3);
const store = new ProjectStore(path.join(directory, "workspace"));
const save = async (file, data) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(data, null, 2) + "\n"); };
const exists = async file => { try { await stat(file); return true; } catch (error) { if (error.code === "ENOENT") return false; throw error; } };
const sequenceTimes = [0, .2, .5, 1.5, 3.5, 4.35, 4.5, 4.65, 6, 8.85, 9, 9.15, 10.5, 13.35, 13.5, 13.65, 15, 17.8];

if (values.stage === "prepare") {
  assert(!await exists(path.join(directory, "prepared.json")), "Use a new output directory to preserve prior evidence.");
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, deviceScaleFactor: 1 });
    await page.route("**/*", route => route.abort());
    const results = [];
    for (const item of cases) {
      const output = path.join(directory, item.id); await mkdir(output, { recursive: true });
      const source = await readFile(path.join(fixtures, `${item.id}.svg`), "utf8"), sources = [];
      for (const role of ["hero", "detail"]) {
        const svg = source.replace('viewBox="0 0 1200 1000"', `viewBox="${item[`${role}ViewBox`]}"`);
        await writeFile(path.join(output, `${role}.svg`), svg);
        await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
        await page.screenshot({ path: path.join(output, `${role}.png`), omitBackground: true });
        sources.push({ id: role, file: `${role}.png`, sha256: hashBytes(await readFile(path.join(output, `${role}.png`))), source: `${item.id}.svg`, svgSha256: hashBytes(Buffer.from(svg)), license: "Apache-2.0", provenance: "Original authored vector illustration of a fictional concept, rasterized by Chromium. Not a photograph or an AI-provider output." });
      }
      let project = await store.create(emptyTimeline(), item.id);
      for (const source of sources) project = (await store.addAsset(project.id, project.revision, path.join(output, source.file), { id: source.id, name: `${item.brand} · ${source.id}`, provenance: { source: `Original product-category fixture: ${item.id}/${source.source}`, license: "Apache-2.0" } })).project;
      const [width, height] = ASPECTS[item.aspect];
      let timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, title: `${item.brand} · ${item.categoryUk}`, width, height, fps: 30,
        clips: item.scenes.map(({ asset, blockId, ...props }, index) => clipSchema.parse({ id: `scene-${index + 1}`, trackId: "visual", kind: "motion", name: props.title.replaceAll("\n", " "), start: index * 4.5, duration: 4.5,
          motion: { blockId, mediaAssetId: asset, seed: 41 + index, props: { ...props, label: `${item.brand} · ВИГАДАНИЙ КОНЦЕПТ` } } })),
        transitions: item.scenes.slice(1).map((_, i) => ({ id: `cut-${i + 1}`, fromClipId: `scene-${i + 1}`, toClipId: `scene-${i + 2}`, kind: "dissolve", duration: .3 })) });
      timeline = applyEditorOperations(timeline, [{ type: "apply_style", styleId: item.styleId }]);
      timeline.brand = { name: item.brand, background: item.background, foreground: item.foreground, accent: item.accent, font: item.font };
      timeline = applyTemplateSceneLayout(timeline, item.aspect);
      project = await store.update(project.id, project.revision, timeline);
      await save(path.join(output, "brief.json"), { category: item.category, brand: item.brand, product: item.product, fictional: true, audience: "Concept-ad technical acceptance", goal: "A visible product, a supported design detail and one restrained CTA", duration: 18, aspect: item.aspect, style: item.styleId, audio: "Intentionally silent; no speech or music acceptance is claimed." });
      await save(path.join(output, "facts.json"), { fictional: true, verifiedRealProduct: false, sources, claims: item.claims, limits: "Only authored design observations are asserted. No real availability, price, performance, material, health or certification claims." });
      await save(path.join(output, "timeline.json"), project.timeline);
      const measured = await inspectProjectText(store, project.id, project.revision);
      await save(path.join(output, "text-layout.json"), measured);
      const actionable = measured.issues.filter(i => i.code !== "TEXT_CONTRAST_REVIEW");
      assert.deepEqual(actionable, [], `${item.id}: text layout requires repair before render`);
      const frames = await snapshotProject(store, project.id, project.revision, path.join(output, "preview"), { times: [1.5, 6, 10.5, 15] });
      results.push({ id: project.id, revision: project.revision, category: item.category, width, height, frames, layout: { issues: measured.issues, coverage: measured.coverage }, sources });
      console.log(JSON.stringify({ id: item.id, stage: "prepared", width, height, contactSheet: frames.contactSheet }));
    }
    await save(path.join(directory, "prepared.json"), { engineVersion: ENGINE_VERSION, fixturesSha256: hashBytes(await readFile(path.join(fixtures, "cases.json"))), cases: results, visualReview: "Pending actual frame inspection; prepare does not approve content." });
  } finally { await browser.close(); }
} else {
  const prepared = JSON.parse(await readFile(path.join(directory, "prepared.json"), "utf8"));
  assert.equal(prepared.engineVersion, ENGINE_VERSION);
  assert.equal(prepared.fixturesSha256, hashBytes(await readFile(path.join(fixtures, "cases.json"))), "The authored cases changed; prepare a new evidence directory.");
  const results = [];
  for (const item of prepared.cases) {
    const output = path.join(directory, item.id), file = path.join(output, "video.mp4");
    assert(!await exists(file), "Do not overwrite a prior render; use a separate evidence directory.");
    const project = await store.get(item.id); assert.equal(project.revision, item.revision);
    const report = await renderProject(store, project.id, project.revision, file);
    assert.equal(report.hasAudio, false); assert.equal(report.frames, 540); assert.equal(report.duration, 18);
    await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", file, "-f", "null", "-"], { timeout: 120000 });
    const probe = JSON.parse((await runProcess("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=width,height,nb_read_frames,avg_frame_rate", "-of", "json", file])).stdout).streams[0];
    assert.equal(Number(probe.nb_read_frames), 540); assert.equal(probe.width, item.width); assert.equal(probe.height, item.height);
    const bundle = await exportProjectArchive(store, project.id), zip = path.join(output, "project.v4v.zip");
    await writeFile(zip, bundle);
    const importedStore = new ProjectStore(path.join(output, "roundtrip"));
    const imported = await importProjectArchive(importedStore, bundle, `${item.id}-copy`);
    assert.deepEqual(imported.timeline, project.timeline); assert.deepEqual(imported.assets.map(a => a.sha256), project.assets.map(a => a.sha256));
    const sequence = await snapshotProject(store, project.id, project.revision, path.join(output, "sequence"), { times: sequenceTimes });
    const decodedSheet = path.join(output, "decoded-sequence.png");
    await runProcess("ffmpeg", ["-v", "error", "-i", file, "-vf", "fps=2,scale=256:-1,tile=6x6:nb_frames=36:padding=8:margin=8:color=0x15171b", "-frames:v", "1", "-threads", "1", decodedSheet], { timeout: 120000 });
    const decodedScenes = [];
    for (const [index, frame] of [45, 180, 315, 450].entries()) {
      const image = path.join(output, `decoded-scene-${index + 1}.png`);
      await runProcess("ffmpeg", ["-v", "error", "-i", file, "-vf", `select=eq(n\\,${frame})`, "-frames:v", "1", "-threads", "1", image], { timeout: 120000 });
      decodedScenes.push({ frame, time: frame / 30, file: path.basename(image), sha256: hashBytes(await readFile(image)) });
    }
    await copyFile(path.join(output, "preview/frame-000.png"), path.join(output, "cover.png"));
    results.push({ id: item.id, category: item.category, render: report, fullDecode: probe, bundleSha256: hashBytes(bundle), roundtrip: { timelineEqual: true, assetHashesEqual: true }, sequence, decodedScenes, decodedSheet: { file: path.basename(decodedSheet), sha256: hashBytes(await readFile(decodedSheet)), sampling: "2 fps, 36 frames across the complete 18-second output; not human real-time playback." }, creativeReview: "Pending agent review of decoded output and scene sequence; no human-beta claim." });
    console.log(JSON.stringify({ id: item.id, stage: "rendered", width: report.width, height: report.height, frames: report.frames, elapsedMs: report.elapsedMs, sha256: report.sha256 }));
  }
  await save(path.join(directory, "results.json"), { engineVersion: ENGINE_VERSION, measuredAt: new Date().toISOString(), purpose: "Three distinct product-category advertisements required by plan §9", results });
}
