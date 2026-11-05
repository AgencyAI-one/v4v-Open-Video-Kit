import { loadBrandFont } from "../core/brand-font.js";
import type { EditorClip, Timeline } from "../core/schema.js";

export async function loadTimelineBrandFonts(timeline: Timeline, clips: EditorClip[] = timeline.clips) {
  await Promise.all([
    loadBrandFont(timeline.brand?.customFont), loadBrandFont(timeline.style?.overrides?.customFont),
    ...clips.flatMap(clip => [loadBrandFont(clip.customFont), loadBrandFont(clip.motion?.styleOverrides?.customFont)]),
  ]);
}
