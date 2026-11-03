// Regression reference extracted from V4V b4ba7e4c1dc891eedcfe7b571b189e21641fef02.
// Preserves the pre-extraction v1 compositor. Test-only; never shipped in the npm package.
import { loadEditorFonts } from "../../packages/core/fonts.js";
import { clipGain, type Timeline, type EditorMedia } from "../../packages/core/schema.js";
import { audioEnvelopeLevel, drawEditorText } from "../../packages/renderer/text-render.js";
import { EditorResources } from "../../packages/renderer/render.js";
async function editorAudioLevel(timeline: Timeline, time: number, resources: EditorResources, sourceClipId?: string) {
  let energy = 0;
  for (const source of timeline.clips) {
    const track = timeline.tracks.find(track => track.id === source.trackId);
    if (!source.assetId || !["audio", "video"].includes(source.kind) || track?.muted || track?.hidden || source.volume === 0 || time < source.start || time >= source.start + source.duration || (sourceClipId && source.id !== sourceClipId)) continue;
    const buffer = await resources.audio(source.assetId);
    if (!buffer) continue;
    const local = time - source.start;
    const level = audioEnvelopeLevel(buffer, source.trimStart + local * source.speed) * source.volume * clipGain(source, local);
    energy += level * level;
  }
  return Math.min(1, Math.sqrt(energy) * 3.5);
}
export async function drawEditorFrame(
  canvas: HTMLCanvasElement,
  timeline: Timeline,
  time: number,
  resources: EditorResources,
) {
  await loadEditorFonts(timeline.clips.filter(clip => clip.kind === "text" && time >= clip.start && time < clip.start + clip.duration && !timeline.tracks.find(track => track.id === clip.trackId)?.hidden).map(clip => clip.fontFamily));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable in this browser.");
  // Draw offscreen first so asynchronous decoding never exposes a partially drawn composition.
  const frame = document.createElement("canvas");
  frame.width = canvas.width;
  frame.height = canvas.height;
  const c = frame.getContext("2d")!;
  c.fillStyle = timeline.background;
  c.fillRect(0, 0, frame.width, frame.height);
  if (timeline.mode === "audiobook" && timeline.audioSettings?.coverAssetId) {
    const { image } = await resources.get(timeline.audioSettings.coverAssetId);
    if (image) {
      const scale = Math.min(frame.width / image.width, frame.height / image.height);
      c.drawImage(image, (frame.width - image.width * scale) / 2, (frame.height - image.height * scale) / 2, image.width * scale, image.height * scale);
    }
  }
  for (const track of timeline.tracks) {
    if (track.hidden || track.kind === "audio") continue;
    for (const clip of timeline.clips.filter(
      (clip) =>
        clip.trackId === track.id &&
        time >= clip.start &&
        time < clip.start + clip.duration,
    )) {
      const local = time - clip.start;
      const x = clip.x * frame.width,
        y = clip.y * frame.height,
        w = clip.width * frame.width,
        h = clip.height * frame.height;
      c.save();
      c.globalAlpha = clip.opacity * clipGain(clip, local);
      c.translate(x + w / 2, y + h / 2);
      c.rotate((clip.rotation * Math.PI) / 180);
      if (clip.kind === "text") {
        const level = clip.audioReactive ? await editorAudioLevel(timeline, time, resources, clip.audioSourceClipId) : 0;
        drawEditorText(c, clip, local, w, frame.width / timeline.width, level);
      } else if (clip.assetId) {
        const resource = await resources.get(clip.assetId);
        const sourceTime = clip.trimStart + local * clip.speed;
        if (
          resource.duration &&
          clip.trimStart + clip.duration * clip.speed > resource.duration + 0.06
        )
          throw new Error(
            `${clip.name} extends beyond its source. Shorten the clip.`,
          );
        const image =
          resource.image ||
          (
            await resource.sink?.getCanvas(
              Math.min(sourceTime, Math.max(0, resource.duration - 0.001)),
            )
          )?.canvas;
        if (!image)
          throw new Error(
            `Cannot decode ${clip.name}. Try a supported MP4 or WebM file.`,
          );
        const iw = image.width,
          ih = image.height;
        const scale =
          clip.fit === "cover"
            ? Math.max(w / iw, h / ih)
            : Math.min(w / iw, h / ih);
        c.beginPath();
        c.rect(-w / 2, -h / 2, w, h);
        c.clip();
        c.drawImage(
          image,
          (-iw * scale) / 2,
          (-ih * scale) / 2,
          iw * scale,
          ih * scale,
        );
      }
      c.restore();
    }
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(frame, 0, 0);
}

let resources: EditorResources | undefined;
export async function drawLegacy(timeline: Timeline, media: EditorMedia[], time: number) {
  resources ||= new EditorResources(media);
  const canvas = document.createElement("canvas"); canvas.width = timeline.width; canvas.height = timeline.height;
  await drawEditorFrame(canvas, timeline, time, resources);
  return canvas.toDataURL("image/png").split(",")[1];
}
declare global { interface Window { __drawLegacy: typeof drawLegacy } }
window.__drawLegacy = drawLegacy;
