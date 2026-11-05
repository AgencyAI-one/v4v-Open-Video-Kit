import type { EditorClip, EditorMedia } from "../core/schema.js";
import type { BrandFont } from "../core/brand-font.js";
export type EditorCaptureResult = {
  media: EditorMedia[];
  screen: { assetId: string; capture: NonNullable<EditorClip["capture"]> };
  capture: { id: string; url: string; capturedAt: string; title: string;
    facts: Array<{ id: string; claim: string; verification: "unverified"; source: { url: string; capturedAt: string; element: string; screenshot: string } }>;
    colors: Array<{ value: string; occurrences: number }>; fonts: Array<{ value: string; occurrences: number }>;
    brandFonts?: BrandFont[];
  };
};
