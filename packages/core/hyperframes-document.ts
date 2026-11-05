import { openComposition } from "@hyperframes/sdk";
import { HYPERFRAMES_PACKAGES } from "./hyperframes.js";

/** Original, inert source. SDK text setters escape supplied content; scripts never come from project JSON. */
export async function hyperframesDocument(packageId: string, props: Record<string, unknown>, duration: number) {
  if (!HYPERFRAMES_PACKAGES.some(pack => pack.id === packageId)) throw new Error("Unknown HyperFrames package.");
  const words = packageId === "hf-media-hook" ? String(props.title || "").trim().split(/\s+/).filter(Boolean) : [];
  const comp = await openComposition(`<!doctype html><html><body><div id="hf-stage" data-hf-id="stage" data-composition-id="ovk" data-duration="${duration}" style="position:absolute;inset:0;overflow:hidden">
    <div id="hf-label" data-hf-id="label" style="position:absolute"></div>
    <div id="hf-title" data-hf-id="title" style="position:absolute;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.08;font-weight:700;letter-spacing:-.035em">${words.map((_, i) => `<span id="hf-word-${i}" data-hf-id="word-${i}" style="display:inline-block"></span>`).join(" ")}</div>
    <div id="hf-subtitle" data-hf-id="subtitle" style="position:absolute;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.4"></div>
    <div id="hf-line" data-hf-id="line" style="position:absolute;transform-origin:left center"></div>
    <img id="hf-media" data-hf-id="media" alt="" style="position:absolute;object-fit:contain" />
    <canvas id="hf-three" data-hf-id="three" style="position:absolute;display:none"></canvas>
    <div id="hf-empty" data-hf-id="empty" style="position:absolute;text-align:center">Додайте своє зображення або відео</div>
    <div id="hf-dim" data-hf-id="dim" style="position:absolute;inset:0;display:none;background:#000"></div>
    <div id="hf-focus" data-hf-id="focus" style="position:absolute;display:none;overflow:hidden"><canvas id="hf-detail" data-hf-id="detail" style="position:absolute;inset:0;width:100%;height:100%"></canvas><div id="hf-outline" data-hf-id="outline" style="position:absolute;box-sizing:border-box"></div></div>
    ${[2, 3].map(i => `<div id="hf-focus-${i}" data-hf-id="focus-${i}" style="position:absolute;display:none;overflow:hidden"><canvas id="hf-detail-${i}" data-hf-id="detail-${i}" style="position:absolute;inset:0;width:100%;height:100%"></canvas><div id="hf-outline-${i}" data-hf-id="outline-${i}" style="position:absolute;box-sizing:border-box"></div></div>`).join("")}
    <div id="hf-counter" data-hf-id="counter" style="position:absolute;display:none;text-align:center;font-weight:900;white-space:pre-wrap"></div>
    <div id="hf-bar" data-hf-id="bar" style="position:absolute;display:none;overflow:hidden"><div id="hf-bar-fill" data-hf-id="bar-fill" style="position:absolute;left:0;top:0;height:100%"></div><div id="hf-bar-rest" data-hf-id="bar-rest" style="position:absolute;top:0;height:100%"></div><div id="hf-bar-value-left" data-hf-id="bar-value-left" style="position:absolute;text-align:center;font-weight:900;white-space:pre"></div><div id="hf-bar-value-right" data-hf-id="bar-value-right" style="position:absolute;text-align:center;font-weight:900;white-space:pre"></div></div>
    <div id="hf-pin" data-hf-id="pin" style="position:absolute;display:none"></div>
    <div id="hf-tags" data-hf-id="tags" style="position:absolute;display:none">${Array.from({ length: 6 }, (_, i) => `<span id="hf-tag-${i}" data-hf-id="tag-${i}"></span>`).join("")}</div>
    <div id="hf-cta" data-hf-id="cta" style="position:absolute;display:none;text-align:center;font-weight:700"></div>
  </div></body></html>`, { history: false });
  try {
    if (words.length) words.forEach((word, i) => comp.setText(`word-${i}`, word));
    else comp.setText("title", typeof props.title === "string" ? props.title : "");
    comp.setText("subtitle", String(props.subtitle || props.price || ""));
    comp.setText("label", typeof props.label === "string" ? props.label : "");
    comp.setText("cta", typeof props.cta === "string" ? props.cta : "");
    for (let i = 0; i < 6; i++) comp.setText(`tag-${i}`, Array.isArray(props.tags) ? String(props.tags[i] || "") : Array.isArray(props.items) ? String(props.items[i] || "") : "");
    return comp.serialize();
  } finally { comp.dispose(); }
}
