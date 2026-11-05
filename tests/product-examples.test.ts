import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { chromium } from "playwright";
import { listProductExamples, bundledProductExampleDirectory, listReferencePairs, bundledReferencePairDirectory, bundledReferencePairFile } from "../packages/local/product-examples.js";
import { readProjectArchive } from "../packages/local/bundle.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { runProcess } from "../packages/local/process.js";
import { startStudio } from "../packages/local/studio-server.js";
import { createLocalMcpServer } from "../packages/mcp-local/server.js";
import { productRecipeSchema } from "../packages/core/product-recipe.js";

let root: string;
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), "ovk-examples-")); });
afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("ships 52 reviewed films with complete, portable editable media and measured audio", async () => {
  const examples = await listProductExamples({ verify: true });
  expect(examples.filter(e => e.kind === "hooks")).toHaveLength(40);
  expect(examples.filter(e => e.kind === "recipes")).toHaveLength(12);
  for (const example of examples) {
    const directory = bundledProductExampleDirectory(example.kind, example.id);
    const { project } = readProjectArchive(await readFile(path.join(directory, "project.zip")));
    expect(project.timeline.clips.length).toBeGreaterThan(0);
    expect(JSON.stringify(project)).not.toMatch(/\/tmp\/|https?:\/\/|file:\/\//);
    const probe = JSON.parse((await runProcess("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path.join(directory, "preview.mp4")])).stdout);
    expect(probe.streams.find((s: { codec_type: string }) => s.codec_type === "video")).toMatchObject({ width: 720, height: 1280, codec_name: "h264" });
    expect(Number(probe.format.duration)).toBeCloseTo(example.kind === "hooks" ? 3 : 9, 1);
    if (example.kind === "recipes") {
      expect(probe.streams.some((s: { codec_type: string }) => s.codec_type === "audio")).toBe(true);
      const measured = await runProcess("ffmpeg", ["-v", "info", "-i", path.join(directory, "preview.mp4"), "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json", "-f", "null", "-"]);
      const loudness = JSON.parse(measured.stderr.slice(measured.stderr.lastIndexOf("{")));
      expect(Number(loudness.input_i)).toBeGreaterThan(-16); expect(Number(loudness.input_i)).toBeLessThan(-12); expect(Number(loudness.input_tp)).toBeLessThan(0);
    }
  }
}, 60000);

it("keeps three owned reference pairs portable, uses new copy/music and excludes the reference movie from remixes", async () => {
  const pairs = await listReferencePairs({ verify: true }); expect(pairs).toHaveLength(3);
  for (const pair of pairs) {
    const directory = bundledReferencePairDirectory(pair.id);
    const reference = readProjectArchive(await readFile(bundledReferencePairFile(pair.id, "reference-project.zip"))).project;
    const remix = readProjectArchive(await readFile(path.join(directory, "remix-project.zip"))).project;
    const recipe = productRecipeSchema.parse(JSON.parse(await readFile(path.join(directory, "recipe.json"), "utf8")));
    expect(recipe.origin.kind).toBe("reviewed-reference");
    if (recipe.origin.kind !== "reviewed-reference") throw new Error("Expected a real reference review");
    expect(remix.assets.some(a => a.sha256 === recipe.origin.referenceSha256)).toBe(false);
    const referenceAudio = reference.assets.filter(a => a.kind === "audio").map(a => a.sha256);
    expect(referenceAudio.length).toBeGreaterThan(0);
    expect(remix.assets.filter(a => a.kind === "audio").every(a => !referenceAudio.includes(a.sha256))).toBe(true);
    const originalScenes = reference.timeline.clips.filter(c => c.kind === "motion"), remixScenes = remix.timeline.clips.filter(c => c.kind === "motion");
    expect(remixScenes).toHaveLength(recipe.beats.length); expect(remixScenes[0].motion?.props.title).not.toBe(originalScenes[0].motion?.props.title);
    for (const [index, clip] of remixScenes.entries()) expect(Math.abs(clip.start - recipe.beats[index].start * 9)).toBeLessThanOrEqual(1 / 30);
    expect(JSON.stringify(recipe)).not.toMatch(/onScreenText|speech|sourceUrl|data:|\/tmp\//);
    expect(JSON.stringify(remix)).not.toMatch(/\/tmp\/|file:\/\//);
    await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", path.join(directory, "remix.mp4"), "-f", "null", "-"]);
  }
}, 30000);

it("imports examples through CLI/MCP into independent projects and serves bounded public media", async () => {
  const cli = JSON.parse((await runProcess(process.execPath, ["dist/cli/index.js", "examples", "create", "ui-explainer", "--kind", "recipes", "--root", root, "--json"])).stdout);
  const store = new ProjectStore(root), first = await store.get(cli.id);
  expect(first.assets.some(a => a.kind === "audio")).toBe(true);
  await store.snapshot(first.id, first.revision);
  const server = createLocalMcpServer(store), client = new Client({ name: "product-examples", version: "1" }), [transport, peer] = InMemoryTransport.createLinkedPair();
  await server.connect(transport); await client.connect(peer);
  const studio = await startStudio(root, { port: 0 });
  try {
    const listed = await client.callTool({ name: "list_product_examples", arguments: { kind: "recipes" } });
    expect(listed.isError).not.toBe(true); expect((listed.structuredContent as { examples: unknown[] }).examples).toHaveLength(12);
    const created = await client.callTool({ name: "create_product_example", arguments: { kind: "recipes", id: "ui-explainer" } });
    expect(created.isError).not.toBe(true);
    const second = await store.get((created.structuredContent as { id: string }).id);
    expect(second.id).not.toBe(first.id); expect(second.timeline).toEqual(first.timeline);
    expect(second.assets.map(a => a.sha256)).toEqual(first.assets.map(a => a.sha256));
    expect(await store.get(first.id)).toEqual(first);
    const publicVideo = await fetch(`${studio.url}/creative-assets/recipes/ui-explainer/preview.mp4`, { headers: { Range: "bytes=0-31" } });
    expect(publicVideo.status).toBe(206); expect((await publicVideo.arrayBuffer()).byteLength).toBe(32);
    expect((await fetch(`${studio.url}/creative-assets/recipes/ui-explainer/source-project.json`)).status).toBe(404);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(`${studio.url}/hooks`); await page.locator("article").first().waitFor(); expect(await page.locator("article").count()).toBe(40);
      await page.goto(`${studio.url}/product-videos`); await page.locator("article").first().waitFor(); expect(await page.locator("article").count()).toBe(12);
    } finally { await browser.close(); }
    const invalid = await client.callTool({ name: "create_product_example", arguments: { kind: "recipes", id: "not-installed" } });
    expect(invalid.isError).toBe(true);
    expect(await store.list()).toHaveLength(2);
  } finally { await studio.close(); await client.close(); await server.close(); }
}, 60000);
