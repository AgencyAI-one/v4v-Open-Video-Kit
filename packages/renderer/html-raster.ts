import manifest from "../core/font-manifest.js";
import { creativeStyle } from "../core/library.js";
import { editorFontCss, type EditorFontId } from "../core/fonts.js";
import type { EditorClip, Timeline } from "../core/schema.js";
import { createHtmlMotion, type HtmlMotionInstance } from "./html-motion.js";
import type { EditorResources } from "./render.js";

const fontStyles = new Map<EditorFontId, Promise<string>>();
const probeWidth = 640, probeHeight = 64;
function fontProbe(id: EditorFontId) {
  const font = manifest.find(font => font.id === id);
  const ranges = font?.faces.flatMap(face => face.unicodeRange.split(",").map(range => range.trim().slice(2).split("-").map(value => parseInt(value, 16))));
  // A primary font need not include every currency glyph. Probe only declared
  // coverage; otherwise OS-specific fallback fonts falsely look like failed loading.
  return [..."ЇїҐґ Аа Āā £€₴"].filter(char => !ranges || ranges.some(([from, to = from]) => char.codePointAt(0)! >= from && char.codePointAt(0)! <= to)).join("");
}
async function inlineFont(id: EditorFontId) {
  let pending = fontStyles.get(id);
  if (!pending) {
    pending = (async () => {
      const font = manifest.find(font => font.id === id); if (!font) return "";
      return (await Promise.all(font.faces.map(async face => {
        const response = await fetch(face.path); if (!response.ok) throw new Error(`Cannot load ${font.label} for an HTML raster proxy.`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(value => value.toString(16).padStart(2, "0")).join("");
        if (digest !== face.sha256) throw new Error(`Bundled font ${font.label} failed its integrity check.`);
        let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return `@font-face{font-family:${JSON.stringify(font.family)};font-weight:${font.weights.join(" ")};font-style:normal;src:url(data:font/woff2;base64,${btoa(binary)}) format('woff2');unicode-range:${face.unicodeRange}}`;
      }))).join("\n");
    })();
    fontStyles.set(id, pending); void pending.catch(() => { if (fontStyles.get(id) === pending) fontStyles.delete(id); });
  }
  return pending;
}

/** A self-contained image of our reviewed DOM, including licensed fonts and actual media pixels. */
export class HtmlRasterProxy {
  private container: HTMLDivElement;
  private mount: HTMLDivElement;
  private motion: HtmlMotionInstance;
  private font: Promise<string>;
  private fontId: EditorFontId;
  private expectedFont?: Uint8ClampedArray;
  private fontTolerance = 0;
  private queue: Promise<void> = Promise.resolve();
  private previousXml = "";
  private image?: HTMLCanvasElement;
  private disposed = false;
  constructor(clip: EditorClip, timeline: Timeline, resources: EditorResources) {
    this.container = document.createElement("div"); this.container.setAttribute("aria-hidden", "true");
    Object.assign(this.container.style, { position: "fixed", left: "-100000px", top: "0", pointerEvents: "none", contain: "layout style paint" });
    const shadow = this.container.attachShadow({ mode: "closed" }), reset = document.createElement("style"); reset.textContent = ":host{all:initial}*{box-sizing:border-box}canvas{display:block}div{margin:0;padding:0;border:0}";
    this.mount = document.createElement("div"); Object.assign(this.mount.style, { position: "relative", overflow: "hidden" }); shadow.append(reset, this.mount); document.body.append(this.container);
    try { this.motion = createHtmlMotion(this.mount, clip, timeline, resources); }
    catch (error) { this.container.remove(); throw error; }
    const font = clip.motion!.styleOverrides?.font || timeline.style?.overrides?.font || timeline.brand?.font || creativeStyle(clip.motion!.styleId || timeline.style?.id || "signal-type").tokens.font;
    this.fontId = font; this.font = inlineFont(font);
  }
  async prepare() {
    await Promise.all([this.font, this.motion.prepare()]);
    const canvas = document.createElement("canvas"); canvas.width = probeWidth; canvas.height = probeHeight;
    const c = canvas.getContext("2d")!;
    for (const [weight, y] of [[400, 24], [700, 56]]) { c.font = editorFontCss(this.fontId, weight, 24); c.fillText(fontProbe(this.fontId), 0, y); }
    this.expectedFont = c.getImageData(0, 0, probeWidth, probeHeight).data;
    // SVG text and Canvas text can differ slightly at glyph edges. The budget is
    // relative to actual ink, not the mostly empty strip, so missing glyphs fail.
    this.fontTolerance = this.expectedFont.reduce((sum, value) => sum + value, 0) * .01;
  }
  frame(time: number, width: number, height: number) {
    const result = this.queue.then(() => this.render(time, width, height));
    this.queue = result.then(() => undefined, () => undefined); return result;
  }
  private async render(time: number, width: number, height: number) {
    if (this.disposed) throw new Error("HTML raster proxy was disposed.");
    // Clip geometry can extend outside the canvas. Bound the backing image, preserving aspect.
    const scale = Math.min(1, 4096 / Math.max(width, height)), pixelsWide = Math.max(1, Math.ceil(width * scale)), pixelsHigh = Math.max(1, Math.ceil(height * scale));
    Object.assign(this.mount.style, { width: `${width}px`, height: `${height}px` });
    await this.motion.renderAt(time, width, height);
    if (this.disposed) throw new Error("HTML raster proxy was disposed.");
    const clone = this.mount.cloneNode(true) as HTMLElement, originals = [...this.mount.querySelectorAll("canvas")];
    [...clone.querySelectorAll("canvas")].forEach((canvas, index) => {
      const image = document.createElement("img"); image.src = originals[index].toDataURL("image/png"); image.width = originals[index].width; image.height = originals[index].height;
      image.style.cssText = canvas.style.cssText; image.style.display = "block"; canvas.replaceWith(image);
    });
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("width", String(Math.max(probeWidth, pixelsWide))); svg.setAttribute("height", String(pixelsHigh + probeHeight));
    const style = document.createElementNS(svg.namespaceURI, "style"); style.textContent = await this.font; svg.append(style);
    const object = document.createElementNS(svg.namespaceURI, "foreignObject"); object.setAttribute("width", String(width)); object.setAttribute("height", String(height)); object.setAttribute("transform", `scale(${scale})`); object.append(clone); svg.append(object);
    for (const [weight, y] of [[400, 24], [700, 56]]) {
      const text = document.createElementNS(svg.namespaceURI, "text"); text.setAttribute("x", "0"); text.setAttribute("y", String(pixelsHigh + y)); text.setAttribute("style", `font:${editorFontCss(this.fontId, weight, 24)}`); text.textContent = fontProbe(this.fontId); svg.append(text);
    }
    const xml = new XMLSerializer().serializeToString(svg);
    if (xml === this.previousXml && this.image) return this.image;
    const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`; await image.decode();
    // SVG image.decode() may resolve before embedded fonts paint. Verify actual glyph
    // pixels in an out-of-frame strip against loaded fonts; never encode an empty/fallback title.
    const probe = document.createElement("canvas"); probe.width = probeWidth; probe.height = probeHeight;
    const c = probe.getContext("2d", { willReadFrequently: true })!, started = performance.now();
    for (;;) {
      if (this.disposed) { image.src = ""; throw new Error("HTML raster proxy was disposed."); }
      c.clearRect(0, 0, probeWidth, probeHeight); c.drawImage(image, 0, -pixelsHigh);
      const actual = c.getImageData(0, 0, probeWidth, probeHeight).data;
      const difference = actual.reduce((sum, value, i) => sum + Math.abs(value - this.expectedFont![i]), 0);
      if (difference <= this.fontTolerance) break;
      if (performance.now() - started > 5000) throw new Error(`HTML raster font ${this.fontId} did not finish painting. Use the local/server export worker.`);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const output = document.createElement("canvas"); output.width = pixelsWide; output.height = pixelsHigh;
    output.getContext("2d")!.drawImage(image, 0, 0);
    this.previousXml = xml; this.image = output; return output;
  }
  dispose() { this.disposed = true; this.motion.dispose(); this.container.remove(); this.image = undefined; this.previousXml = ""; }
}
