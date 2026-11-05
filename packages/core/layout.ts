import { z } from "zod";
import { safeAreaSchema, resolveSafeArea, type SafeAreaTimeline, type SafeArea } from "./safe-area.js";
export { safeAreaSchema, type SafeArea } from "./safe-area.js";

/** Editorial guides, not a promise about a platform's changing interface. */
export const layoutOptionsSchema = z.object({
  safeArea: safeAreaSchema.optional(),
  minFontSize: z.number().finite().min(12).max(120).optional(),
  minContrast: z.number().finite().min(1).max(21).default(4.5),
  maxSamples: z.number().int().min(3).max(2400).default(600),
}).strict();
export type LayoutOptions = z.infer<typeof layoutOptionsSchema>;
export type ResolvedLayoutOptions = LayoutOptions & { safeArea: SafeArea; minFontSize: number };
export function resolveLayoutOptions(timeline: SafeAreaTimeline, input: Partial<LayoutOptions> = {}): ResolvedLayoutOptions {
  const options = layoutOptionsSchema.parse(input), profile = resolveSafeArea(timeline);
  return { ...options, safeArea: options.safeArea || profile.safeArea, minFontSize: options.minFontSize ?? profile.minFontSize };
}
export type LayoutBounds = { left: number; top: number; right: number; bottom: number };
export type LayoutIssue = {
  severity: "P1"; code: string; message: string; clipId?: string; otherClipId?: string;
  time?: number; bounds?: LayoutBounds; value?: number;
  /** For collisions between separate text blocks inside a single HTML scene. */
  elementId?: string; otherElementId?: string;
};
export type TextLayoutReport = {
  needsReview: boolean;
  options: ResolvedLayoutOptions;
  profile: ReturnType<typeof resolveSafeArea>;
  units: "canvas-pixels";
  scope: "native-text-clips" | "editable-text-clips";
  coverage: { sampledFrames: number; candidateFrames: number; clipMeasurements: number; limited: boolean; unmeasuredClipIds: string[] };
  clips: { clipId: string; measurement: "canvas-glyphs" | "dom-line-boxes"; bounds?: LayoutBounds; minFontSize?: number; minLineFit?: number; samples: number; occludedSamples?: number }[];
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
