import { z } from "zod";

/** Editorial guides, not a promise about a platform's changing interface. */
export const safeAreaSchema = z.object({
  left: z.number().finite().min(0).max(0.45).default(0.04),
  right: z.number().finite().min(0).max(0.45).default(0.04),
  top: z.number().finite().min(0).max(0.45).default(0.06),
  bottom: z.number().finite().min(0).max(0.45).default(0.08),
}).strict();
export const layoutOptionsSchema = z.object({
  safeArea: safeAreaSchema.default(() => safeAreaSchema.parse({})),
  minFontSize: z.number().finite().min(12).max(120).default(28),
  minContrast: z.number().finite().min(1).max(21).default(4.5),
  maxSamples: z.number().int().min(3).max(2400).default(600),
}).strict();
export type SafeArea = z.infer<typeof safeAreaSchema>;
export type LayoutOptions = z.infer<typeof layoutOptionsSchema>;
export type LayoutBounds = { left: number; top: number; right: number; bottom: number };
export type LayoutIssue = {
  severity: "P1"; code: string; message: string; clipId?: string; otherClipId?: string;
  time?: number; bounds?: LayoutBounds; value?: number;
};
export type TextLayoutReport = {
  needsReview: boolean;
  options: LayoutOptions;
  units: "canvas-pixels";
  scope: "native-text-clips";
  coverage: { sampledFrames: number; candidateFrames: number; clipMeasurements: number; limited: boolean; unmeasuredClipIds: string[] };
  clips: { clipId: string; bounds?: LayoutBounds; minFontSize?: number; minLineFit?: number; samples: number }[];
  issues: LayoutIssue[];
  limitations: string[];
};

export function textContrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const c = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  };
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
