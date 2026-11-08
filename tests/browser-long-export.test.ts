import { it, expect } from "vitest";
import { build } from "esbuild";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { quietAudio } from "./fixtures/quiet-audio.js";

it("streams an hour to disk with bounded audio buffers and preserves sound in MP4", async () => {
  const bundle = await build({ stdin: { contents: `import {exportEditorVideoToStream} from './packages/renderer/render.ts'; import { Input, BlobSource, ALL_FORMATS } from 'mediabunny'; window.testKit={exportEditorVideoToStream,Input,BlobSource,ALL_FORMATS};`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "iife", platform: "browser", alias: { os: "./packages/renderer/browser-os.ts" } });
  const wav = quietAudio();
  const server = createServer((request, response) => {
    if (request.url === "/bundle.js") { response.setHeader("Content-Type", "text/javascript"); response.end(bundle.outputFiles[0].contents); }
    else if (request.url === "/voice.wav") { response.setHeader("Content-Type", "audio/wav"); response.end(wav); }
    else { response.setHeader("Content-Type", "text/html"); response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' data: blob:"); response.end('<!doctype html><script src="/bundle.js"></script>'); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
  try {
    const page = await browser.newPage(), errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}`);
    const timeline = { ...emptyTimeline(), version: 2, width: 128, height: 128, fps: 24, clips: [
      clipSchema.parse({ id: "image", kind: "image", trackId: "visual", assetId: "image", start: 0, duration: 3600 }),
      clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: "voice", start: 3597, duration: 3 }),
    ] };
    const result = await page.evaluate(async timeline => {
      const api = (window as unknown as { testKit: typeof import("../packages/renderer/render.js") & typeof import("mediabunny") }).testKit;
      let maximumBufferSeconds = 0, maximumMixSeconds = 0, maximumChunkBytes = 0, writes = 0;
      const originalBuffer = AudioBuffer, originalOffline = OfflineAudioContext;
      window.AudioBuffer = new Proxy(originalBuffer, { construct(target, args) { maximumBufferSeconds = Math.max(maximumBufferSeconds, args[0].length / args[0].sampleRate); return Reflect.construct(target, args); } });
      window.OfflineAudioContext = new Proxy(originalOffline, { construct(target, args) { maximumMixSeconds = Math.max(maximumMixSeconds, args[1] / args[2]); return Reflect.construct(target, args); } });
      const canvas = document.createElement("canvas"); canvas.width = 128; canvas.height = 128; const ctx = canvas.getContext("2d")!; ctx.fillStyle = "#e25134"; ctx.fillRect(0, 0, 128, 128);
      const image = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!))), voice = await (await fetch("/voice.wav")).blob();
      const folder = await navigator.storage.getDirectory(), handle = await folder.getFileHandle("hour.mp4", { create: true }), writable = await handle.createWritable();
      let closed = false;
      const stream = new WritableStream({ write: async (chunk: import("mediabunny").StreamTargetChunk) => { writes++; maximumChunkBytes = Math.max(maximumChunkBytes, chunk.data.byteLength); await writable.write(chunk); }, close: async () => { await writable.close(); closed = true; } });
      await api.exportEditorVideoToStream(timeline as import("../packages/core/schema.js").Timeline, [{ id: "image", kind: "image", name: "Image", duration: 0, url: "local:image" }, { id: "voice", kind: "audio", name: "Voice", duration: 3, url: "local:voice" }], stream, { format: "mp4", bitrate: 500000, resolver: async item => item.id === "image" ? image : voice });
      if (!closed) await writable.close();
      const file = await handle.getFile(), input = new api.Input({ source: new api.BlobSource(file), formats: api.ALL_FORMATS });
      const duration = await input.computeDuration(), audio = await input.getPrimaryAudioTrack(), video = await input.getPrimaryVideoTrack();
      const answer = { duration, hasAudio: Boolean(audio), width: video?.displayWidth, size: file.size, maximumBufferSeconds, maximumMixSeconds, maximumChunkBytes, writes };
      input.dispose(); return answer;
    }, timeline);
    expect(result.duration).toBeCloseTo(3600, 0); expect(result.hasAudio).toBe(true); expect(result.width).toBe(128);
    expect(result.maximumBufferSeconds).toBeLessThanOrEqual(4.01); expect(result.maximumMixSeconds).toBeLessThanOrEqual(4.01);
    expect(result.maximumChunkBytes).toBeLessThanOrEqual(1024 * 1024); expect(result.writes).toBeGreaterThan(1); expect(result.size).toBeGreaterThan(10000); expect(errors).toEqual([]);
    console.log("Hour browser export:", result);
  } finally { await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
}, 300000);
