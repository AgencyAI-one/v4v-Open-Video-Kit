import { z } from "zod";

export const CLIP_MASK_SHAPES = ["circle", "ellipse", "rounded-rect"] as const;
const bounds = {
  version: z.literal(1).default(1),
  x: z.number().finite().min(0).max(.99).default(0),
  y: z.number().finite().min(0).max(.99).default(0),
  width: z.number().finite().min(.01).max(1).default(1),
  height: z.number().finite().min(.01).max(1).default(1),
};
/** Fractions of the clip box, before its rotation and uniform scale. */
export const clipMaskSchema = z.discriminatedUnion("shape", [
  z.object({ ...bounds, shape: z.literal("circle") }).strict(),
  z.object({ ...bounds, shape: z.literal("ellipse") }).strict(),
  z.object({ ...bounds, shape: z.literal("rounded-rect"), radius: z.number().finite().min(0).max(.5).default(.15) }).strict(),
]).superRefine((mask, ctx) => {
  if (mask.x + mask.width > 1 + 1e-9 || mask.y + mask.height > 1 + 1e-9) ctx.addIssue({ code: "custom", message: "Mask bounds must stay inside the clip box." });
});
export type ClipMask = z.infer<typeof clipMaskSchema>;

/** Pixel geometry shared by Canvas and CSS; circle stays round in a nonsquare clip. */
export function clipMaskGeometry(mask: ClipMask, width: number, height: number) {
  const w = mask.width * width, h = mask.height * height;
  return { x: mask.x * width, y: mask.y * height, width: w, height: h, radius: Math.min(w, h) * (mask.shape === "rounded-rect" ? mask.radius : .5) };
}
