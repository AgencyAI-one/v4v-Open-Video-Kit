import type { productStyleTreatment } from "../core/product-style.js";

export type SceneConfig = { html: string; packageId: string; props: Record<string, unknown>; fontCss: string; font: string; background: string; foreground: string; accent: string; duration: number; fps: number; textOnly: boolean; intensity: number; language?: "en" | "uk"; treatment?: ReturnType<typeof productStyleTreatment> };
export type FrameRequest = { time: number; width: number; height: number; minFontSize: number; media?: string };
export type FrameState = { id: string; style: string; text?: string; bitmap?: string; width?: number; height?: number };
export const HF_BRIDGE = "ovk-hyperframes-v1";
