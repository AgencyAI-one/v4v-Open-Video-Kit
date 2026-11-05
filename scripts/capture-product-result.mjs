// Capture a real completed three-hook batch, rather than illustrating a result with an input form.
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { ProjectStore, startStudio, hashBytes, jsonBytes } from "../dist/local/index.js";
const media = path.resolve("library/product-media"), root = await mkdtemp(path.join(tmpdir(), "ovk-gallery-result-")), store = new ProjectStore(root);
let project = await store.create(JSON.parse(await readFile(path.join(media, "source-project.json"), "utf8")));
project = (await store.addAsset(project.id, project.revision, path.join(media, "hooks.png"), { id: "own-screen", name: "Own product screen", provenance: { source: "Original Open Video Kit Studio capture", license: "Apache-2.0" } })).project;
const studio = await startStudio(root, { port: 0 }), browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(`${studio.url}/video-editor?project=${project.id}`); await page.getByRole("button", { name: "3 more hooks", exact: true }).click();
  await page.getByLabel("Product image or video", { exact: true }).selectOption("own-screen");
  await page.getByLabel("The problem", { exact: true }).fill("stuck on the first second"); await page.getByLabel("The action to show", { exact: true }).fill("Make the first cut"); await page.getByLabel("Product name", { exact: true }).fill("Open Video Kit");
  await page.getByRole("button", { name: "Review three openings", exact: true }).click(); await page.getByRole("button", { name: "Create three editable versions", exact: true }).click();
  await page.getByRole("button", { name: "Render all three · free", exact: true }).click();
  const panel = page.getByRole("region", { name: "Three hook variants" }), videos = panel.locator("video"); await videos.first().waitFor({ timeout: 180000 });
  for (const video of await videos.all()) await video.evaluate(async element => { element.muted = true; await element.play(); await new Promise(resolve => setTimeout(resolve, 900)); element.pause(); });
  const manifest = JSON.parse(await readFile(path.join(media, "manifest.json"), "utf8"));
  const names = ["results.png", "results-detail.png", "single-result.png"];
  manifest.files = manifest.files.filter(file => !names.includes(file.file));
  const captures = [await page.screenshot(), await videos.first().locator("..").locator("..").screenshot(), await videos.first().locator("..").screenshot()];
  for (const [index, bytes] of captures.entries()) { await writeFile(path.join(media, names[index]), bytes); manifest.files.push({ file: names[index], sha256: hashBytes(bytes), bytes: bytes.length, kind: "Actual completed Studio hook batch: rendered videos and editable projects; direct viewport/element screenshot" }); }
  await writeFile(path.join(media, "manifest.json"), jsonBytes(manifest)); console.log("Captured actual completed three-hook result");
} finally { await browser.close(); await studio.close(); await rm(root, { recursive: true, force: true }); }
