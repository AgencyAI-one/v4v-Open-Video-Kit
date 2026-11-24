import type { EditorialSettings } from "./editorial-scenes.js";
import type { LibrarySceneProps } from "./library-scene-props.js";
import { resolveSceneLayout } from "./scene-layout.js";
import type { EditorClip, Timeline } from "./schema.js";

type Point = [number, number];
type Size = { width: number; height: number };
export type EditorialCropWarning = { code: "MARK_OUTSIDE_CROP" | "DIMENSION_OUTSIDE_CROP"; index: number; message: string };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function editorialPhotoPlacement(frame: Size, image: Size, fit: "cover" | "contain", camera: EditorialSettings["camera"], progress: number) {
  const cover = fit === "cover";
  const zoom = cover && !camera?.hold ? 1 + ((camera?.zoom ?? 1.08) - 1) * progress : 1;
  const scale = (cover ? Math.max : Math.min)(frame.width / image.width, frame.height / image.height) * zoom;
  const width = image.width * scale, height = image.height * scale;
  const [fx, fy] = camera?.focal ?? [.5, .5];
  const x = cover ? clamp(frame.width / 2 - fx * width, frame.width - width, 0) : (frame.width - width) / 2;
  const y = cover ? clamp(frame.height / 2 - fy * height, frame.height - height, 0) : (frame.height - height) / 2;
  return { x, y, width, height, locate: ([px, py]: Point): Point => [x + px * width, y + py * height] };
}

/** Return the visible interval (0–1 along the line). An isolated point has no visible line. */
export function visibleEditorialLine(from: Point, to: Point, { width, height }: Size) {
  let start = 0, end = 1;
  for (const [axis, limit] of [width, height].entries()) {
    const delta = to[axis] - from[axis];
    if (Math.abs(delta) < 1e-9) {
      if (from[axis] < 0 || from[axis] > limit) return undefined;
      continue;
    }
    const a = -from[axis] / delta, b = (limit - from[axis]) / delta;
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
  }
  return end - start > 1e-8 && Math.hypot(to[0] - from[0], to[1] - from[1]) > 1e-6 ? { start, end } : undefined;
}

export function editorialCropWarnings(
  timeline: Pick<Timeline, "width" | "height">,
  clip: Pick<EditorClip, "width" | "height" | "duration" | "motion">,
  props: Pick<LibrarySceneProps, "recipeId" | "editorial" | "intensity">,
  image?: { width?: number; height?: number },
): EditorialCropWarning[] {
  if (!image?.width || !image.height || !props.editorial || !["editorial-photo", "kinetic-words"].includes(props.recipeId)) return [];
  const { marks, dimensions, camera } = props.editorial;
  const frame = resolveSceneLayout(clip, timeline, timeline.width * clip.width, timeline.height * clip.height);
  const start = clip.motion?.timeOffset ?? 0, end = start + clip.duration;
  const progress = clamp(end / (clip.motion?.sourceDuration || clip.duration), 0, 1);
  const source = { width: image.width, height: image.height };
  // A push-in only reduces the visible source rectangle, even when the focal point is clamped.
  const { locate } = editorialPhotoPlacement(frame, source, "cover", camera, props.intensity === 0 ? 0 : progress);
  const outside = ([x, y]: Point) => x < -1e-6 || y < -1e-6 || x > frame.width + 1e-6 || y > frame.height + 1e-6;
  const warnings: EditorialCropWarning[] = [];
  marks.forEach((mark, index) => {
    if ((mark.at ?? 0) >= end) return;
    const points: Point[] = mark.kind === "frame" && mark.region
      ? [[mark.region[0], mark.region[1]], [mark.region[0] + mark.region[2], mark.region[1] + mark.region[3]]]
      : [mark.point];
    if (points.some(point => outside(locate(point)))) {
      warnings.push({ code: "MARK_OUTSIDE_CROP", index, message: "A mark extends outside the visible photo crop. Move it or adjust the focal point." });
    }
  });
  dimensions.forEach((line, index) => {
    if ((line.at ?? 0) >= end) return;
    const from = locate(line.from), to = locate(line.to);
    if (!outside(from) && !outside(to)) return;
    const visible = visibleEditorialLine(from, to, frame);
    warnings.push({ code: "DIMENSION_OUTSIDE_CROP", index, message: visible
      ? "A dimension line is partly outside the visible photo crop. Move its endpoints or adjust the focal point."
      : "A dimension line and its label disappear outside the visible photo crop. Move its endpoints or adjust the focal point." });
  });
  return warnings;
}
