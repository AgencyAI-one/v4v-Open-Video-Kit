import { clipMaskGeometry } from "../core/clip-mask.js";
import type { EditorClip } from "../core/schema.js";
import type { clipAtTime } from "../core/animation.js";

/** Leaves the current transform unchanged; caller owns save/restore. */
export function applyClipMask(ctx: CanvasRenderingContext2D, clip: ReturnType<typeof clipAtTime>, width: number, height: number) {
  if (!clip.mask) return;
  const w = clip.width * width, h = clip.height * height, box = clipMaskGeometry(clip.mask, w, h), transform = ctx.getTransform();
  ctx.translate((clip.x + clip.width / 2) * width, (clip.y + clip.height / 2) * height);
  ctx.rotate(clip.rotation * Math.PI / 180); ctx.scale(clip.scale, clip.scale);
  const x = box.x - w / 2, y = box.y - h / 2;
  ctx.beginPath();
  if (clip.mask.shape === "rounded-rect") ctx.roundRect(x, y, box.width, box.height, box.radius);
  else ctx.ellipse(x + box.width / 2, y + box.height / 2, clip.mask.shape === "circle" ? box.radius : box.width / 2, clip.mask.shape === "circle" ? box.radius : box.height / 2, 0, 0, Math.PI * 2);
  ctx.clip(); ctx.setTransform(transform);
}

/** CSS clips after content effects, in the same local coordinates as Canvas. */
export function clipMaskCss(mask: EditorClip["mask"], width: number, height: number) {
  if (!mask) return "none";
  const box = clipMaskGeometry(mask, width, height), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  if (mask.shape === "circle") return `circle(${box.radius}px at ${cx}px ${cy}px)`;
  if (mask.shape === "ellipse") return `ellipse(${box.width / 2}px ${box.height / 2}px at ${cx}px ${cy}px)`;
  return `inset(${box.y}px ${Math.max(0, width - box.x - box.width)}px ${Math.max(0, height - box.y - box.height)}px ${box.x}px round ${box.radius}px)`;
}
