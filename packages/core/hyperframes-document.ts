import { openComposition } from "@hyperframes/sdk";
import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";

/** Original, inert source. SDK text setters escape supplied content; scripts never come from project JSON. */
export async function hyperframesDocument(packageId: string, props: Record<string, unknown>, duration: number) {
  if (!HYPERFRAMES_PACKAGES.some(pack => pack.id === packageId)) throw new Error("Unknown HyperFrames package.");
  const comp = await openComposition(`<!doctype html><html><body><div id="hf-stage" data-hf-id="stage" data-composition-id="ovk" data-duration="${duration}" style="position:absolute;inset:0;overflow:hidden">
    <div id="hf-label" data-hf-id="label" style="position:absolute"></div>
    <div id="hf-title" data-hf-id="title" style="position:absolute;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.08;font-weight:700;letter-spacing:-.035em"></div>
    <div id="hf-subtitle" data-hf-id="subtitle" style="position:absolute;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.4"></div>
    <div id="hf-line" data-hf-id="line" style="position:absolute;transform-origin:left center"></div>
    <img id="hf-media" data-hf-id="media" alt="" style="position:absolute;object-fit:contain" />
    <canvas id="hf-three" data-hf-id="three" style="position:absolute;display:none"></canvas>
    <div id="hf-empty" data-hf-id="empty" style="position:absolute;text-align:center">Додайте своє зображення або відео</div>
  </div></body></html>`, { history: false });
  try {
    comp.setText("title", typeof props.title === "string" ? props.title : "");
    comp.setText("subtitle", String(props.subtitle || props.price || ""));
    comp.setText("label", typeof props.label === "string" ? props.label : "");
    return comp.serialize();
  } finally { comp.dispose(); }
}
