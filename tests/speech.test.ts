import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SpeechService, compareTranscript, parseVoiceRequest, voiceRequestSchema } from "../packages/speech/index.js";
import { registerSpeechTools } from "../packages/speech/mcp.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes, jsonBytes } from "../packages/local/files.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";

const ports = vi.hoisted(() => ({ modelReady: true, audio: "", invalidTimes: false, block: false }));
vi.mock("node:child_process", async original => {
  const actual = await original<typeof import("node:child_process")>();
  return { ...actual, spawn: (...args: Parameters<typeof actual.spawn>) => {
    if (Array.isArray(args[1]) && args[1].some(arg => String(arg).endsWith("speech/worker.js") || String(arg).endsWith("speech\\worker.js"))) {
      const worker = new EventEmitter() as EventEmitter & { pid: number; unref: () => void }; worker.pid = process.pid; worker.unref = () => undefined; queueMicrotask(() => worker.emit("spawn")); return worker;
    }
    return actual.spawn(...args);
  } };
});
vi.mock("../packages/speech/runtime.js", async original => {
  const actual = await original<typeof import("../packages/speech/runtime.js")>();
  return { ...actual, verifySpeechModel: async () => { if (!ports.modelReady) throw new Error("Fixture model missing"); return "/controlled-model-fixture"; }, speechProcess: async (_command: string, args: string[], options: { signal?: AbortSignal }) => {
    if (args[0] === "-c") return { stdout: "1.8.0 1.2.1", stderr: "" };
    if (options.signal?.aborted) throw new Error("cancelled");
    if (ports.block) await new Promise<void>((resolve, reject) => options.signal?.addEventListener("abort", () => reject(new Error("cancelled")), { once: true }));
    const request = JSON.parse(await readFile(args[1], "utf8"));
    if (request.engine === "piper") { await copyFile(ports.audio, request.output); return { stdout: "{}", stderr: "WARNING: controlled model warning" }; }
    return { stdout: JSON.stringify({ language: request.language, text: "Вітаю друже", cues: [{ text: "Вітаю друже", start: .25, end: 1.75, words: [{ text: "Вітаю", start: .25, end: .75 }, { text: "друже", start: 1, end: 1.75 }] }], words: [{ text: "Вітаю", start: .25, end: .75, probability: .9 }, { text: "друже", start: 1, end: ports.invalidTimes ? 20 : 1.75, probability: .8 }], warnings: [], inference_seconds: .01 }), stderr: "" };
  } };
});

let directory: string, store: ProjectStore, speech: SpeechService;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-speech-test-")); ports.audio = path.join(directory, "controlled-signal.wav");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2:sample_rate=16000", "-c:a", "pcm_s16le", ports.audio]);
});
beforeEach(async () => { ports.modelReady = true; ports.invalidTimes = false; ports.block = false; store = await new ProjectStore(await mkdtemp(path.join(directory, "workspace-"))).init(); speech = new SpeechService(store.root); });
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

describe("speech lifecycle with controlled inference fixtures (not voice quality)", () => {
  it("keeps exact operation receipts, actual WAV, revision conflicts and portable audio", async () => {
    const input = { operation_id: "voice-1", language: "uk", text: "Власний тест" };
    const first = await speech.voice(input); expect(first.status).toBe("queued");
    expect(await speech.voice(input)).toEqual(first);
    await expect(speech.voice({ ...input, text: "Changed" })).rejects.toMatchObject({ code: "CONFLICT" });
    await speech.execute(first.id);
    const completed = await speech.get(first.id); expect(completed.status).toBe("completed"); expect(completed.result).toMatchObject({ duration: 2, sha256: hashBytes(await readFile(ports.audio)) }); expect(completed.result?.warnings.join(" ")).toContain("controlled model warning");
    const project = await store.create(emptyTimeline(), "film");
    const imported = await speech.attach(store, first.id, project.id, project.revision); expect(imported.project.revision).toBe(2);
    await expect(speech.attach(store, first.id, project.id, 1)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await speech.attach(store, first.id, project.id, 2)).project.revision).toBe(2);
    const p = await store.get(project.id); p.timeline.clips.push(clipSchema.parse({ id: "voice", kind: "audio", trackId: p.timeline.tracks.find(t => t.kind === "audio")!.id, assetId: imported.assetId, start: 0, duration: 2 }));
    await store.update(project.id, 2, p.timeline);
    const bundle = await exportProjectArchive(store, project.id), copy = await importProjectArchive(store, bundle, "portable");
    expect(copy.assets[0].sha256).toBe(completed.result?.sha256); expect(copy.assets[0].provenance?.source).toContain("local-speech:");
    await writeFile((await speech.audio(first.id)).file, "tampered"); await expect(speech.audio(first.id)).rejects.toMatchObject({ code: "MISSING_ASSET" });
  });
  it("transcribes a frozen source and maps measured words through trim and speed", async () => {
    let p = await store.create(emptyTimeline(), "captions"); const imported = await store.addAsset(p.id, p.revision, ports.audio); p = imported.project;
    p.timeline.clips.push(clipSchema.parse({ id: "source", kind: "audio", trackId: p.timeline.tracks.find(t => t.kind === "audio")!.id, assetId: imported.asset.id, start: 3, trimStart: .25, duration: .75, speed: 2 })); p = await store.update(p.id, p.revision, p.timeline);
    const run = await speech.transcribe({ operation_id: "stt-1", language: "uk", reference_text: "Вітаю, друже!" }, { asset: imported.asset, file: await store.assetPath(p, imported.asset.id) });
    await speech.execute(run.id); const job = await speech.get(run.id); expect(job.status, JSON.stringify(job.error)).toBe("completed"); expect(job.result?.comparison).toEqual({ referenceWords: 2, errors: 0, wer: 0 });
    await expect(speech.captions(store, run.id, p.id, p.revision - 1, "source")).rejects.toMatchObject({ code: "CONFLICT" });
    const updated = await speech.captions(store, run.id, p.id, p.revision, "source"), text = updated.timeline.clips.find(c => c.kind === "text")!;
    expect(text.start).toBe(3); expect(text.duration).toBe(.75); expect(text.wordTimings.map(w => [w.text, w.start, w.end])).toEqual([["Вітаю", 0, .25], ["друже", .375, .75]]);
    ports.invalidTimes = true; await speech.transcribe({ operation_id: "bad-time", language: "uk" }, { asset: imported.asset, file: await store.assetPath(p, imported.asset.id) }); await speech.execute("bad-time"); expect((await speech.get("bad-time")).status).toBe("failed");
  });
  it("bounds concurrency, cancels a real running lifecycle and rejects changed queued inputs", async () => {
    const input = { operation_id: "a", language: "uk", text: "Тест" };
    await speech.voice(input); await speech.voice({ ...input, operation_id: "b" });
    await expect(speech.voice({ ...input, operation_id: "c" })).rejects.toMatchObject({ code: "CONFLICT" });
    ports.block = true; const running = speech.execute("a");
    await new Promise(resolve => setTimeout(resolve, 100)); await speech.cancel("a"); await running; expect((await speech.get("a")).status).toBe("cancelled"); ports.block = false;
    await writeFile(path.join(await speech.directory("b"), "request.json"), JSON.stringify({ ...input, operation_id: "b", text: "tampered", model: "piper-lada-uk" })); await speech.execute("b"); expect((await speech.get("b")).error?.message).toContain("changed");
    ports.modelReady = false; await expect(speech.voice({ ...input, operation_id: "missing" })).rejects.toThrow("missing");
    expect(voiceRequestSchema.safeParse({ ...input, language: "en", model: "piper-lada-uk" }).success).toBe(false);
  });
  it("selects language defaults without changing legacy receipts and rejects mismatched voices", async () => {
    const old = { operation_id: "legacy", text: "Власний тест", language: "uk" };
    expect(jsonBytes(parseVoiceRequest(old))).toEqual(jsonBytes({ ...old, model: "piper-lada-uk" }));
    const legacy = await speech.voice(old);
    expect(legacy.requestHash).toBe(hashBytes(jsonBytes({ kind: "voice", input: { ...old, model: "piper-lada-uk" }, source: null })));
    expect(await speech.voice({ ...old, model: "piper-lada-uk" })).toEqual(legacy);
    await speech.execute(legacy.id);
    const english = await speech.voice({ operation_id: "english", language: "en", text: "Actual English request" });
    expect(english.model).toBe("piper-ljspeech-en"); await speech.execute(english.id);
    expect(JSON.parse(await readFile(path.join(await speech.directory(english.id), "inference.json"), "utf8"))).toMatchObject({ language: "en", model: expect.stringContaining("en_US-ljspeech-medium.onnx") });
    const tetiana = await speech.voice({ operation_id: "tetiana", language: "uk", model: "piper-tetiana-uk", text: "Інший голос" });
    await speech.execute(tetiana.id); expect((await speech.get(tetiana.id)).status).toBe("completed");
    await expect(speech.voice({ ...old, model: "piper-ljspeech-en" })).rejects.toThrow("language");
    await expect(speech.voice({ operation_id: "english", language: "en", text: "Changed" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await speech.status()).voices.map(v => v.model)).toEqual(["piper-lada-uk", "piper-tetiana-uk", "piper-ljspeech-en"]);
    ports.modelReady = false; expect((await speech.status()).voices).toEqual([]);
  });
  it("exposes free discovery and background speech through the MCP protocol", async () => {
    const server = new McpServer({ name: "speech-test", version: "1" }); registerSpeechTools(server, store);
    const client = new Client({ name: "speech-test-client", version: "1" }), [left, right] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(left), client.connect(right)]);
    try {
      expect((await client.listTools()).tools.map(t => t.name)).toContain("transcribe_editor_media");
      const guide = await client.callTool({ name: "get_speech_guide", arguments: {} }); expect(guide.isError).not.toBe(true); expect(JSON.stringify(guide)).toContain("spendsCredits");
      const started = await client.callTool({ name: "synthesize_editor_voice", arguments: { operation_id: "mcp-voice", language: "uk", text: "Перевірка MCP" } }); expect(started.isError).not.toBe(true);
      await speech.execute("mcp-voice"); const result = await client.callTool({ name: "get_speech_run", arguments: { run_id: "mcp-voice" } }); expect(result.structuredContent).toMatchObject({ status: "completed" });
      const bad = await client.callTool({ name: "synthesize_editor_voice", arguments: { operation_id: "mcp-voice", language: "uk", text: "Інший текст" } }); expect(bad.isError).toBe(true);
      const mismatch = await client.callTool({ name: "synthesize_editor_voice", arguments: { operation_id: "bad-language", language: "en", model: "piper-tetiana-uk", text: "Mismatch" } }); expect(mismatch.isError).toBe(true);
      const english = await client.callTool({ name: "synthesize_editor_voice", arguments: { operation_id: "mcp-english", language: "en", text: "English voice" } }); expect(english.structuredContent).toMatchObject({ model: "piper-ljspeech-en", language: "en" });
    } finally { await client.close(); await server.close(); }
  });
  it("reports normalized lexical differences without claiming phonetic alignment", () => {
    expect(compareTranscript("Це український проєкт.", "Ти український проєкт!")).toEqual({ referenceWords: 3, errors: 1, wer: 1 / 3 });
    expect(compareTranscript("", "anything")).toBeUndefined();
  });
  it("creates voice, imports the actual asset and captions the selected clip through Studio", async () => {
    const studio = await startStudio(store.root, { port: 0 }), browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
    try {
      const p = await store.create({ ...emptyTimeline(), version: 2, width: 320, height: 320, clips: [clipSchema.parse({ id: "intro", kind: "motion", trackId: "visual", start: 0, duration: 3, motion: { blockId: "title", props: { title: "Власний тест" } } })] }, "studio-speech");
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.goto(`${studio.url}/video-editor?project=${p.id}`);
      await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click(); await page.getByText("Local voiceover", { exact: true }).click();
      await page.getByLabel("Voice", { exact: true }).selectOption("piper-ljspeech-en");
      await page.getByLabel("Voiceover script · English").fill("Hello friend");
      const response = page.waitForResponse(r => r.url().endsWith("/api/kit/speech") && r.request().method() === "POST");
      await page.getByRole("button", { name: "Create voice · local", exact: true }).click(); const voice = await (await response).json(); expect(voice.status).toBe("queued"); expect(voice).toMatchObject({ model: "piper-ljspeech-en", language: "en" });
      await speech.execute(voice.id); await page.getByRole("button", { name: "Add voice to timeline", exact: true }).waitFor();
      await page.getByRole("button", { name: "Add voice to timeline", exact: true }).click();
      await page.getByLabel("Editor tools").getByRole("button", { name: "Captions", exact: true }).click();
      await page.getByText("Recognize speech locally with Whisper.", { exact: false }).waitFor();
      await page.getByRole("combobox", { name: /^Language/ }).selectOption("en");
      const transcribed = page.waitForResponse(r => r.url().endsWith("/api/video-editor/captions") && r.request().method() === "POST");
      await page.getByRole("button", { name: "Generate captions · 0 credits", exact: true }).click(); const request = await (await transcribed).json(); expect((await speech.get(request.runId)).language).toBe("en");
      await speech.execute(request.runId); await page.getByText("Captions added", { exact: true }).waitFor();
      await expect.poll(async () => (await store.get(p.id)).timeline.clips.filter(c => c.wordTimings.length).length, { timeout: 10000 }).toBe(1);
      const saved = await store.get(p.id); expect(saved.assets).toHaveLength(1); expect(saved.timeline.clips.find(c => c.kind === "audio")?.duration).toBe(2);
      await page.reload(); await page.getByLabel("Editor tools").getByRole("button", { name: "Audio", exact: true }).click(); await page.getByText("Local voiceover", { exact: true }).click(); await page.getByRole("button", { name: "Add voice to timeline", exact: true }).waitFor();
    } finally { await browser.close(); await studio.close(); }
  }, 60000);
});
