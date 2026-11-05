import type { FrameRequest, SceneConfig } from "./hyperframes-protocol.js";

const node = (id: string) => document.getElementById(`hf-${id}`)!;
const style = (id: string, value: Partial<CSSStyleDeclaration>) => Object.assign(node(id).style, value);
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export function fitHyperframesText(id: string, size: number, height: number, minimum: number) {
  const el = node(id); size = Math.max(size, minimum); el.style.fontSize = `${size}px`;
  for (let i = 0; i < 40 && size > minimum && (el.scrollHeight > height + 1 || el.scrollWidth > el.clientWidth + 1); i++) { size = Math.max(minimum, size * .92); el.style.fontSize = `${size}px`; }
}

/** Deterministic, source-pixel compositions. Every frame is a pure seek, including backwards seeks. */
export function renderProductScene(config: SceneConfig, request: FrameRequest) {
  if (!["hf-screen-focus", "hf-image-camera", "hf-media-hook", "hf-color-card", "hf-brand-outro"].includes(config.packageId)) return false;
  const { width: w, height: h, minFontSize: minimum, time, media } = request, u = Math.min(w, h);
  const num = (key: string, fallback: number) => typeof config.props[key] === "number" ? config.props[key] as number : fallback;
  const progress = config.intensity === 0 ? 1 : 1 - (1 - clamp(time / num("moveSeconds", .65), 0, 1)) ** 3;
  const image = node("media") as HTMLImageElement;
  const iw = image.naturalWidth || w, ih = image.naturalHeight || h;
  for (const id of ["three", "line", "empty", "focus", "pin", "tags", "cta", "dim"]) style(id, { display: "none" });
  for (const id of ["title", "subtitle", "label"]) style(id, { display: "block", zIndex: "3", textAlign: "center", opacity: "1", transform: "none", left: `${w * .075}px`, width: `${w * .85}px` });
  style("label", { top: `${h * .07}px`, fontSize: `${Math.max(minimum, u * .04)}px`, color: config.accent });
  style("title", { top: `${h * .1}px` }); fitHyperframesText("title", u * .095, h * .17, minimum);
  style("subtitle", { top: `${h * .83}px` }); fitHyperframesText("subtitle", u * .045, h * .1, minimum);
  style("media", { display: media ? "block" : "none", zIndex: "0", left: "0", top: "0", width: `${w}px`, height: `${h}px`, objectFit: "contain", borderRadius: "0", opacity: "1", transform: "none", filter: "none" });
  if (config.packageId === "hf-screen-focus") {
    style("dim", { display: "block", zIndex: "1", opacity: String(num("dim", .65) * progress) });
    const x = num("cropX", .15), y = num("cropY", .2), cw = num("cropWidth", .7), ch = num("cropHeight", .35);
    const base = Math.min(w / iw, h / ih), sourceW = iw * cw, sourceH = ih * ch;
    const endScale = Math.min(w * .85 / sourceW, h * .52 / sourceH);
    const width = mix(sourceW * base, sourceW * endScale, progress), height = mix(sourceH * base, sourceH * endScale, progress);
    const left = mix((w - iw * base) / 2 + x * iw * base, (w - sourceW * endScale) / 2, progress);
    const top = mix((h - ih * base) / 2 + y * ih * base, h * .51 - sourceH * endScale / 2, progress);
    style("focus", { display: media ? "block" : "none", zIndex: "2", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, borderRadius: `${u * .018 * progress}px`, boxShadow: `0 ${u * .035}px ${u * .09}px #0009` });
    const canvas = node("detail") as HTMLCanvasElement;
    if (media) {
      canvas.width = Math.max(1, Math.round(sourceW)); canvas.height = Math.max(1, Math.round(sourceH));
      canvas.getContext("2d")!.drawImage(image, x * iw, y * ih, sourceW, sourceH, 0, 0, canvas.width, canvas.height);
    }
    style("outline", { left: `${num("highlightX", .05) * 100}%`, top: `${num("highlightY", .1) * 100}%`, width: `${num("highlightWidth", .9) * 100}%`, height: `${num("highlightHeight", .8) * 100}%`, border: `${Math.max(2, u * .006)}px solid ${config.accent}`, borderRadius: `${u * .006}px`, opacity: String(progress) });
  } else if (config.packageId === "hf-image-camera") {
    const zoom = mix(num("fromZoom", 1), num("zoom", 2.5), progress), base = Math.max(w / iw, h / ih) * zoom;
    const width = iw * base, height = ih * base, tx = num("targetX", .5), ty = num("targetY", .5);
    const left = clamp(w / 2 - mix(num("fromX", .5), tx, progress) * width, w - width, 0);
    const top = clamp(h / 2 - mix(num("fromY", .5), ty, progress) * height, h - height, 0);
    style("media", { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, objectFit: "fill" });
    style("dim", { display: "block", zIndex: "1", background: "linear-gradient(transparent 50%,#000c)", opacity: "1" });
    const radius = Math.max(8, u * .022);
    style("pin", { display: media ? "block" : "none", zIndex: "2", left: `${left + tx * width - radius}px`, top: `${top + ty * height - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px`, boxSizing: "border-box", borderRadius: "50%", background: config.accent, border: `${Math.max(2, u * .004)}px solid #fff`, boxShadow: `0 0 0 ${radius * .7}px ${config.accent}55`, opacity: String(progress), transform: `scale(${.7 + progress * .3})` });
    style("title", { top: `${h * .72}px` }); fitHyperframesText("title", u * .095, h * .1, minimum);
  } else if (config.packageId === "hf-media-hook" || config.packageId === "hf-color-card") {
    const hook = config.packageId === "hf-media-hook";
    style("stage", { background: hook ? config.background : config.accent });
    style("media", { display: hook && media ? "block" : "none", objectFit: "cover" });
    style("dim", { display: hook ? "block" : "none", zIndex: "1", background: "#000", opacity: String(num("dim", .55)) });
    style("label", { color: config.foreground });
    style("title", { top: `${h * .24}px`, fontWeight: "900", lineHeight: "1.05", textShadow: hook ? `0 ${u * .006}px ${u * .025}px #0008` : "none" });
    fitHyperframesText("title", u * .19, h * .5, minimum);
    // Centre the actual measured heading, not a mostly empty fixed text box.
    style("title", { top: `${(h - node("title").offsetHeight) / 2}px` });
    if (hook) for (const [index, word] of [...node("title").querySelectorAll<HTMLElement>("span")].entries()) {
      const reveal = Array.isArray(config.props.wordTimes) ? Number(config.props.wordTimes[index]) : index * .12;
      const p = config.intensity === 0 ? 1 : clamp((time - reveal) / .16, 0, 1);
      Object.assign(word.style, { opacity: String(p), transform: `translateY(${(1 - p) * u * .04}px) scale(${.9 + p * .1})` });
    }
    if (!hook) style("title", { opacity: String(progress), transform: `scale(${.92 + progress * .08})` });
  } else {
    style("title", { top: `${h * .08}px` }); fitHyperframesText("title", u * .09, h * .14, minimum);
    style("label", { display: "none" });
    style("media", { left: `${w * .2}px`, top: `${h * .25}px`, width: `${w * .6}px`, height: `${h * .3}px`, objectFit: "contain", filter: `drop-shadow(0 0 ${u * .06 * num("glow", .5)}px ${config.accent})` });
    style("tags", { display: "flex", zIndex: "3", justifyContent: "center", flexWrap: "wrap", gap: `${u * .018}px`, left: `${w * .08}px`, top: `${h * .61}px`, width: `${w * .84}px`, fontSize: `${Math.max(minimum, u * .04)}px`, fontWeight: "700" });
    for (let i = 0; i < 6; i++) style(`tag-${i}`, { display: node(`tag-${i}`).textContent ? "block" : "none", color: config.foreground, padding: `${u * .012}px ${u * .025}px`, border: `${Math.max(1, u * .002)}px solid ${config.accent}`, borderRadius: `${u * .008}px` });
    style("cta", { display: node("cta").textContent ? "block" : "none", zIndex: "3", left: `${w * .15}px`, top: `${h * .73}px`, width: `${w * .7}px`, background: config.accent, color: config.foreground, padding: `${u * .025}px`, borderRadius: `${u * .018}px`, boxSizing: "border-box", lineHeight: "1.15" });
    fitHyperframesText("cta", u * .055, h * .13, minimum);
    style("media", { transform: `scale(${.92 + progress * .08})`, opacity: String(progress) });
    style("tags", { opacity: String(progress) }); style("cta", { opacity: String(progress) }); style("title", { opacity: String(progress) });
    style("subtitle", { top: `${h * .865}px` }); fitHyperframesText("subtitle", u * .032, h * .06, minimum);
  }
  return true;
}
