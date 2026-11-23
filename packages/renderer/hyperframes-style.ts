import { legibleInk } from "../core/product-style.js";
import type { FrameRequest, SceneConfig } from "./hyperframes-protocol.js";

export function renderHyperframesStyle(config: SceneConfig, { width, height, media }: FrameRequest) {
  const treatment = config.treatment;
  if (!treatment) return;
  const u = Math.min(width, height), tint = config.accent + "32", padded = u * .012;
  const grid = `linear-gradient(${tint} 1px,transparent 1px),linear-gradient(90deg,${tint} 1px,transparent 1px)`;
  const dots = `radial-gradient(circle,${tint} 1.5px,transparent 2px)`;
  const glow = `radial-gradient(ellipse at 15% 22%,${tint},transparent 62%),radial-gradient(ellipse at 88% 78%,${tint},transparent 56%)`;
  const accents: Record<typeof treatment.motif, [string, string?]> = {
    plain: ["none"], grid: [grid, "7% 7%"], blueprint: [grid, "5% 4%"], dots: [dots, "5% 5%"],
    pixels: [`conic-gradient(${tint} 25%,transparent 0 75%,${tint} 0)`, "6% 4%"], paper: [dots, "3px 3px"],
    orbits: [`repeating-radial-gradient(ellipse at 55% 60%,transparent 0 8%,${tint} 8.2% 8.5%,transparent 8.7% 13%)`],
    stripes: [`repeating-linear-gradient(132deg,transparent 0 7%,${tint} 7% 8%,transparent 8% 15%)`],
    neon: [`radial-gradient(ellipse at 12% 28%,${config.accent}80 0 14%,transparent 62%),radial-gradient(ellipse at 99% 76%,${config.accent}69 0 15%,transparent 65%)`],
    glass: [glow], waves: [`repeating-radial-gradient(ellipse at 15% 72%,transparent 0 8%,${tint} 8.5% 10%,transparent 10.5% 15%)`], film: [dots, "6px 5px"], halftone: [dots, "3% 3%"],
    scanlines: [`repeating-linear-gradient(transparent 0 5px,${tint} 5px 6px)`],
    frame: [`linear-gradient(90deg,${tint},transparent 5% 95%,${tint})`],
  };
  const get = (id: string) => document.getElementById(`hf-${id}`)!;
  const stage = get("stage");
  const [pattern, size = "auto"] = accents[treatment.motif];
  stage.style.backgroundImage = pattern;
  stage.style.backgroundSize = size;
  const hasBackdropMedia = Boolean(media) && ["hf-media-hook", "hf-screen-focus", "hf-image-camera"].includes(config.packageId);
  if (hasBackdropMedia && config.packageId === "hf-image-camera") {
    get("dim").style.background = `linear-gradient(${config.background}40,${config.background}b3)`;
  }
  const label = get("label");
  if (label.textContent) Object.assign(label.style, {
    boxSizing: "border-box", textAlign: treatment.align, color: legibleInk(config.accent, config.foreground),
    background: config.accent, borderRadius: treatment.label === "pill" ? `${u * .025}px` : `${u * treatment.radius}px`,
    letterSpacing: treatment.label === "badge" ? ".14em" : ".04em",
    paddingInline: `${padded}px`, borderLeft: treatment.label === "rule" ? `${u * .006}px solid currentColor` : "none",
  });
  for (const id of ["title", "subtitle"]) {
    const text = get(id);
    if (!text.textContent) continue;
    if (["hf-media-hook", "hf-color-card", "hf-screen-focus", "hf-image-camera"].includes(config.packageId)) text.style.textAlign = treatment.align;
    if (hasBackdropMedia) Object.assign(text.style, {
      backgroundColor: config.background, color: legibleInk(config.background, config.foreground),
      borderRadius: `${u * treatment.radius}px`, boxShadow: `0 0 0 ${padded}px ${config.background}`,
    });
  }
  const mediaNode = get("media");
  if (!hasBackdropMedia && media && config.packageId === "hf-product-stage") {
    mediaNode.style.borderRadius = `${u * treatment.radius}px`;
    mediaNode.style.outline = `${Math.max(1, u * .002 * treatment.outline)}px solid ${config.accent}`;
  }
}
