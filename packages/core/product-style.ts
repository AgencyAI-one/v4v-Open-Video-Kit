import { contrastRatio } from "./color.js";
import { creativeStyle, type CreativeStyle } from "./library.js";
import type { BrandOverride, Motion } from "./creative-schema.js";
import type { Timeline } from "./schema.js";

export type StyleColors = "style" | "brand";

export function styleBrand(brand: Timeline["brand"], colors?: StyleColors): BrandOverride {
  if (colors !== "style") return { ...brand };
  return { name: brand?.name, logoAssetId: brand?.logoAssetId };
}

export function resolveMotionStyle(motion: Motion, timeline: Timeline) {
  const style = creativeStyle(motion.styleId || timeline.style?.id || "signal-type", timeline.styleProfiles);
  const colors = motion.styleColors ?? (motion.styleId ? undefined : timeline.style?.colors);
  const brand = { ...styleBrand(timeline.brand, colors), ...timeline.style?.overrides, ...motion.styleOverrides };
  return { style, colors, brand };
}

const productLayouts = {
  center: { align: "center", titleY: .50, label: "pill", outline: 1 },
  editorial: { align: "left", titleY: .46, label: "rule", outline: .7 },
  split: { align: "left", titleY: .53, label: "rule", outline: 1.25 },
  poster: { align: "center", titleY: .45, label: "pill", outline: 1.45 },
  terminal: { align: "left", titleY: .49, label: "badge", outline: .85 },
} as const;

export function motionFont(motion: Motion, timeline: Timeline) {
  const { brand, style } = resolveMotionStyle(motion, timeline);
  return brand.font || style.tokens.font;
}

export function productStyleTreatment(tokens: CreativeStyle["tokens"]) {
  return { ...productLayouts[tokens.layout], radius: tokens.radius / 1080, motif: tokens.motif, motion: tokens.motion, intensity: tokens.intensity };
}

export function legibleInk(background: string, preferred: string) {
  return contrastRatio(background, preferred) >= 4.5 ? preferred
    : contrastRatio(background, "#000000") >= contrastRatio(background, "#ffffff") ? "#000000" : "#ffffff";
}

export function colorCardSurface(surface: unknown, accent: string, background: string, foreground: string, styled: boolean) {
  if (surface === "accent") return accent;
  if (surface === "background") return background;
  return !styled && contrastRatio(accent, foreground) >= 4.5 ? accent : background;
}
