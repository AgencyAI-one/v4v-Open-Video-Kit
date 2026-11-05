// Original agent-authored launch material. This writes local artifacts; it never publishes.
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { emptyTimeline, clipSchema, HYPERFRAMES_PACKAGES, PRODUCT_HOOKS, PRODUCT_RECIPES } from "../dist/core/index.js";
import { ProjectStore, renderProject, exportProjectArchive, inspectProjectText, addLibraryMusic, hashBytes, jsonBytes } from "../dist/local/index.js";
import { runProcess } from "../dist/local/process.js";
const output = path.resolve("launch"), root = await mkdtemp(path.join(tmpdir(), "ovk-launch-")), store = new ProjectStore(root), media = path.resolve("library/product-media");
if (PRODUCT_HOOKS.length !== 40 || PRODUCT_RECIPES.length !== 12 || HYPERFRAMES_PACKAGES.length !== 8) throw new Error("Update and verify the launch claims for this catalogue.");
await mkdir(output, { recursive: true });
const source = JSON.parse(await readFile(path.join(media, "manifest.json"), "utf8"));
for (const file of source.files) if (hashBytes(await readFile(path.join(media, file.file))) !== file.sha256) throw new Error("Original capture changed.");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`${process.env.PRODUCT_GALLERY_URL || "http://127.0.0.1:5193"}/product-videos/`);
  await page.locator("article").first().waitFor(); if (await page.locator("article").count() !== 12) throw new Error("Gallery is incomplete.");
  await Promise.all((await page.locator("article video").all()).map(video => video.evaluate(async element => {
    element.muted = true; await element.play(); element.pause();
  })));
  await page.locator("#library").scrollIntoViewIfNeeded(); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(output, "gallery.png"), animations: "disabled" });
} finally { await browser.close(); }
try {
  let project = await store.create({ ...emptyTimeline(), version: 2, title: "Your next product film · Open Video Kit launch", width: 720, height: 1280, fps: 30, brand: { name: "Open Video Kit", accent: "#c83229", background: "#151b24", foreground: "#ffffff", font: "inter" } });
  const sources = new Map();
  for (const name of ["workspace.png", "hooks.png", "music.png", "results-detail.png", "workflow.webm", "gallery.png"]) {
    const added = await store.addAsset(project.id, project.revision, path.join(name === "gallery.png" ? output : media, name), { provenance: { source: "Original Open Video Kit Studio and gallery captures, authored for this launch", license: "Apache-2.0" } }); project = added.project; sources.set(name, added.asset.id);
  }
  const focus = (title, crop, highlight) => ({ title, maxWidth: .94, maxHeight: .66, moveSeconds: .35, cropX: crop[0], cropY: crop[1], cropWidth: crop[2], cropHeight: crop[3], highlightX: highlight[0], highlightY: highlight[1], highlightWidth: highlight[2], highlightHeight: highlight[3] });
  const hookCrop = [.18, .315, .21, .28], hookHighlight = [.02, .15, .96, .18], musicCrop = [.064, .439, .165, .138];
  const shots = [
    { duration: 1.5, scene: "hf-media-hook", media: "workspace.png", props: { title: "Your next product film", titleSize: .15, titleY: .45 } },
    { duration: 1.5, scene: "hf-screen-focus", media: "hooks.png", props: focus("Show the real thing", hookCrop, hookHighlight) },
    { duration: 1.5, scene: "hf-screen-focus", media: "hooks.png", props: focus("Make the detail clear", hookCrop, [.02, .42, .96, .18]) },
    { duration: 1.5, scene: "hf-screen-focus", media: "music.png", props: focus("Choose your rhythm", musicCrop, [.01, .15, .98, .3]) },
    { duration: 1.5, scene: "hf-color-card", props: { title: "40 opening ideas", titleSize: .17, titleY: .45 } },
    { duration: 1.5, scene: "hf-screen-focus", media: "hooks.png", props: focus("Pick three openings", hookCrop, [.02, .12, .96, .72]) },
    { duration: 2, scene: "hf-screen-focus", media: "results-detail.png", props: focus("Keep the same story", [0, 0, 1, 1], [.01, .12, .98, .72]) },
    { duration: 1.5, scene: "hf-screen-focus", media: "gallery.png", props: focus("12 editable structures", [.075, .23, .41, .52], [.02, .16, .36, .76]) },
    { duration: 1.5, scene: "hf-media-hook", media: "workflow.webm", mediaStart: 3.2, props: { title: "Your copy. Your media.", titleSize: .15, titleY: .45 } },
    { duration: 2, scene: "hf-screen-focus", media: "results-detail.png", props: focus("An MP4 you can use", [0, 0, 1, 1], [.01, .78, .98, .2]) },
    { duration: 2, scene: "hf-screen-focus", media: "workspace.png", props: focus("A timeline you can edit", [.11, .68, .57, .29], [.01, .7, .3, .28]) },
    { duration: 3, scene: "hf-brand-outro", props: { title: "OPEN VIDEO KIT", titleSize: .15, titleY: .4, items: ["LOCAL", "OPEN SOURCE"], cta: "Make your first film" } },
  ];
  let start = 0;
  const clips = shots.map((shot, i) => { const clip = clipSchema.parse({ id: `launch-${i}`, kind: "motion", trackId: "visual", start, duration: shot.duration, trimStart: shot.mediaStart || 0, motion: { blockId: HYPERFRAMES_PACKAGES.find(p => p.id === shot.scene).blockId, htmlPackageId: shot.scene, ...(shot.media ? { mediaAssetId: sources.get(shot.media) } : {}), props: shot.props } }); start += shot.duration; return clip; });
  project = await store.update(project.id, project.revision, { ...project.timeline, clips });
  await addLibraryMusic(store, project.id, project.revision, "pocket-circuit", { volume: .5 }, false); project = await store.get(project.id);
  const audit = await inspectProjectText(store, project.id, project.revision, { minFontSize: 28 }); await writeFile(path.join(output, "layout-review.json"), jsonBytes(audit));
  if (audit.issues.some(i => i.code !== "TEXT_CONTRAST_REVIEW") || audit.coverage.unmeasuredClipIds.length) throw new Error("Inspect launch layout before rendering.");
  const mp4 = path.join(output, "open-video-kit.mp4"), report = await renderProject(store, project.id, project.revision, mp4, { overwrite: true });
  await rm(`${mp4}.report.json`, { force: true }); await rm(`${mp4}.snapshot.json`, { force: true });
  await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", mp4, "-f", "null", "-"]);
  await runProcess("ffmpeg", ["-v", "error", "-y", "-i", mp4, "-vf", "fps=1/1.75,scale=216:384,tile=4x3", "-frames:v", "1", path.join(output, "contact-sheet.png")]);
  await writeFile(path.join(output, "project.zip"), await exportProjectArchive(store, project.id, project.revision));
  // An edited visual guide: real screen recording followed by a real completed batch.
  await runProcess("ffmpeg", ["-v", "error", "-y", "-i", path.join(media, "workflow.webm"), "-loop", "1", "-t", "2", "-i", path.join(media, "results.png"), "-filter_complex", "[0:v]trim=start=3.2:end=8.4,setpts=PTS-STARTPTS,fps=8,scale=800:500[v];[1:v]fps=8,scale=800:500:force_original_aspect_ratio=decrease,pad=800:500:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1[e];[v][e]concat=n=2:v=1:a=0,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer", "-loop", "0", path.join(output, "onboarding.gif")]);
  const files = await Promise.all(["open-video-kit.mp4", "project.zip", "onboarding.gif", "gallery.png", "contact-sheet.png", "layout-review.json"].map(async name => { const bytes = await readFile(path.join(output, name)); return { name, sha256: hashBytes(bytes), bytes: bytes.length }; }));
  await writeFile(path.join(output, "manifest.json"), jsonBytes({ format: "v4v-original-launch-media", version: 1, status: "rendered-awaiting-visual-review", author: "V4V", license: "Apache-2.0", duration: report.duration, width: report.width, height: report.height, loudness: report.loudness, claims: { hooks: 40, recipes: 12, variants: 3 }, limitations: ["Original agent-authored film with instrumental music; no generated voice, customer testimonial or measured first-film time.", "The GIF is an edited sequence of real Studio captures. It does not represent continuous elapsed time or a quoted customer session.", "No public hosted availability or ChatGPT connector acceptance is claimed by this film."], files }));
  console.log(`Rendered ${report.duration}s original launch film, editable project and onboarding GIF. Inspect before release.`);
} finally { await rm(root, { recursive: true, force: true }); }
