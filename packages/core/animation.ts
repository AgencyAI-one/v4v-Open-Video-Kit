import type { ClipAnimation } from "./creative-schema.js";
import type { EditorClip } from "./schema.js";

export function ease(progress: number, kind: string = "linear") {
  const t = Math.max(0, Math.min(1, progress));
  switch (kind) {
    case "ease-in": return t * t * t;
    case "ease-out": return 1 - (1 - t) ** 3;
    case "ease-in-out": return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    case "back-out": return 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
    case "step": return t >= 1 ? 1 : 0;
    default: return t;
  }
}
export function animatedValue(animation: ClipAnimation, time: number): number {
  const keys = animation.keyframes;
  if (time <= keys[0].time) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (time <= b.time) return a.value + (b.value - a.value) * ease((time - a.time) / (b.time - a.time), b.easing);
  }
  return keys[keys.length - 1].value;
}
export function clipAtTime(clip: EditorClip, localTime: number): EditorClip & { scale: number } {
  const result = { ...clip, scale: 1 };
  for (const animation of clip.animations || []) result[animation.property] = animatedValue(animation, localTime + (animation.timeOffset || 0));
  result.opacity = Math.max(0, Math.min(1, result.opacity));
  result.width = Math.max(0.001, result.width); result.height = Math.max(0.001, result.height); result.scale = Math.max(0.001, result.scale);
  return result;
}

/** Restrict and rebase a curve to a clip slice, retaining boundary values. */
export function sliceAnimations(animations: ClipAnimation[] | undefined, from: number, sourceDuration: number): ClipAnimation[] | undefined {
  // Keep the original easing curve, including keys outside the slice. Re-fitting
  // a cubic to two new endpoints changes the picture at intermediate frames.
  return animations?.map(animation => ({ ...animation, timeOffset: (animation.timeOffset || 0) + from, sourceDuration: animation.sourceDuration || sourceDuration }));
}

/** Stateless noise. Its output depends only on the supplied seed and integer index. */
export function seededRandom(seed: number, index: number) {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ x >>> 16, 0x21f0aaad); x = Math.imul(x ^ x >>> 15, 0x735a2d97);
  return ((x ^ x >>> 15) >>> 0) / 4294967296;
}
