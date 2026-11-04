import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";
/** Reviewed, bundled HTML packages only. Timeline JSON never supplies executable markup or script. */
export const HTML_MOTION_PACKAGES = [
  { id: "type-poster", version: 1, name: "Type poster", blockId: "title", description: "HTML typography with a sliding accent and a measured headline reveal." },
  { id: "feature-columns", version: 1, name: "Feature columns", blockId: "list", description: "Transparent HTML columns reveal an ordered set of supplied features." },
  { id: "browser-stage", version: 1, name: "Browser stage", blockId: "browser", description: "A real media frame inside an editable HTML browser window and heading." },
  ...HYPERFRAMES_PACKAGES,
] as const;
export const htmlMotionPackage = (id: string) => HTML_MOTION_PACKAGES.find(item => item.id === id);
