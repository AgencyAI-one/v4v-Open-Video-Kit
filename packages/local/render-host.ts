import { createServer, type ServerResponse, type IncomingMessage } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright";
import { type EditorMedia } from "../core/schema.js";
import { ProjectStore, type RenderSnapshot } from "./project-store.js";
import { inside } from "./files.js";
import { hasHtmlMotion } from "../renderer/composition-host.js";
import { KitError } from "./errors.js";

export const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export async function serveFile(req: IncomingMessage, res: ServerResponse, file: string, mime: string) {
  if (mime === "image/svg+xml") res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  const size = (await stat(file)).size;
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  if (range && (start >= size || end < start)) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); res.end(); return; }
  res.writeHead(range ? 206 : 200, { "Content-Type": mime, "Content-Length": Math.max(0, end - start + 1), "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}) });
  if (req.method === "HEAD") { res.end(); return; }
  const stream = createReadStream(file, { start, ...(size ? { end } : {}) }); stream.on("error", () => res.destroy()); res.on("close", () => stream.destroy()); stream.pipe(res);
}
export type FrameSession = { page: Page; browserVersion: string; frame: (time: number) => Promise<Buffer>; batch: (times: number[]) => Promise<Buffer[]>; metrics: () => { backend: "dom" | "canvas"; capturedFrames: number; reusedFrames: number }; close: () => Promise<void> };
/** A private, short-lived asset origin. The browser cannot request external URLs. */
export async function openFrameSession(store: ProjectStore, snapshot: RenderSnapshot, signal?: AbortSignal): Promise<FrameSession> {
  const timeline = snapshot.timeline, hidden = new Set(timeline.tracks.filter(track => track.hidden || track.kind === "audio").map(track => track.id));
  const visible = timeline.clips.filter(clip => !hidden.has(clip.trackId) && clip.kind !== "audio");
  const byId = new Map(visible.map(clip => [clip.id, clip]));
  const assetsById = new Map(snapshot.assets.map(asset => [asset.id, asset]));
  const joins = (timeline.transitions ?? []).flatMap(transition => {
    const next = byId.get(transition.toClipId);
    return next ? [{ start: next.start - transition.duration / 2, end: next.start + transition.duration / 2 }] : [];
  });
  const staticKey = (time: number) => {
    if (joins.some(join => time >= join.start && time < join.end)) return undefined;
    const active = visible.filter(clip => time >= clip.start && time < clip.start + clip.duration);
    for (const clip of active) {
      if (clip.fadeIn || clip.fadeOut || clip.animations?.length || clip.effects?.some(effect => effect.enabled && effect.id === "grain" && effect.amount !== 0)) return undefined;
      if (clip.kind === "image") continue;
      const overview = clip.motion?.blockId === "library" && clip.motion.props.recipeId === "overview-lens";
      if (!overview) return undefined;
      const ids = clip.motion?.props.assetIds;
      const assetId = Array.isArray(ids) && typeof ids[0] === "string" ? ids[0] : clip.motion?.mediaAssetId;
      if (!assetId || assetsById.get(assetId)?.kind !== "image") return undefined;
      const title = clip.motion?.props.title;
      const words = typeof title === "string" ? title.trim().split(/\s+/).filter(Boolean).length : 0;
      if (clip.motion?.props.intensity !== 0 && time - clip.start + (clip.motion?.timeOffset ?? 0) < .28 + Math.max(0, words - 1) * .12) return undefined;
    }
    return JSON.stringify(active.map(clip => clip.id));
  };
  const token = randomBytes(24).toString("hex"), assets = new Map<string, { path: string; mime: string }>();
  for (const asset of snapshot.assets) assets.set(asset.id, { path: await store.assetPath(snapshot, asset.id), mime: asset.mimeType });
  const server = createServer(async (req, res) => {
    try {
      if (!req.url || !["GET", "HEAD"].includes(req.method || "")) { res.writeHead(405).end(); return; }
      const url = new URL(req.url, "http://localhost"), pathname = decodeURIComponent(url.pathname);
      if (pathname === `/${token}/`) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; font-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; frame-src 'self'"); res.end(`<html><body style="margin:0"><canvas id="canvas"></canvas><div id="composition"></div><script src="/${token}/renderer.js"></script></body></html>`); return; }
      if (/^\/hyperframes\/(runner\.html|runner\.js|runtime\.js)$/.test(pathname)) { await serveFile(req, res, path.join(packageRoot, "public", pathname.slice(1)), pathname.endsWith(".html") ? "text/html; charset=utf-8" : "text/javascript"); return; }
      if (pathname === `/${token}/renderer.js`) { await serveFile(req, res, path.join(packageRoot, "dist/browser/renderer.js"), "text/javascript"); return; }
      if (pathname.startsWith(`/${token}/assets/`)) { const asset = assets.get(pathname.slice(`/${token}/assets/`.length)); if (asset) { await serveFile(req, res, asset.path, asset.mime); return; } }
      if (/^\/codecs\/hevc-decode\.(js|wasm)$/.test(pathname)) { await serveFile(req, res, await inside(path.join(packageRoot, "public"), pathname.slice(1)), pathname.endsWith('.wasm') ? 'application/wasm' : 'application/javascript'); return; }
      if (/^\/fonts\/editor\/[a-z0-9-]+\.woff2$/.test(pathname)) { await serveFile(req, res, await inside(path.join(packageRoot, "public"), pathname.slice(1)), "font/woff2"); return; }
      res.writeHead(404).end();
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address(); if (!address || typeof address === "string") throw new KitError("IO_ERROR", "Could not start the render host.");
  const origin = `http://127.0.0.1:${address.port}`;
  let browser: Browser | undefined, closed = false;
  const close = async () => { if (closed) return; closed = true; signal?.removeEventListener("abort", abort); await browser?.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); };
  const abort = () => { void close(); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    if (signal?.aborted) throw new KitError("CANCELLED", "Render cancelled.", 499);
    // Trusted bundled scenes need software WebGL when headless Chromium has no GPU.
    browser = await chromium.launch({ headless: true, executablePath: process.env.V4V_CHROMIUM || undefined, args: ["--disable-dev-shm-usage", "--force-color-profile=srgb", "--enable-unsafe-swiftshader", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] });
    if (closed || signal?.aborted) { await browser.close(); throw new KitError("CANCELLED", "Render cancelled.", 499); }
    const context = await browser.newContext({ viewport: { width: snapshot.timeline.width, height: snapshot.timeline.height }, deviceScaleFactor: 1, reducedMotion: "reduce", locale: "en-US", timezoneId: "UTC" });
    // Playwright's built-in blocker reads a forbidden getter inside opaque frames.
    // Block registration in ordinary frames too, while respecting the sandbox's own prohibition.
    await context.addInitScript(() => { try { if (navigator.serviceWorker) navigator.serviceWorker.register = async () => { throw new Error("Service workers are disabled in render sessions."); }; } catch { /* Opaque-origin sandbox already forbids service workers. */ } });
    await context.route("**/*", route => { const url = new URL(route.request().url()); return url.origin === origin ? route.continue() : route.abort("blockedbyclient"); });
    const page = await context.newPage(); page.setDefaultTimeout(30000);
    await page.goto(`${origin}/${token}/`, { waitUntil: "load" });
    const media: EditorMedia[] = snapshot.assets.map(a => ({ id: a.id, kind: a.kind, name: a.name, duration: a.duration, width: a.width, height: a.height, url: `${origin}/${token}/assets/${encodeURIComponent(a.id)}` }));
    await page.evaluate(async ({ timeline, media }) => { await window.__v4vKit.prepare(timeline, media); await document.fonts.ready; }, { timeline: snapshot.timeline, media });
    const htmlCapture = hasHtmlMotion(snapshot.timeline) ? await context.newCDPSession(page) : undefined;
    let previousKey: string | undefined, previousFrame: Buffer | undefined, capturedFrames = 0, reusedFrames = 0;
    const frame = async (time: number) => {
      if (signal?.aborted) throw new KitError("CANCELLED", "Render cancelled.", 499);
      if (htmlCapture) {
        const key = await page.evaluate(async t => { await window.__v4vKit.frame(t); return window.__v4vKit.frameSignature(); }, time);
        if (key && previousKey === key && previousFrame) { reusedFrames++; return Buffer.from(previousFrame); }
        // The composition has a fixed viewport and no browser-clock animation. Capture it
        // directly instead of spending two stability frames locating the same rectangle.
        const result = await htmlCapture.send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false, optimizeForSpeed: true, clip: { x: 0, y: 0, width: snapshot.timeline.width, height: snapshot.timeline.height, scale: 1 } });
        capturedFrames++; previousKey = key; previousFrame = Buffer.from(result.data, "base64"); return Buffer.from(previousFrame);
      }
      const data = await page.evaluate(async t => { await window.__v4vKit.frame(t); return (document.getElementById("canvas") as HTMLCanvasElement).toDataURL("image/png").split(",")[1]; }, time);
      capturedFrames++; return Buffer.from(data, "base64");
    };
    let canvasKey: string | undefined, canvasFrame: Buffer | undefined;
    const batch = async (times: number[]) => {
      if (htmlCapture) { const result: Buffer[] = []; for (const time of times) result.push(await frame(time)); return result; }
      if (signal?.aborted) throw new KitError("CANCELLED", "Render cancelled.", 499);
      const keys = times.map(staticKey), captures = times.filter((_, index) => keys[index] === undefined || keys[index] !== (index === 0 ? canvasKey : keys[index - 1]));
      // Amortize the browser transport without retaining an entire movie in memory.
      const data = captures.length ? await page.evaluate(async times => {
        const result: string[] = [];
        for (const time of times) {
          await window.__v4vKit.frame(time);
          result.push((document.getElementById("canvas") as HTMLCanvasElement).toDataURL("image/png").split(",")[1]);
        }
        return result;
      }, captures) : [];
      let captureIndex = 0;
      return keys.map(key => {
        if (key === undefined || key !== canvasKey || !canvasFrame) {
          canvasFrame = Buffer.from(data[captureIndex++], "base64");
          capturedFrames++;
        } else reusedFrames++;
        canvasKey = key;
        return Buffer.from(canvasFrame);
      });
    };
    return { page, browserVersion: browser.version(), frame, batch, metrics: () => ({ backend: htmlCapture ? "dom" : "canvas", capturedFrames, reusedFrames }), close };
  } catch (error) { await close(); throw error; }
}

/** Bound queued raw pixels to 16 MiB (at least one frame), never the whole timeline. */
export async function* renderFrames(session: FrameSession, start: number, end: number, fps: number, width: number, height: number, signal: AbortSignal) {
  const count = session.metrics().backend === "dom" ? 1 : Math.max(1, Math.min(16, Math.floor(16 * 1024 ** 2 / (width * height * 4))));
  for (let first = start; first < end; first += count) {
    signal.throwIfAborted();
    const times = Array.from({ length: Math.min(count, end - first) }, (_, index) => (first + index) / fps);
    const frames = await session.batch(times);
    for (const [index, bytes] of frames.entries()) { signal.throwIfAborted(); yield { frame: first + index, bytes }; }
  }
}
