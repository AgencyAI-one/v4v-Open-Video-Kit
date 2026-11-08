import { it, expect } from "vitest";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { runProcess } from "../packages/local/process.js";

it("decodes forward clips once while matching random access at trims, backwards seeks and overlapping source times", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "kit-sequential-")), source = path.join(directory, "source.mp4");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=4", "-c:v", "libx264", "-g", "90", "-pix_fmt", "yuv420p", source]);
  const video = await readFile(source);
  const bundle = await build({ stdin: { contents: `import {EditorResources} from './packages/renderer/render.ts'; window.TestResources=EditorResources;`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "iife", platform: "browser", alias: { os: "./packages/renderer/browser-os.ts" } });
  const server = createServer((req, res) => {
    if (req.url === "/bundle.js") { res.setHeader("Content-Type", "text/javascript"); res.end(bundle.outputFiles[0].contents); }
    else if (req.url === "/source.mp4") { res.setHeader("Content-Type", "video/mp4"); res.end(video); }
    else { res.setHeader("Content-Type", "text/html"); res.end('<!doctype html><script src="/bundle.js"></script>'); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
    const result = await page.evaluate(async () => {
      const Resources = (window as unknown as { TestResources: typeof import("../packages/renderer/render.js").EditorResources }).TestResources;
      const resources = new Resources([{ id: "v", kind: "video", name: "Original", url: "/source.mp4", duration: 4 }]);
      const decode = VideoDecoder.prototype.decode; let decoded = 0;
      VideoDecoder.prototype.decode = function (chunk) { decoded++; return decode.call(this, chunk); };
      const times = Array.from({ length: 75 }, (_, n) => .6333333333 + n / 30);
      const resource = await resources.get("v"), reference: string[] = [];
      const canvas = document.createElement("canvas"); canvas.width = 64; canvas.height = 36; const context = canvas.getContext("2d")!;
      async function hash(image: CanvasImageSource | undefined) {
        if (!image) return "missing";
        context.clearRect(0, 0, 64, 36); context.drawImage(image, 0, 0, 64, 36);
        return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", context.getImageData(0, 0, 64, 36).data))).join(",");
      }
      try {
        decoded = 0;
        for (const time of times) reference.push(await hash((await resource.sink!.getCanvas(time))?.canvas));
        const randomDecoded = decoded; decoded = 0;
        const actual: string[] = [];
        for (const time of times) actual.push(await hash(await resources.videoFrame("v", time, "main")));
        const sequentialDecoded = decoded;
        let overlapCorrect = true;
        for (const [key, time] of [["main", 1.4999999999666667], ["overlay", .5], ["main", 1.5], ["overlay", .5333333333333333], ["main", .49], ["main", 2.8]] as const) {
          const expected = await hash((await resource.sink!.getCanvas(time))?.canvas);
          overlapCorrect &&= expected === await hash(await resources.videoFrame("v", time, key));
        }
        return { matching: actual.every((value, i) => value === reference[i]), overlapCorrect, randomDecoded, sequentialDecoded };
      } finally { resources.dispose(); VideoDecoder.prototype.decode = decode; }
    });
    expect(result.matching).toBe(true); expect(result.overlapCorrect).toBe(true);
    expect(result.sequentialDecoded).toBeLessThan(result.randomDecoded / 4);
  } finally { await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(directory, { recursive: true, force: true }); }
}, 60000);
