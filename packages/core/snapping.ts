import { editorMaxSeconds, roundTime, type Timeline } from "./schema.js";

/** Snap either edge to the closest boundary in screen pixels, independent of zoom. */
export function snapTimelinePosition(
  value: number,
  timeline: Timeline,
  options: {
    zoom: number;
    playhead: number;
    excludeClipId?: string;
    excludeClipIds?: string[];
    edges?: number[];
    duration?: number;
    trackId?: string;
    min?: number;
    max?: number;
    disabled?: boolean;
  },
): { time: number; guide: number | null } {
  const min = options.min ?? 0;
  const max = options.max ?? editorMaxSeconds(timeline);
  const clamp = (time: number) => Math.max(min, Math.min(max, time));
  const position = clamp(value);
  const unsnapped = {
    time: clamp(roundTime(position, timeline.fps)),
    guide: null,
  };
  if (options.disabled) return unsnapped;
  const clips = timeline.clips.filter(
    (c) =>
      c.id !== options.excludeClipId && !options.excludeClipIds?.includes(c.id),
  );
  // Prefer the destination layer when two boundaries are equally close.
  const points = [
    ...clips
      .filter((c) => c.trackId === options.trackId)
      .flatMap((c) => [c.start, c.start + c.duration]),
    ...clips
      .filter((c) => c.trackId !== options.trackId)
      .flatMap((c) => [c.start, c.start + c.duration]),
    0,
    options.playhead,
  ];
  let nearest = 10 / options.zoom;
  let result: { time: number; guide: number | null } = unsnapped;
  for (const point of points) {
    for (const edge of options.edges ??
      (options.duration ? [0, options.duration] : [0])) {
      const candidate = point - edge;
      if (candidate < min || candidate > max) continue;
      const distance = Math.abs(candidate - position);
      if (distance < nearest - 1e-9) {
        nearest = distance;
        // Keep exact media boundaries: rounding a snapped edge can create a gap.
        result = { time: candidate, guide: point };
      }
    }
  }
  return result;
}
