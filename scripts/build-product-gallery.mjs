// Render original examples through the same public recipe/hook APIs used by agents.
// npm run build; node scripts/capture-product-gallery.mjs; node scripts/build-product-gallery.mjs
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PRODUCT_RECIPES, PRODUCT_HOOKS, emptyTimeline, clipSchema, fillHookFormula, recipeSceneProps, planRecipeRemix, applyEditorOperations, HYPERFRAMES_PACKAGES } from "../dist/core/index.js";
import { ProjectStore, renderProject, exportProjectArchive, readProjectArchive, inspectProjectText, hashBytes, jsonBytes } from "../dist/local/index.js";

const exec = promisify(execFile), root = await mkdtemp(path.join(tmpdir(), "ovk-product-gallery-")), store = new ProjectStore(root);
const selected = process.argv.slice(2), mediaDir = path.resolve("library/product-media"), source = JSON.parse(await readFile(path.join(mediaDir, "manifest.json"), "utf8"));
const buildHash = hashBytes(jsonBytes({ source, script: hashBytes(await readFile(new URL(import.meta.url))) }));
for (const file of source.files) if (hashBytes(await readFile(path.join(mediaDir, file.file))) !== file.sha256) throw new Error(`Changed source ${file.file}. Recapture deliberately.`);
const provenance = { source: "Original V4V Open Video Kit Studio captures; scripts/capture-product-gallery.mjs", license: "Apache-2.0" };
const values = { product: "Open Video Kit", audience: "product makers", problem: "one weak opening", action: "Choose three hooks", benefit: "Every scene is editable", proof: "3 editable openings", cta: "Make your first film", before: "One opening", after: "Three ways to start", price: "Free local editing" };
// Each formula needs grammatically appropriate original bindings, not one phrase pasted everywhere.
const hookCopy = {
  "before-after-choice": { after: "three ways to start" },
  "curiosity-next-click": { action: "you choose a hook" },
  "curiosity-spot-change": { after: "the useful detail" },
  "curiosity-why-detail": { benefit: "editing your next film" },
  "myth-look-again": { problem: "Only one opening" },
  "pain-one-task": { problem: "One weak opening" },
  "pain-small-friction": { problem: "An awkward first second" },
  "pain-still": { problem: "stuck on the first second" },
  "pain-to-action": { problem: "One weak opening", action: "three new hooks" },
  "pov-for-makers": { audience: "a product maker" },
  "question-current-way": { before: "one opening" },
  "question-for-you": { audience: "Product makers", problem: "stuck on the first second" },
  "question-next-step": { action: "try three hooks" },
  "question-show": { benefit: "your film with three openings" },
};
const facts = [{ key: "proof", value: values.proof, verified: true, source: "build_hook_variants creates exactly three independently editable projects; tested local and hosted." }, { key: "price", value: values.price, verified: true, source: "Apache-2.0 local editing and rendering; optional hosted generation uses credits and is separate." }];
const hooksCrop = [.18, .315, .21, .28], musicCrop = [.064, .439, .165, .138];
const defaultFocus = { crop: hooksCrop, highlight: [.02, .15, .96, .18] };
const base = title => ({ ...emptyTimeline(), version: 2, width: 720, height: 1280, fps: 30, title, brand: { name: "Open Video Kit", accent: "#c83229", background: "#151b24", foreground: "#ffffff", font: "inter" } });
const example = async (kind, id, build) => {
  if (selected.length && !selected.includes(id) && !selected.includes(kind)) return;
  const directory = path.resolve("library", kind, id); await mkdir(directory, { recursive: true });
  // Successful immutable artifacts are reused; remove a chosen manifest to deliberately rerender it.
  try { const previous = JSON.parse(await readFile(path.join(directory, "manifest.json"), "utf8")); if (previous.buildHash === buildHash) { for (const file of previous.files) if (hashBytes(await readFile(path.join(directory, file.name))) !== file.sha256) throw new Error("Artifact changed"); console.log(`Reused ${kind}/${id}`); return; } } catch (error) { if (error.code !== "ENOENT" && error.message !== "Artifact changed") throw error; }
  let project = await store.create(base(`${kind === "hooks" ? "Hook" : "Recipe"} · ${id}`));
  const add = async (name, assetId = name.replace(/\W/g, "-")) => { const result = await store.addAsset(project.id, project.revision, path.join(mediaDir, name), { id: assetId, name, provenance }); project = result.project; return result.asset.id; };
  project = await build(project, add, () => project);
  const audit = await inspectProjectText(store, project.id, project.revision, { minFontSize: 28 });
  await writeFile(path.join(directory, "layout-review.json"), jsonBytes(audit));
  // Image-backed contrast needs actual frame review; size, overlap and bounds remain hard failures.
  if (audit.issues.some(issue => issue.code !== "TEXT_CONTRAST_REVIEW") || audit.coverage.unmeasuredClipIds.length) throw new Error(`${kind}/${id}: inspect layout-review.json before rendering`);
  const mp4 = path.join(directory, "preview.mp4"), report = await renderProject(store, project.id, project.revision, mp4, { overwrite: true });
  await rm(`${mp4}.report.json`, { force: true }); await rm(`${mp4}.snapshot.json`, { force: true });
  await exec("ffmpeg", ["-v", "error", "-i", mp4, "-f", "null", "-"]);
  await exec("ffmpeg", ["-v", "error", "-y", "-ss", "1.15", "-i", mp4, "-frames:v", "1", path.join(directory, "poster.png")]);
  await exec("ffmpeg", ["-v", "error", "-y", "-i", mp4, "-vf", `fps=${kind === "hooks" ? "4/3" : "2/3"},scale=216:384,tile=${kind === "hooks" ? "4x1" : "3x2"}`, "-frames:v", "1", path.join(directory, "contact-sheet.png")]);
  const archive = await exportProjectArchive(store, project.id, project.revision); readProjectArchive(archive);
  await writeFile(path.join(directory, "project.zip"), archive); await writeFile(path.join(directory, "example.json"), jsonBytes(project.timeline));
  const files = await Promise.all(["preview.mp4", "poster.png", "contact-sheet.png", "project.zip", "example.json", "layout-review.json"].map(async name => { const bytes = await readFile(path.join(directory, name)); return { name, sha256: hashBytes(bytes), bytes: bytes.length }; }));
  await writeFile(path.join(directory, "manifest.json"), jsonBytes({ format: "v4v-product-example", version: 1, id, kind, buildHash, status: "rendered-awaiting-visual-review", author: "V4V", license: "Apache-2.0", source: "Original Open Video Kit Studio screens and recording", description: kind === "hooks" ? "Original three-second opening example; no narration or music." : "Original Studio demonstration with included music. The screen recording is a maker walkthrough, not a filmed founder or customer testimonial.", duration: report.duration, frames: report.frames, width: report.width, height: report.height, hasAudio: report.hasAudio, ...(report.loudness ? { loudness: report.loudness } : {}), renderedAt: new Date().toISOString(), files }));
  console.log(`Rendered ${kind}/${id} (${report.frames} frames, ${(report.elapsedMs / 1000).toFixed(1)}s)`);
};

try {
  for (const hook of PRODUCT_HOOKS) await example("hooks", hook.id, async (_project, add, current) => {
    const needsMedia = hook.firstFrame.sceneId !== "hf-color-card", assetId = needsMedia ? await add("hooks.png") : undefined;
    const props = recipeSceneProps({ sceneId: hook.firstFrame.sceneId }, fillHookFormula(hook, "en", { ...values, ...hookCopy[hook.id] }, facts), hook.firstFrame.sceneId === "hf-screen-focus" ? defaultFocus : { titleSize: .15, titleY: .46 });
    const clip = clipSchema.parse({ id: "opening", kind: "motion", trackId: "visual", start: 0, duration: 3, motion: { blockId: HYPERFRAMES_PACKAGES.find(p => p.id === hook.firstFrame.sceneId).blockId, htmlPackageId: hook.firstFrame.sceneId, mediaAssetId: assetId, props } });
    return store.update(current().id, current().revision, { ...current().timeline, clips: [clip] });
  });
  for (const recipe of PRODUCT_RECIPES) await example("recipes", recipe.id, async (_project, add, current) => {
    const used = new Map(), asset = async name => { if (!used.has(name)) used.set(name, await add(name)); return used.get(name); };
    const bindings = [];
    for (const beat of recipe.beats) {
      const video = ["video", "presenter"].includes(beat.visual), music = beat.textTemplate === "{{benefit}}" && beat.sceneId === "hf-screen-focus";
      const after = beat.textTemplate === "{{after}}", before = beat.textTemplate === "{{before}}";
      const name = video ? "workflow.webm" : music ? "music.png" : after ? "results-detail.png" : before ? "workspace.png" : beat.sceneId === "hf-orbit-card" ? "single-result.png" : "hooks.png";
      const presentation = beat.sceneId === "hf-screen-focus" ? (music ? { crop: musicCrop, highlight: [.01, .15, .98, .3] } : after ? { crop: [0, 0, 1, 1], highlight: [.01, .12, .98, .72] } : defaultFocus) : beat.sceneId === "hf-image-camera" ? { from: [.3, .4], target: [.3, .55], zoom: 2.5 } : ["hf-media-hook", "hf-color-card", "hf-brand-outro"].includes(beat.sceneId) ? { titleSize: .16, titleY: .45 } : {};
      bindings.push({ beatId: beat.id, ...(["hf-color-card", "hf-brand-outro"].includes(beat.sceneId) ? {} : { mediaAssetId: await asset(name) }), ...(music ? { headline: "Choose included music" } : {}), presentation, ...(video ? { mediaStart: 3.2 } : {}) });
    }
    let project = current();
    const plan = await planRecipeRemix(project.timeline, recipe, { duration: 9, values, facts, beats: bindings }, project.assets);
    let timeline = applyEditorOperations(project.timeline, plan.operations);
    for (const clip of timeline.clips) if (clip.motion?.htmlPackageId === "hf-brand-outro") clip.motion.props = { ...clip.motion.props, title: "OPEN VIDEO KIT", titleSize: .15, titleY: .4, items: ["EDITABLE", "LOCAL"], cta: "Make your first film" };
    project = await store.update(project.id, project.revision, timeline);
    const { addLibraryMusic } = await import("../dist/local/index.js");
    await addLibraryMusic(store, project.id, project.revision, "pocket-circuit", { volume: .5 }, false);
    return store.get(project.id);
  });
} finally { await rm(root, { recursive: true, force: true }); }
