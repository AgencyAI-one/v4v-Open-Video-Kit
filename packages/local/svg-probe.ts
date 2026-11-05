import { open, readFile, stat } from "node:fs/promises";
import { chromium } from "playwright";
import { KitError } from "./errors.js";
import type { MediaProbe } from "./probe.js";

/** Decode SVG as an image, never as an executable document or through FFprobe. */
export async function probeSvg(file: string): Promise<MediaProbe | undefined> {
  const handle = await open(file, "r"), header = Buffer.alloc(65536);
  let length: number;
  try { length = (await handle.read(header, 0, header.length, 0)).bytesRead; } finally { await handle.close(); }
  if (!/<svg(?:\s|>)/i.test(header.subarray(0, length).toString("utf8")) && !/\.svg$/i.test(file)) return;
  if ((await stat(file)).size > 8 * 1024 * 1024) throw new KitError("INVALID_INPUT", "SVG files must be at most 8 MiB.");
  const data = (await readFile(file)).toString("base64");
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => route.abort());
    const size = await page.evaluate(data => new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image(), timer = setTimeout(() => reject(new Error("SVG image decoding timed out.")), 5000);
      image.onload = () => { clearTimeout(timer); resolve({ width: image.naturalWidth, height: image.naturalHeight }); };
      image.onerror = () => { clearTimeout(timer); reject(new Error("SVG is not a readable, self-contained image.")); };
      image.src = `data:image/svg+xml;base64,${data}`;
    }), data);
    if (!(size.width > 0 && size.height > 0) || size.width * size.height > 40_000_000) throw new Error("SVG dimensions must be positive and at most 40 megapixels.");
    return { kind: "image", duration: 0, ...size, hasAudio: false, codec: "svg", mimeType: "image/svg+xml" };
  } catch (error) { throw new KitError("INVALID_INPUT", error instanceof Error ? error.message : "Cannot decode SVG image."); }
  finally { await browser.close(); }
}
