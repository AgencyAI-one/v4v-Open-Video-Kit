import { EditorResources, mixEditorAudio } from "../../packages/renderer/render.js";
import type { EditorMedia, Timeline } from "../../packages/core/schema.js";

async function mix(timeline: Timeline, media: EditorMedia[], times: number[], range?: { start: number; end: number }) {
  const resources = new EditorResources(media);
  try {
    const audio = await mixEditorAudio(timeline, resources, range);
    if (!audio) throw new Error("No audio was decoded.");
    const samples = audio.getChannelData(0);
    return { frames: audio.length, sampleRate: audio.sampleRate, rms: times.map(time => {
      const from = Math.round(time * audio.sampleRate), count = 960;
      let energy = 0; for (let i = 0; i < count; i++) energy += samples[from + i] ** 2;
      return Math.sqrt(energy / count);
    }) };
  } finally { resources.dispose(); }
}
declare global { interface Window { __audioAutomation: { mix: typeof mix } } }
window.__audioAutomation = { mix };
