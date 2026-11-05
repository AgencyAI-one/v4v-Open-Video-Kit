// Original, owned gallery evidence. Never use this publisher for third-party references.
// prepare collects actual frames; render requires a separate recorded visual inspection.
import { mkdir, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { getProductRecipe, emptyTimeline } from "../dist/core/index.js";
import { ProjectStore, ProductRecipeStore, readProjectArchive, exportProjectArchive, inspectProjectText, renderProject, compareReferenceRecipe, addLibraryMusic, hashBytes, jsonBytes } from "../dist/local/index.js";
import { runProcess } from "../dist/local/process.js";
const command = process.argv[2], selected = process.argv.slice(3), root = path.resolve(".cache/reference-pairs"), projects = new ProjectStore(root), recipes = new ProductRecipeStore(root);
const definitions = JSON.parse(await readFile("library/remixes/definitions.json", "utf8"));
if (!["prepare", "render"].includes(command)) throw new Error("Use prepare, inspect all evidence boards, save inspection.json, then render.");
await mkdir(root, { recursive: true });
async function boards(directory, frames) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (let offset = 0; offset < frames.length; offset += 8) {
      const input = await Promise.all(frames.slice(offset, offset + 8).map(async frame => ({ time: frame.time, data: (await readFile(path.join(directory, frame.file))).toString("base64") })));
      const png = await page.evaluate(async frames => {
        const canvas = document.createElement("canvas"); canvas.width = 960; canvas.height = 468 * Math.ceil(frames.length / 4);
        const ctx = canvas.getContext("2d"); ctx.fillStyle = "#10151d"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (const [i, frame] of frames.entries()) { const img = new Image(); img.src = `data:image/png;base64,${frame.data}`; await img.decode(); const x = i % 4 * 240, y = Math.floor(i / 4) * 468; ctx.drawImage(img, x, y, 240, 426); ctx.fillStyle = "white"; ctx.font = "16px Arial"; ctx.fillText(`${frame.time.toFixed(3)} s`, x + 10, y + 452); }
        return canvas.toDataURL("image/png").split(",")[1];
      }, input);
      await writeFile(path.join(directory, `inspection-${offset / 8 + 1}.png`), Buffer.from(png, "base64"));
    }
  } finally { await browser.close(); }
}
for (const definition of definitions) {
  if (selected.length && !selected.includes(definition.id)) continue;
  const sourceDir = path.resolve("library/recipes", definition.source), sourceManifest = JSON.parse(await readFile(path.join(sourceDir, "manifest.json"), "utf8"));
  if (sourceManifest.status !== "reviewed" || sourceManifest.author !== "V4V" || sourceManifest.license !== "Apache-2.0") throw new Error("This gallery requires reviewed original V4V sources.");
  for (const file of sourceManifest.files) if (hashBytes(await readFile(path.join(sourceDir, file.name))) !== file.sha256) throw new Error("Source example changed.");
  const original = readProjectArchive(await readFile(path.join(sourceDir, "project.zip"))).project, template = getProductRecipe(definition.source), referenceId = `gallery-${definition.id}`;
  const observed = await recipes.analyze(referenceId, { type: "file", file: path.join(sourceDir, "preview.mp4") });
  const directory = await recipes.references.directory(referenceId), clips = original.timeline.clips.filter(c => c.kind === "motion").sort((a, b) => a.start - b.start);
  if (clips.length !== template.beats.length) throw new Error("Authored scene boundaries changed. Review the source.");
  const midpoints = await Promise.all(clips.map(clip => recipes.references.frame(referenceId, clip.start + clip.duration / 2)));
  const frames = [...new Map([...observed.analysis.frames, ...midpoints].map(frame => [frame.time, frame])).values()].sort((a, b) => a.time - b.time);
  if (command === "prepare") {
    await boards(directory, frames);
    const review = { reviewer: "Codex, frame inspection corroborated by the original authored project", name: definition.name,
      shots: clips.map((clip, i) => ({ ...template.beats[i], start: clip.start, end: i === clips.length - 1 ? observed.analysis.source.duration : clips[i + 1].start,
        onScreenText: [clip.motion.props.title, clip.motion.props.cta, ...(clip.motion.props.items || [])].filter(value => typeof value === "string" && value.length),
        captionStyle: { unit: clip.motion.htmlPackageId === "hf-media-hook" ? "word" : "none", position: "center", treatment: "plain" }, evidenceFrames: [{ time: midpoints[i].time, sha256: midpoints[i].sha256 }], confidence: "high" })),
      speech: { status: "none", text: "", evidence: "The owned source timeline contains only the original instrumental music track; no narration was authored." },
      music: { energy: "steady", bpm: 112, confidence: "high", evidence: "Tempo is known from our original Pocket Circuit score and recording manifest, not inferred from pictures." },
      style: { ...template.style, ...Object.fromEntries(["background", "foreground", "accent", "font"].map(key => [key, original.timeline.brand[key]])) }, hookCategory: template.hookCategory,
      inspectedFrames: frames.map(({ time, sha256 }) => ({ time, sha256 })), limitations: ["Owned demonstration, with semantic review corroborated by its authored timeline; this does not benchmark automatic video understanding.", "On-screen text records the authored overlays, not exhaustive OCR of every background control. No voice timing or speech quality claim."] };
    await writeFile(path.join(directory, "review-draft.json"), jsonBytes(review));
    console.log(`Prepared ${definition.id}: inspect ${directory}/inspection-*.png and record inspection.json.`); continue;
  }
  const inspection = JSON.parse(await readFile(path.join(directory, "inspection.json"), "utf8"));
  if (inspection.accepted !== true || inspection.sourceSha256 !== observed.analysis.source.sha256 || !frames.every(f => inspection.frameHashes.includes(f.sha256))) throw new Error("Inspect and accept every actual source frame before rendering.");
  const review = JSON.parse(await readFile(path.join(directory, "review-draft.json"), "utf8")), recipe = await recipes.review(referenceId, review);
  let project = await projects.create({ ...emptyTimeline(), version: 2, width: 720, height: 1280, fps: 30, title: definition.name.en });
  const assets = new Map(), bindings = [];
  for (const [index, input] of definition.beats.entries()) {
    const beat = recipe.beats[index]; let mediaAssetId;
    if (input.media) {
      if (!assets.has(input.media)) { const added = await projects.addAsset(project.id, project.revision, path.resolve("library/product-media", input.media), { provenance: { source: "Original V4V Studio capture supplied independently of the reference MP4", license: "Apache-2.0" } }); project = added.project; assets.set(input.media, added.asset.id); }
      mediaAssetId = assets.get(input.media);
    }
    bindings.push({ beatId: beat.id, ...(mediaAssetId ? { mediaAssetId } : {}), presentation: { ...(input.crop ? { crop: input.crop, highlight: input.highlight } : {}), ...(["hf-media-hook", "hf-color-card", "hf-brand-outro"].includes(beat.sceneId) ? { titleSize: .15, titleY: .45 } : {}) } });
  }
  const input = { duration: 9, values: definition.values, facts: definition.facts || [], beats: bindings };
  const dry = await recipes.remix(projects, recipe.id, project.id, project.revision, input, true, referenceId);
  if (!dry.dryRun || (await projects.get(project.id)).revision !== project.revision) throw new Error("Dry run changed the project.");
  const applied = await recipes.remix(projects, recipe.id, project.id, project.revision, input, false, referenceId); project = await projects.get(project.id);
  const timeline = structuredClone(project.timeline);
  for (const clip of timeline.clips) if (clip.motion?.htmlPackageId === "hf-brand-outro") clip.motion.props = { ...clip.motion.props, title: "OPEN VIDEO KIT", titleSize: .15, titleY: .4, items: ["EDITABLE", "LOCAL"], cta: definition.values.cta };
  project = await projects.update(project.id, project.revision, timeline);
  // Choose a different original track and match the known reference tempo using
  // the existing editable audio speed control. No source audio is extracted.
  const music = await addLibraryMusic(projects, project.id, project.revision, "clear-step", { volume: .5 }, false); project = await projects.get(project.id);
  const musicSpeed = recipe.music.bpm ? recipe.music.bpm / 96 : 1;
  project = await projects.edit(project.id, project.revision, [{ type: "update_clip", clipId: music.musicClipId, changes: { speed: musicSpeed, name: `Clear Step · ${recipe.music.bpm || 96} BPM` } }]);
  if (project.assets.some(a => a.sha256 === observed.analysis.source.sha256)) throw new Error("Reference MP4 leaked into the remix.");
  const destination = path.resolve("library/remixes", definition.id); await mkdir(destination, { recursive: true });
  const layout = await inspectProjectText(projects, project.id, project.revision, { minFontSize: 28 });
  await writeFile(path.join(destination, "layout-review.json"), jsonBytes(layout));
  if (layout.issues.some(issue => issue.code !== "TEXT_CONTRAST_REVIEW") || layout.coverage.unmeasuredClipIds.length) throw new Error(`Review ${definition.id} layout.`);
  const mp4 = path.join(destination, "remix.mp4"), report = await renderProject(projects, project.id, project.revision, mp4, { overwrite: true });
  await rm(`${mp4}.report.json`, { force: true }); await rm(`${mp4}.snapshot.json`, { force: true });
  await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", mp4, "-f", "null", "-"]);
  await runProcess("ffmpeg", ["-v", "error", "-y", "-ss", "1.15", "-i", mp4, "-frames:v", "1", path.join(destination, "remix-poster.png")]);
  const comparison = await compareReferenceRecipe(projects, referenceId, recipe.id, project.id, project.revision, { clipIds: applied.sceneClipIds }, path.join(root, `comparison-${project.id}`));
  // Only these explicitly owned sources are prepared for a public gallery. Ordinary comparisons stay private.
  await copyFile(comparison.contactSheet, path.join(destination, "comparison.png"));
  const sourceAliases = { "reference.mp4": "preview.mp4", "reference-poster.png": "poster.png", "reference-project.zip": "project.zip" };
  await writeFile(path.join(destination, "remix-project.zip"), await exportProjectArchive(projects, project.id, project.revision));
  await writeFile(path.join(destination, "recipe.json"), jsonBytes(recipe));
  const files = await Promise.all(["reference.mp4", "remix.mp4", "reference-poster.png", "remix-poster.png", "reference-project.zip", "remix-project.zip", "comparison.png", "recipe.json", "layout-review.json"].map(async name => { const bytes = await readFile(sourceAliases[name] ? path.join(sourceDir, sourceAliases[name]) : path.join(destination, name)); return { name, sha256: hashBytes(bytes), bytes: bytes.length }; }));
  await writeFile(path.join(destination, "manifest.json"), jsonBytes({ format: "v4v-owned-reference-pair", version: 1, id: definition.id, status: "rendered-awaiting-visual-review", author: "V4V", license: "Apache-2.0", name: definition.name, description: definition.description, sourceRecipeId: definition.source, duration: report.duration, width: report.width, height: report.height, loudness: report.loudness, sourceRights: "Both films, scripts, music and UI captures are original V4V material prepared for this gallery. No third-party reference is published.", reviewMethod: "Free agent review with actual source frames and the authored project; no paid model understanding, narration or keyword-time benchmark is claimed.", files }));
  console.log(`Rendered ${definition.id}; inspect comparison.png and play both films before marking reviewed.`);
}
