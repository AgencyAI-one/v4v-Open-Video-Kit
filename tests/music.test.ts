import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MUSIC_TRACKS } from "../packages/core/music.js";
import { emptyTimeline, clipSchema } from "../packages/core/schema.js";
import { addLibraryMusic } from "../packages/local/music.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { inspectProjectDucking } from "../packages/local/ducking.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes } from "../packages/local/files.js";
import { startStudio } from "../packages/local/studio-server.js";
import { createLocalMcpServer } from "../packages/mcp-local/server.js";
import { quietAudio } from "./fixtures/quiet-audio.js";

let root: string;
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), "ovk-music-")); });
afterAll(async () => { await rm(root, { recursive: true, force: true }); });
const film = () => ({ ...emptyTimeline(), clips: [clipSchema.parse({ id: "title", trackId: "titles", kind: "text", start: 0, duration: 4, text: "Original music" })] });

it("ships three decodable, licensed original tracks with truthful hashes, durations and measured levels", async () => {
  expect(MUSIC_TRACKS).toHaveLength(3);
  for (const music of MUSIC_TRACKS) {
    const file = path.join("library", music.file), bytes = await readFile(file);
    expect(hashBytes(bytes)).toBe(music.sha256); expect(bytes.length).toBe(music.bytes);
    expect(await readFile(path.join(path.dirname(file), "LICENSE.txt"), "utf8")).toContain("Apache License");
    const probe = JSON.parse((await runProcess("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file])).stdout);
    expect(probe.streams[0].codec_name).toBe("mp3"); expect(probe.streams[0].channels).toBe(2);
    expect(Math.abs(Number(probe.format.duration) - music.duration)).toBeLessThan(.06);
    const decoded = await runProcess("ffmpeg", ["-v", "info", "-i", file, "-af", "loudnorm=I=-18:TP=-2:LRA=9:print_format=json", "-f", "null", "-"]);
    const measured = JSON.parse(decoded.stderr.slice(decoded.stderr.lastIndexOf("{")));
    expect(Number(measured.input_i)).toBeCloseTo(music.integratedLufs, 1);
    expect(Number(measured.input_tp)).toBeLessThan(-2); expect(Number(measured.input_tp)).toBeCloseTo(music.truePeakDbtp, 1);
  }
}, 60000);

it("adds real music atomically, preserves owned clips, measures ducking and carries the music in a portable project", async () => {
  const store = new ProjectStore(path.join(root, "editing")), voice = path.join(root, "voice.wav"); await writeFile(voice, quietAudio());
  let project = await store.create(film());
  project = (await store.addAsset(project.id, project.revision, voice, { id: "voice" })).project;
  project = await store.edit(project.id, project.revision, [{ type: "add_clip", clip: clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", start: .5, duration: 3, volume: .15 }) }]);
  const before = structuredClone(project), proposal = await addLibraryMusic(store, project.id, project.revision, "pocket-circuit", { sourceStart: 15, volume: 1 });
  expect(proposal.dryRun).toBe(true); expect(await store.get(project.id)).toEqual(before);
  const result = await addLibraryMusic(store, project.id, project.revision, "pocket-circuit", { sourceStart: 15, volume: 1 }, false);
  project = await store.get(project.id);
  expect(project.revision).toBe(before.revision + 1); expect(project.timeline.clips.slice(0, 2)).toEqual(before.timeline.clips);
  const clip = project.timeline.clips.find(c => c.id === result.musicClipId)!;
  expect(clip).toMatchObject({ duration: 4, trimStart: 15, volume: 1 });
  expect(project.assets.find(a => a.id === clip.assetId)?.provenance?.license).toBe("Apache-2.0");
  await expect(addLibraryMusic(store, project.id, before.revision, "clear-step", {}, false)).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(addLibraryMusic(store, project.id, project.revision, "clear-step")).rejects.toThrow(/already has music/);
  const ducking = await inspectProjectDucking(store, project.id, project.revision, { voiceClipIds: ["voice"], musicClipIds: [clip.id] });
  expect(ducking.operations).toHaveLength(1); expect(ducking.after.marginDb!).toBeGreaterThan(ducking.comparison.marginDb!); expect(ducking.targetMet).toBe(true);
  project = await store.edit(project.id, project.revision, ducking.operations);
  const restored = await importProjectArchive(store, await exportProjectArchive(store, project.id, project.revision));
  expect(restored.timeline).toEqual(project.timeline); expect(restored.assets.map(a => a.sha256)).toEqual(project.assets.map(a => a.sha256));
  const empty = await store.create(film());
  await expect(addLibraryMusic(store, empty.id, empty.revision, "clear-step", { sourceStart: 79, duration: 4 })).rejects.toThrow(/inside both/);
  const locked = await store.edit(empty.id, empty.revision, [{ type: "update_track", trackId: "music", changes: { locked: true } }]);
  await expect(addLibraryMusic(store, locked.id, locked.revision, "clear-step")).rejects.toThrow(/unlocked/);
}, 60000);

it("exposes the free library and a dry-run default through real CLI and MCP", async () => {
  const cli = JSON.parse((await runProcess(process.execPath, ["dist/cli/index.js", "music", "list", "--root", root, "--json"])).stdout);
  expect(cli.tracks.map((m: { id: string }) => m.id)).toEqual(MUSIC_TRACKS.map(m => m.id));
  const store = new ProjectStore(path.join(root, "mcp")), project = await store.create(film());
  const client = new Client({ name: "music-contract", version: "1" }), server = createLocalMcpServer(store), [transport, peer] = InMemoryTransport.createLinkedPair();
  await server.connect(transport); await client.connect(peer);
  try {
    const list = await client.callTool({ name: "list_music_tracks", arguments: {} }); expect(list.structuredContent).toMatchObject({ tracks: MUSIC_TRACKS });
    const plan = await client.callTool({ name: "add_library_music", arguments: { project_id: project.id, revision: project.revision, music_id: "clear-step" } });
    expect(plan.isError).not.toBe(true); expect(plan.structuredContent).toMatchObject({ dryRun: true }); expect(await store.get(project.id)).toEqual(project);
  } finally { await client.close(); await server.close(); }
});

it("lets a Studio user hear the real preview, add music and recover the saved audio", async () => {
  const store = new ProjectStore(path.join(root, "studio")), voiceFile = path.join(root, "studio-voice.wav"); await writeFile(voiceFile, quietAudio());
  let project = await store.create(film());
  project = (await store.addAsset(project.id, project.revision, voiceFile, { id: "voice" })).project;
  project = await store.edit(project.id, project.revision, [{ type: "add_clip", clip: clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", start: .5, duration: 3 }) }]);
  const studio = await startStudio(store.root, { port: 0 });
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } }), errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click();
    await page.getByLabel("Included music track").selectOption("open-lane");
    const preview = page.getByLabel("Music preview"); await preview.evaluate((element: HTMLAudioElement) => element.play());
    await page.waitForFunction(() => { const a = document.querySelector('audio[aria-label="Music preview"]') as HTMLAudioElement; return a.currentTime > .2 && !a.error; });
    await preview.evaluate((element: HTMLAudioElement) => element.pause());
    await page.getByRole("button", { name: "Add music · Free" }).click();
    await page.getByText("Music added. Choose the voice and music below to measure their balance.", { exact: true }).waitFor();
    const saved = await store.get(project.id); expect(saved.timeline.clips.some(c => c.trackId === "music" && c.assetId?.startsWith("music-open-lane"))).toBe(true);
    await page.reload(); await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click();
    expect(await page.getByLabel("Music clips", { exact: true }).locator("option").allTextContents()).toContain("Open Lane · 0.0s");
    const music = saved.assets.find(a => a.id.startsWith("music-open-lane"))!;
    const response = await page.request.get(`${studio.url}/api/assets/${music.sha256}`); expect(response.status()).toBe(200); expect(hashBytes(await response.body())).toBe(music.sha256);
    if (process.env.TEST_MUSIC_SCREENSHOT) await page.screenshot({ path: process.env.TEST_MUSIC_SCREENSHOT });
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); }
}, 60000);
