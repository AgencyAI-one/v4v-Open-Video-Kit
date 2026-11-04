import { clipSchema, emptyTimeline, timelineSchema } from "./schema.js";
import { technique } from "./techniques.js";

/** Entirely editable and offline: no provider or external asset is required. */
export function techniqueExampleTimeline(id: string) {
  const item = technique(id);
  return timelineSchema.parse({ ...emptyTimeline(), version: 2, title: `${item.nameUk} — навчальний етюд`, width: 640, height: 360, fps: 24,
    style: { id: "signal-type", version: "1.0.0" },
    clips: [clipSchema.parse({ id: "technique-study", trackId: "visual", kind: "motion", name: item.nameUk, start: 0, duration: 4,
      motion: { blockId: "technique", seed: 41, sourceDuration: 4, props: { techniqueId: item.id, title: item.nameUk, subtitle: "Навчальна схема · не результат AI-моделі", strength: 1 } } })] });
}
