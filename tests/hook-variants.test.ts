import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PRODUCT_HOOKS, productHookSchema, fillHookFormula } from "../packages/core/product-hooks.js";
import { planHookVariants, assertSharedHookBody, type HookVariantsInput } from "../packages/core/hook-variants.js";
import { clipSchema, emptyTimeline, timelineSchema } from "../packages/core/schema.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { buildHookVariants, getHookBatch } from "../packages/local/hook-variants.js";
import { getExport, startHookExport } from "../packages/local/jobs.js";
import { inspectTimelineText } from "../packages/local/text-layout.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes } from "../packages/local/files.js";
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalMcpServer } from "../packages/mcp-local/server.js";

const values = { product: "Focus", audience: "Makers", problem: "Too many tabs", action: "Pick one task", benefit: "A clear next step", before: "A long list", after: "One task", proof: "3 views", price: "$4" };
const facts = [{ key: "proof" as const, value: "3 views", verified: true as const, source: "Owned fixture: three views" }, { key: "price" as const, value: "$4", verified: true as const, source: "Owned fixture price" }];
const input: HookVariantsInput = { values, facts, variants: [{ hookId: "pain-still", mediaAssetId: "screen" }, { hookId: "demo-no-intro", mediaAssetId: "screen" }, { hookId: "result-first" }] };
const original = () => timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 320, height: 568, clips: [
  clipSchema.parse({ id: "body", kind: "motion", trackId: "visual", start: 0, duration: 3, motion: { blockId: "title", htmlPackageId: "hf-color-card", props: { title: "ONE TASK" } } }),
  clipSchema.parse({ id: "manual-caption", kind: "text", trackId: "titles", start: 2, duration: 1, text: "Your own edit", y: .75, height: .1, fontSize: 20 }),
] });
let root: string, store: ProjectStore, projectId: string, revision: number;
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "ovk-hook-variants-")); store = new ProjectStore(root);
  const screen = path.join(root, "screen.png"), audio = path.join(root, "audio.wav");
  await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=0x234674:s=320x568", "-vf", "drawbox=x=20:y=120:w=280:h=150:color=0xd8e9ef:t=fill,drawbox=x=40:y=145:w=190:h=22:color=0xff553f:t=fill", "-frames:v", "1", "-threads", "1", screen]);
  await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=3:sample_rate=48000", audio]);
  let project = await store.create(original()); projectId = project.id;
  project = (await store.addAsset(project.id, project.revision, screen, { id: "screen" })).project;
  project = (await store.addAsset(project.id, project.revision, audio, { id: "voice" })).project;
  project = await store.edit(project.id, project.revision, [{ type: "add_clip", clip: clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: "voice", start: 0, duration: 3 }) }]);
  revision = project.revision;
});
afterAll(async () => { if (!process.env.V4V_HOOK_EVIDENCE) await rm(root, { recursive: true, force: true }); });

it("provides 40 original bilingual formulas with verified claim bindings and meaningful product fits", () => {
  expect(PRODUCT_HOOKS).toHaveLength(40); expect(new Set(PRODUCT_HOOKS.map(h => h.id)).size).toBe(40);
  for (const hook of PRODUCT_HOOKS) {
    productHookSchema.parse(hook);
    for (const language of ["en", "uk"] as const) expect(fillHookFormula(hook, language, values, facts)).not.toContain("{{");
    if (hook.requiredFacts.length) expect(() => fillHookFormula(hook, "en", values, [])).toThrow(/Verify/);
  }
  expect(PRODUCT_HOOKS.filter(h => h.productTypes.includes("physical-product")).length).toBeLessThan(40);
});

it("changes only the visible opening, preserves every original edit and refuses invalid sources or body reuse", () => {
  const source = original(), before = structuredClone(source);
  const plan = planHookVariants(source, input, [{ id: "screen", kind: "image", duration: 0 }]);
  expect(source).toEqual(before); expect(plan.openingFrames).toBe(45);
  for (const v of plan.variants) {
    expect(v.timeline.clips.slice(0, -1)).toEqual(source.clips);
    assertSharedHookBody(source, v.timeline, v.openingClipId, 45);
    const changed = structuredClone(v.timeline); changed.clips[0].opacity = .4;
    expect(() => assertSharedHookBody(source, changed, v.openingClipId, 45)).toThrow(/body changed/);
    const faded = structuredClone(v.timeline); faded.clips.at(-1)!.opacity = .9;
    expect(() => assertSharedHookBody(source, faded, v.openingClipId, 45)).toThrow(/opaque/);
  }
  expect(() => planHookVariants(source, input, [])).toThrow(/image or video/);
  expect(() => planHookVariants(source, input, [{ id: "screen", kind: "video", duration: .2 }])).toThrow(/past/);
  expect(() => planHookVariants(source, { ...input, facts: [] }, [{ id: "screen", kind: "image", duration: 0 }])).toThrow(/Verify/);
  expect(() => planHookVariants(source, { ...input, openingSeconds: 3 }, [{ id: "screen", kind: "image", duration: 0 }])).toThrow(/body/);
});

it("keeps dry runs read-only and resumes a batch idempotently with media not used in the source timeline", async () => {
  const before = await store.get(projectId), count = (await store.list()).length;
  await buildHookVariants(store, projectId, revision, "three-openings", input);
  expect((await store.list()).length).toBe(count); expect(await store.get(projectId)).toEqual(before);
  const built = await buildHookVariants(store, projectId, revision, "three-openings", input, false);
  expect(built.dryRun).toBe(false);
  expect((await store.list()).length).toBe(count + 3);
  expect(await buildHookVariants(store, projectId, revision, "three-openings", input, false)).toEqual(built);
  expect((await getHookBatch(store, "three-openings")).variants[0].snapshot!.assets.map(a => a.id)).toContain("screen");
  await expect(buildHookVariants(store, projectId, revision, "three-openings", { ...input, openingSeconds: 1 }, false)).rejects.toThrow(/another request/);
  await expect(buildHookVariants(store, projectId, revision - 1, "stale", input, false)).rejects.toThrow(/changed/);
});

it("excludes fully covered text but still checks visible, faded and partially covering layers", async () => {
  const base = original(); base.clips = [clipSchema.parse({ id: "hidden-intro", trackId: "titles", kind: "text", start: 0, duration: 1, text: "Tiny hidden intro", fontSize: 8, x: -.2 })];
  const cover = planHookVariants(original(), input, [{ id: "screen", kind: "image", duration: 0 }]).variants[2];
  const timeline = timelineSchema.parse({ ...base, tracks: cover.timeline.tracks, clips: [...base.clips, cover.timeline.clips.at(-1)!] });
  const report = await inspectTimelineText(timeline);
  expect(report.issues.filter(i => i.clipId === "hidden-intro")).toEqual([]);
  expect(report.clips.find(c => c.clipId === "hidden-intro")?.occludedSamples).toBeGreaterThan(0);
  expect(report.coverage.unmeasuredClipIds).not.toContain("hidden-intro");
  for (const patch of [{ opacity: .5 }, { width: .9 }, { fadeIn: .3 }]) {
    const partial = structuredClone(timeline); Object.assign(partial.clips.at(-1)!, patch);
    expect((await inspectTimelineText(partial)).issues.some(i => i.clipId === "hidden-intro")).toBe(true);
  }
}, 60000);

it("renders the body once in a durable job and produces three decoded MP4s with identical body frames and audio", async () => {
  const job = await startHookExport(store, "three-openings");
  expect((await startHookExport(store, "three-openings")).export_id).toBe(job.export_id);
  let completed = await getExport(store, job.export_id);
  const deadline = Date.now() + 90000;
  while (["queued", "rendering"].includes(completed.status) && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 250)); completed = await getExport(store, job.export_id); }
  expect(completed.error).toBeUndefined(); expect(completed.status).toBe("completed");
  const report = completed.report as { body: { renderCount: number; frames: number; reusedBy: number }; outputs: { file: string; frames: number; hasAudio: boolean }[] };
  expect(report.body).toMatchObject({ renderCount: 1, frames: 45, reusedBy: 3 });
  const frames: string[][] = [], audio: string[] = [];
  for (const output of report.outputs) {
    expect(output).toMatchObject({ frames: 90, hasAudio: true });
    await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output.file, "-f", "null", "-"]);
    const decoded = await runProcess("ffmpeg", ["-v", "error", "-i", output.file, "-map", "0:v:0", "-f", "framemd5", "-"]);
    frames.push(decoded.stdout.split("\n").filter(line => line && !line.startsWith("#")).map(line => line.split(",").at(-1)!.trim()));
    audio.push((await runProcess("ffmpeg", ["-v", "error", "-i", output.file, "-map", "0:a:0", "-f", "md5", "-"])).stdout);
  }
  expect(frames.every(f => f.length === 90)).toBe(true);
  expect(frames[0].slice(45)).toEqual(frames[1].slice(45)); expect(frames[1].slice(45)).toEqual(frames[2].slice(45));
  expect(frames[0].slice(0, 45)).not.toEqual(frames[1].slice(0, 45)); expect(new Set(audio).size).toBe(1);
  // Independent browser composition proves the saved variants preserve original post-cut pixels.
  const batch = await getHookBatch(store, "three-openings"), source = await openFrameSession(store, batch.source);
  try {
    const expected = await source.frame(2.2); await writeFile(path.join(root, "body.png"), expected);
    for (const [index, variant] of batch.variants.entries()) {
      const session = await openFrameSession(store, variant.snapshot!);
      try { expect(hashBytes(await session.frame(2.2))).toBe(hashBytes(expected)); await writeFile(path.join(root, `hook-${index + 1}.png`), await session.frame(1)); }
      finally { await session.close(); }
    }
  } finally { await source.close(); }
  if (process.env.V4V_HOOK_EVIDENCE) await writeFile(process.env.V4V_HOOK_EVIDENCE, JSON.stringify({ root, job: completed }, null, 2));
}, 120000);

it("exposes the same library and dry-run proposal through the real CLI and MCP", async () => {
  const cli = await runProcess(process.execPath, ["dist/cli/index.js", "hooks", "list", "--root", root, "--json"]);
  expect(JSON.parse(cli.stdout).hooks).toHaveLength(40);
  const bindings = path.join(root, "bindings.json"); await writeFile(bindings, JSON.stringify(input));
  const proposal = await runProcess(process.execPath, ["dist/cli/index.js", "hooks", "build", "--project", projectId, "--revision", String(revision), "--id", "cli-proposal", "--file", bindings, "--root", root, "--json"]);
  expect(JSON.parse(proposal.stdout)).toMatchObject({ dryRun: true, openingFrames: 45 });
  const server = createLocalMcpServer(store), client = new Client({ name: "hook-contract", version: "1" });
  const [transport, peer] = InMemoryTransport.createLinkedPair(); await server.connect(transport); await client.connect(peer);
  try {
    const result = await client.callTool({ name: "list_product_hooks", arguments: { category: "pain" } });
    expect((result.structuredContent as { hooks: unknown[] }).hooks).toHaveLength(5);
    const plan = await client.callTool({ name: "build_hook_variants", arguments: { project_id: projectId, revision, batch_id: "mcp-proposal", input } });
    expect(plan.isError).not.toBe(true); expect(plan.structuredContent).toMatchObject({ dryRun: true, openingFrames: 45 });
  } finally { await client.close(); await server.close(); }
});

it("lets a Studio user create, compare, recover and download three hooks without changing the source", async () => {
  const studio = await startStudio(root, { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } }), errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${studio.url}/video-editor?project=${projectId}`);
    await page.getByRole("button", { name: "3 more hooks", exact: true }).click();
    await page.getByLabel("Product image or video", { exact: true }).selectOption("screen");
    await page.getByLabel("The problem", { exact: true }).fill("Too many tabs");
    await page.getByLabel("The action to show", { exact: true }).fill("Pick one task");
    await page.getByLabel("Product name", { exact: true }).fill("Focus");
    await page.getByRole("button", { name: "Review three openings", exact: true }).click();
    await page.getByRole("button", { name: "Create three editable versions", exact: true }).click();
    await page.getByRole("button", { name: "Render all three · free", exact: true }).waitFor();
    const editLinks = page.getByRole("link", { name: "Open editable version", exact: true });
    expect(await editLinks.count()).toBe(3);
    const links = await editLinks.evaluateAll(elements => elements.map(a => a.getAttribute("href")));
    await page.getByRole("button", { name: "Render all three · free", exact: true }).click();
    await page.getByRole("button", { name: "Recover exports", exact: true }).waitFor({ timeout: 90000 });
    await page.waitForFunction(() => document.querySelectorAll('section[aria-label="Three hook variants"] video[poster]').length === 3);
    await page.evaluate(async () => { await Promise.all([...document.querySelectorAll<HTMLVideoElement>('section[aria-label="Three hook variants"] video')].map(video => new Promise<void>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(); image.onerror = reject; image.src = video.poster; }))); });
    await page.evaluate(async () => { await Promise.all([...document.querySelectorAll<HTMLVideoElement>('section[aria-label="Three hook variants"] video')].map(async video => { video.muted = true; await video.play(); })); });
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLVideoElement>('section[aria-label="Three hook variants"] video')].every(video => video.currentTime > .5));
    await page.evaluate(() => { for (const video of document.querySelectorAll<HTMLVideoElement>('section[aria-label="Three hook variants"] video')) video.pause(); });
    if (process.env.V4V_HOOK_STUDIO_SCREENSHOT) await page.screenshot({ path: process.env.V4V_HOOK_STUDIO_SCREENSHOT });
    const downloads = await page.getByRole("link", { name: "Download MP4", exact: true }).evaluateAll(elements => elements.map(a => a.getAttribute("href")!));
    const hashes = await Promise.all(downloads.map(async url => hashBytes(await (await page.request.get(`${studio.url}${url}`)).body())));
    expect(new Set(hashes).size).toBe(3);
    await page.getByRole("button", { name: "Close export", exact: true }).click();
    await page.getByRole("button", { name: "3 more hooks", exact: true }).click();
    await page.getByRole("button", { name: "Recover exports", exact: true }).waitFor();
    expect(await page.getByRole("link", { name: "Open editable version", exact: true }).evaluateAll(elements => elements.map(a => a.getAttribute("href")))).toEqual(links);
    expect((await store.get(projectId)).revision).toBe(revision);
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 120000);
