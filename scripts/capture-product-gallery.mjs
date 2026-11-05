// Original source material: capture the actual bundled Studio, using an authored project.
// Run after npm run build. No external sites, customer data or paid generation.
import { mkdir, mkdtemp, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { emptyTimeline, clipSchema } from "../dist/core/index.js";
import { ProjectStore, startStudio, hashBytes, jsonBytes } from "../dist/local/index.js";

const output = path.resolve("library/product-media"), root = await mkdtemp(path.join(tmpdir(), "ovk-gallery-capture-"));
const workspaceOnly = process.argv.includes("--workspace-only");
await mkdir(output, { recursive: true });
const store = new ProjectStore(root);
const project = await store.create({ ...emptyTimeline(), version: 2, title: "Your next product film", width: 720, height: 1280,
  clips: ["SHOW THE DETAIL", "MAKE IT YOURS", "THREE OPENINGS"].map((title, i) => clipSchema.parse({ id: `scene-${i}`, name: ["The useful detail", "Your own edit", "Three openings"][i], kind: "motion", trackId: "visual", start: i * 2, duration: 2, motion: { blockId: "title", htmlPackageId: "hf-color-card", props: { title, titleSize: .2 }, styleOverrides: { accent: "#cb392e", background: "#171c24", foreground: "#ffffff" } } })) }, "product-tour");
const studio = await startStudio(root, { port: 0 }), browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, recordVideo: { dir: root, size: { width: 1440, height: 900 } } });
const page = await context.newPage(), errors = []; page.on("pageerror", error => errors.push(error.message));
const files = [];
const capture = async name => { await page.evaluate(() => document.fonts.ready); const bytes = await page.screenshot({ path: path.join(output, name), animations: "disabled" }); files.push({ file: name, sha256: hashBytes(bytes), bytes: bytes.length, kind: "actual Studio screenshot" }); };
try {
  await page.goto(`${studio.url}/video-editor?project=${project.id}`); await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(1100); await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByText("Preparing preview…", { exact: true }).waitFor({ state: "hidden", timeout: 30000 });
  await capture("workspace.png");
  if (workspaceOnly) {
    const manifest = JSON.parse(await readFile(path.join(output, "manifest.json"), "utf8"));
    manifest.files = [...manifest.files.filter(file => file.file !== "workspace.png"), ...files];
    await writeFile(path.join(output, "manifest.json"), jsonBytes(manifest));
    console.log("Recaptured the actual loaded workspace; other source captures preserved.");
  } else {
  await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click(); await page.getByRole("heading", { name: "Included music", exact: true }).waitFor(); await capture("music.png");
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "3 more hooks", exact: true }).click();
  await page.getByLabel("The problem", { exact: true }).fill("one weak opening");
  await page.getByLabel("The action to show", { exact: true }).fill("Choose three hooks");
  await page.getByLabel("Product name", { exact: true }).fill("Open Video Kit");
  await capture("hooks.png"); await page.waitForTimeout(2500);
  if (errors.length) throw new Error(errors.join("\n"));
  const video = page.video(); await context.close(); await copyFile(await video.path(), path.join(output, "workflow.webm"));
  const bytes = await readFile(path.join(output, "workflow.webm")); files.push({ file: "workflow.webm", sha256: hashBytes(bytes), bytes: bytes.length, kind: "actual Studio screen recording; no presenter or customer testimonial" });
  await writeFile(path.join(output, "source-project.json"), jsonBytes(project.timeline));
  await writeFile(path.join(output, "manifest.json"), jsonBytes({ format: "v4v-original-product-media", version: 1, author: "V4V", license: "Apache-2.0", capturedAt: new Date().toISOString(), source: "Open Video Kit Studio; authored local project, no customer content", files }));
  await writeFile(path.join(output, "LICENSE.txt"), "Original V4V Studio captures and authored demonstration project. Copyright 2026 V4V. Licensed under Apache-2.0; see the repository LICENSE. Bundled fonts and runtime retain their existing notices. No external footage, customer testimonials or purchased template assets.\n");
  console.log(`Captured ${files.length} original sources in ${output}`);
  }
} finally { await browser.close(); await studio.close(); await rm(root, { recursive: true, force: true }); }
