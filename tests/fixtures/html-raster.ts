import { EditorResources, drawEditorFrame, exportEditorVideo } from "../../packages/renderer/render.js";
import type { EditorMedia, Timeline } from "../../packages/core/schema.js";

async function draw(timeline: Timeline, media: EditorMedia[], time: number) {
  const resources = new EditorResources(media), canvas = document.createElement("canvas"); canvas.width = timeline.width; canvas.height = timeline.height;
  const probes: HTMLCanvasElement[] = [], original = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function(...args: Parameters<typeof original>) { if (this.canvas.width === 640 && this.canvas.height === 64 && !probes.includes(this.canvas)) probes.push(this.canvas); return original.apply(this, args); };
  try { await drawEditorFrame(canvas, timeline, time, resources); return canvas.toDataURL("image/png").split(",")[1]; }
  catch (error) { Object.assign(window, { __rasterProbes: probes.slice(-2).map(probe => probe.toDataURL("image/png").split(",")[1]) }); throw error; }
  finally { CanvasRenderingContext2D.prototype.getImageData = original; resources.dispose(); }
}
async function encode(timeline: Timeline, media: EditorMedia[], format: "mp4" | "webm") {
  const result = await exportEditorVideo(timeline, media, { format }), bytes = new Uint8Array(await result.arrayBuffer());
  let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
declare global { interface Window { __htmlRaster: { draw: typeof draw; encode: typeof encode } } }
window.__htmlRaster = { draw, encode };
