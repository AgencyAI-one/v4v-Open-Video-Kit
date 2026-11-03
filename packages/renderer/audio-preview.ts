import { mixEditorAudio, type EditorResources } from "./render.js";
import { timelineDuration, type Timeline } from "../core/schema.js";

/** Decode only the upcoming audio window, keeping hour-long narration out of PCM memory. */
export async function streamEditorAudio(context: AudioContext, timeline: Timeline, resources: EditorResources, from: number, signal: AbortSignal, onError: (error: Error) => void) {
  const duration = timelineDuration(timeline);
  const sources = new Set<AudioBufferSourceNode>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let cursor = from;
  let base = 0;
  let mixing = false;
  const stop = () => {
    if (timer) clearInterval(timer);
    sources.forEach(source => { try { source.stop(); } catch {} });
    sources.clear();
  };
  signal.addEventListener("abort", stop, { once: true });
  async function next(first = false) {
    if (mixing || cursor >= duration || signal.aborted) return;
    mixing = true;
    try {
      const end = Math.min(duration, cursor + 30);
      const keepFrom = first ? from : from + Math.max(0, context.currentTime - base);
      resources.releaseExcept(new Set([
        ...timeline.clips.filter(clip => clip.start < end && clip.start + clip.duration > keepFrom).flatMap(clip => clip.assetId ? [clip.assetId] : []),
        ...(timeline.audioSettings?.coverAssetId ? [timeline.audioSettings.coverAssetId] : []),
      ]));
      const buffer = await mixEditorAudio(timeline, resources, { start: cursor, end });
      if (signal.aborted) return;
      if (first) base = context.currentTime + 0.05;
      const when = base + cursor - from;
      if (when < context.currentTime - 0.05) throw new Error("Audio preview could not keep up. Pause and resume from this position.");
      if (buffer) {
        const source = context.createBufferSource(); source.buffer = buffer; source.connect(context.destination);
        sources.add(source); source.onended = () => { sources.delete(source); source.disconnect(); };
        source.start(when);
      }
      cursor = end;
    } finally { mixing = false; }
  }
  await next(true);
  if (!signal.aborted) timer = setInterval(() => {
    if (base + cursor - from - context.currentTime < 15) void next().catch(error => { stop(); onError(error instanceof Error ? error : new Error("Audio preview failed.")); });
  }, 250);
  return base;
}
