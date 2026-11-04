import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ReferenceStyleStore } from "../packages/local/reference-style.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { createLocalMcpServer } from "../packages/mcp-local/server.js";
import { runProcess } from "../packages/local/process.js";
import { scanReference } from "../packages/local/reference-scan.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { checkTimeline } from "../packages/core/check.js";
import { clipSchema, emptyTimeline, timelineSchema } from "../packages/core/schema.js";
import { styleProfileSchema } from "../packages/core/style-profile.js";
import type { ReferenceAnalysis } from "../packages/core/reference-style.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";

let root: string, source: string, references: ReferenceStyleStore, projects: ProjectStore;
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "v4v-reference-")); source = path.join(root, "original-cuts.mp4"); references = new ReferenceStyleStore(root); projects = new ProjectStore(root);
  await runProcess(process.env.V4V_FFMPEG || "ffmpeg", ["-v", "error", ...["red", "blue", "yellow"].flatMap(color => ["-f", "lavfi", "-i", `color=c=${color}:s=160x90:r=30:d=1`]), "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", source]);
});
afterAll(async () => { await rm(root, { recursive: true, force: true }); });
const review = (analysis: ReferenceAnalysis) => ({ name: "Original calm journal", nameUk: "Власний спокійний журнал", tokens: { ...analysis.proposal, background: "#123456", foreground: "#ffffff", accent: "#f2c040", intensity: 0, transition: "cut" },
  rules: { typography: "Bundled Inter is our own substitute; source contains no text.", layout: "Centered original title with negative space.", motion: "Static titles chosen for readability.", transitions: "Hard cuts; sampled solid-color fixture suggests changes at one and two seconds.", rhythm: "Three one-second segments in the fixture. Application does not retime the target film." }, reviewer: "Automated integration fixture, not human quality approval", evidence: "Inspected authored solid-color reference frames and their hashes; no copied content.", limitations: ["Synthetic source tests mechanics, not creative judgment or font recognition."], inspectedFrames: analysis.frames.map(f => ({ time: f.time, sha256: f.sha256 })) });

it("measures real decoded colors/cuts and stores immutable evidence without repeating capture on retries", async () => {
  const first = await references.analyze("cuts", { type: "file", file: source });
  expect(first.analysis.samples).toBe(18); expect(first.analysis.cuts.map(c => c.time)).toEqual([1, 2]); expect(first.analysis.rhythm?.estimatedShotLengths).toEqual([1, 1, 1]); expect(first.analysis.visualChange?.average).toBe(0);
  expect(first.analysis.palette).toHaveLength(3); expect(first.analysis.palette.every(p => Math.abs(p.fraction - 1 / 3) < 0.001)).toBe(true);
  expect(await references.analyze("cuts", { type: "file", file: source })).toEqual(first);
  await expect(references.analyze("cuts", { type: "file", file: source }, { sampleFps: 8 })).rejects.toMatchObject({ code: "CONFLICT" });
  for (const frame of first.analysis.frames) { const actual = await references.frame("cuts", frame.time); expect(actual.sha256).toBe(frame.sha256); expect(Buffer.from(actual.data, "base64").subarray(1, 4).toString()).toBe("PNG"); }
  const extra = await references.frame("cuts", 1.4); expect(extra.time).toBe(1.4); expect((await references.get("cuts")).analysisSha256).toBe(first.analysisSha256);
  await expect(references.frame("cuts", 3)).rejects.toThrow(/outside/);
});

it("does not claim motion from a still or turn a one-sample flash into two verified cuts", async () => {
  const png = path.join(root, "still.png"); await writeFile(png, Buffer.from((await references.frame("cuts", 0)).data, "base64"));
  const still = await references.analyze("still", { type: "file", file: png }); expect(still.analysis.source.kind).toBe("image"); expect(still.analysis.rhythm).toBeNull(); expect(still.analysis.visualChange).toBeNull(); expect(still.analysis.samples).toBe(1);
  const flash = path.join(root, "flash.mp4"); await runProcess(process.env.V4V_FFMPEG || "ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=160x90:r=6:d=2", "-vf", "drawbox=c=white:t=fill:enable='eq(n,6)'", "-c:v", "libx264", "-y", flash]);
  const measured = await scanReference(flash, 2); expect(measured.cuts).toEqual([]);
  await expect(scanReference(source, 20)).rejects.toThrow(/duration/);
  await expect(references.analyze("loopback", { type: "video", url: "http://127.0.0.1/video.mp4" })).rejects.toThrow(/public|blocked|private|local|internal/i);
});

it("requires all actual evidence, embeds a private profile atomically, preserves edits and round-trips it without source footage", async () => {
  const { analysis } = await references.get("cuts"), input = review(analysis);
  await expect(references.review("cuts", { ...input, inspectedFrames: input.inspectedFrames.slice(1) })).rejects.toThrow(/every/);
  const profile = await references.review("cuts", input); expect(await references.review("cuts", input)).toEqual(profile); expect(JSON.stringify(profile)).not.toContain(source); expect(styleProfileSchema.parse(profile)).toEqual(profile);
  const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 320, height: 180, clips: [clipSchema.parse({ id: "a", kind: "motion", trackId: "visual", start: 0, duration: 1, motion: { blockId: "title", props: { title: "Власна історія" } } }), clipSchema.parse({ id: "b", kind: "motion", trackId: "visual", start: 1, duration: 1, motion: { blockId: "title", props: { title: "Другий кадр" } } })], transitions: [{ id: "join", fromClipId: "a", toClipId: "b", kind: "dissolve", duration: 0.3 }] });
  const project = await projects.create(timeline, "profile-project"), plan = await references.apply(projects, "cuts", profile.id, project.id, project.revision, true);
  expect(plan).toMatchObject({ dryRun: true, transitions: ["join"] }); expect((await projects.get(project.id)).timeline.styleProfiles).toBeUndefined();
  await references.apply(projects, "cuts", profile.id, project.id, project.revision); const saved = await projects.get(project.id);
  expect(saved.timeline.styleProfiles).toEqual([profile]); expect(saved.timeline.transitions).toEqual([]); expect(saved.timeline.clips.map(c => [c.start, c.duration, c.motion?.props.title])).toEqual(timeline.clips.map(c => [c.start, c.duration, c.motion?.props.title]));
  expect(checkTimeline(saved.timeline, []).issues.filter(i => i.code === "UNKNOWN_STYLE")).toEqual([]);
  const bytes = await exportProjectArchive(projects, project.id, saved.revision), imported = await importProjectArchive(projects, bytes); expect(imported.timeline.styleProfiles).toEqual([profile]); expect(imported.assets).toEqual([]);
  await expect(references.apply(projects, "cuts", profile.id, project.id, project.revision)).rejects.toMatchObject({ code: "CONFLICT" });
  expect(() => applyEditorOperations(saved.timeline, [{ type: "add_style_profile", profile: { ...profile, name: "Changed" } }])).toThrow();
  const locked = { ...saved.timeline, clips: saved.timeline.clips.map(c => ({ ...c, styleLocked: true })) };
  const restyled = applyEditorOperations(locked, [{ type: "apply_style", styleId: "paper-notes" }]); expect(restyled.clips.map(c => c.motion?.styleId)).toEqual([profile.id, profile.id]); expect(restyled.clips[0].motion?.styleOverrides?.background).toBe(profile.tokens.background);
  const session = await openFrameSession(projects, await projects.snapshot(saved.id, saved.revision));
  try { const pixel = await session.page.evaluate(async () => { await window.__v4vKit.frame(0.5); return [...document.querySelector<HTMLCanvasElement>("#canvas")!.getContext("2d")!.getImageData(0, 0, 1, 1).data]; }); expect(pixel.slice(0, 3)).toEqual([18, 52, 86]); }
  finally { await session.close(); }
}, 60000);

it("serves actual MCP image evidence, rejects root escapes, and exposes CLI reference commands", async () => {
  const server = createLocalMcpServer(projects), client = new Client({ name: "reference-test", version: "1" }), [a, b] = InMemoryTransport.createLinkedPair(); await Promise.all([server.connect(a), client.connect(b)]);
  try {
    expect((await client.listTools()).tools.map(t => t.name)).toContain("review_reference_style");
    const image = await client.callTool({ name: "get_reference_frame", arguments: { reference_id: "cuts", time: 0 } }); expect(image.isError).not.toBe(true); expect(image.content).toEqual(expect.arrayContaining([expect.objectContaining({ type: "image", mimeType: "image/png" })]));
    const escaped = await client.callTool({ name: "analyze_reference_style", arguments: { reference_id: "escape", source: { type: "file", file: "../outside.mp4" } } }); expect(escaped.isError).toBe(true);
    const get = await runProcess(process.execPath, ["dist/cli/index.js", "style", "get", "cuts", "--root", root, "--json"]); expect(JSON.parse(get.stdout).analysis.id).toBe("cuts");
  } finally { await client.close(); await server.close(); }
});

it("detects altered evidence, source and report bytes before approving a profile", async () => {
  const { analysis } = await references.analyze("tamper", { type: "file", file: source }), directory = await references.directory("tamper"), frame = path.join(directory, analysis.frames[0].file), original = await readFile(frame);
  await writeFile(frame, "not PNG"); await expect(references.review("tamper", review(analysis))).rejects.toThrow(/hash/); await writeFile(frame, original);
  await writeFile(path.join(directory, "source.bin"), "changed source"); await expect(references.review("tamper", review(analysis))).rejects.toThrow(/source hash/);
  await writeFile(path.join(directory, "analysis.json"), "{}"); await expect(references.get("tamper")).rejects.toThrow(/analysis hash/);
});

it("imports, previews, applies, downloads and undoes a private style in the shared browser editor", async () => {
  const { analysis } = await references.get("cuts"), profile = await references.review("cuts", review(analysis)), studio = await startStudio(path.join(root, "ui"), { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 640, height: 360, clips: [clipSchema.parse({ id: "title", name: "Own title", kind: "motion", trackId: "visual", start: 0, duration: 2, motion: { blockId: "title", props: { title: "Власна історія", subtitle: "Переносний профіль" } } })] });
    await studio.store.create(timeline, "profile-ui"); const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${studio.url}/video-editor?project=profile-ui`); await page.getByRole("button", { name: "Design", exact: true }).click(); await page.getByText("Your style profiles", { exact: true }).click();
    await page.getByLabel("Import style profile", { exact: true }).setInputFiles({ name: "profile.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(profile)) });
    await expect.poll(async () => (await studio.store.get("profile-ui")).timeline.styleProfiles?.[0]?.id, { timeout: 10000 }).toBe(profile.id);
    await page.getByRole("button", { name: `Apply profile ${profile.name}`, exact: true }).click(); await expect.poll(async () => (await studio.store.get("profile-ui")).timeline.style?.id, { timeout: 10000 }).toBe(profile.id);
    if (process.env.V4V_REFERENCE_SCREENSHOT) await page.screenshot({ path: process.env.V4V_REFERENCE_SCREENSHOT, fullPage: true });
    const download = page.waitForEvent("download"); await page.getByRole("button", { name: `Download profile ${profile.name}`, exact: true }).click(); const saved = await download; expect(JSON.parse(await readFile((await saved.path())!, "utf8"))).toEqual(profile);
    await page.getByRole("button", { name: /^Undo/ }).click(); await expect.poll(async () => (await studio.store.get("profile-ui")).timeline.style?.id, { timeout: 10000 }).toBeUndefined(); expect((await studio.store.get("profile-ui")).timeline.styleProfiles).toEqual([profile]); expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 45000);
