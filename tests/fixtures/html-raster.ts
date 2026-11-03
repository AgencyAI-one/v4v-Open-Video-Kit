import { EditorResources, drawEditorFrame, exportEditorVideo } from "../../packages/renderer/render.js";
import type { EditorMedia, Timeline } from "../../packages/core/schema.js";

async function draw(timeline: Timeline, media: EditorMedia[], time: number) {
  const resources = new EditorResources(media), canvas = document.createElement("canvas"); canvas.width = timeline.width; canvas.height = timeline.height;
  try { await drawEditorFrame(canvas, timeline, time, resources); return canvas.toDataURL("image/png").split(",")[1]; }
  finally { resources.dispose(); }
}
async function encode(timeline: Timeline, media: EditorMedia[], format: "mp4" | "webm") {
  const result = await exportEditorVideo(timeline, media, { format }), bytes = new Uint8Array(await result.arrayBuffer());
  let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
declare global { interface Window { __htmlRaster: { draw: typeof draw; encode: typeof encode } } }
window.__htmlRaster = { draw, encode };
