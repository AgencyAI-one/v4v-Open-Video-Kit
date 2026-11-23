import { projectImageCamera } from "../core/image-camera.js";
import { colorCardSurface, legibleInk } from "../core/product-style.js";
import { formatCounterValue } from "../core/motion-blocks.js";
import { ease } from "../core/animation.js";
import type { FrameRequest, SceneConfig } from "./hyperframes-protocol.js";

const node = (id: string) => document.getElementById(`hf-${id}`)!;
const style = (id: string, value: Partial<CSSStyleDeclaration>) => Object.assign(node(id).style, value);
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export function fitHyperframesText(id: string, size: number, height: number, minimum: number) {
  const el = node(id); size = Math.max(size, minimum); el.style.fontSize = `${size}px`;
  // Let long words overflow while fitting so scrollWidth can measure them.
  // Only the minimum-size fallback is allowed to split a title word.
  if (id === "title") el.style.overflowWrap = "normal";
  for (let i = 0; i < 40 && size > minimum && (el.scrollHeight > height + 1 || el.scrollWidth > el.clientWidth + 1); i++) { size = Math.max(minimum, size * .92); el.style.fontSize = `${size}px`; }
  if (id === "title" && size <= minimum && el.scrollWidth > el.clientWidth + 1) el.style.overflowWrap = "anywhere";
}

/** Deterministic, source-pixel compositions. Every frame is a pure seek, including backwards seeks. */
export function renderProductScene(config: SceneConfig, request: FrameRequest) {
  if (!["hf-screen-focus", "hf-image-camera", "hf-media-hook", "hf-color-card", "hf-brand-outro"].includes(config.packageId)) return false;
  const { width: w, height: h, minFontSize: minimum, time, media } = request, u = Math.min(w, h);
  const num = (key: string, fallback: number) => typeof config.props[key] === "number" ? config.props[key] as number : fallback;
  const treatment = config.treatment;
  const entry = clamp(time / num("moveSeconds", .65), 0, 1);
  const progress = config.intensity === 0 || config.packageId === "hf-screen-focus" && config.props.holdCard === true ? 1 : treatment?.motion === "drift" ? ease(entry, "ease-in-out") : treatment?.motion === "type" ? entry : 1 - (1 - entry) ** (treatment?.motion === "spring" ? 5 : 3);
  const image = node("media") as HTMLImageElement;
  const iw = image.naturalWidth || w, ih = image.naturalHeight || h;
  for (const id of ["three", "line", "empty", "focus", "focus-2", "focus-3", "counter", "bar", "pin", "tags", "cta", "dim"]) style(id, { display: "none" });
  for (const id of ["title", "subtitle", "label"]) style(id, { display: "block", zIndex: "3", textAlign: "center", opacity: "1", transform: "none", left: `${w * .075}px`, width: `${w * .85}px` });
  style("label", { top: `${h * .07}px`, fontSize: `${Math.max(minimum, u * .04)}px`, color: config.accent });
  style("title", { top: `${h * .1}px` }); fitHyperframesText("title", u * .095, h * .17, minimum);
  style("subtitle", { top: `${h * .83}px` }); fitHyperframesText("subtitle", u * .045, h * .1, minimum);
  style("media", { display: media ? "block" : "none", zIndex: "0", left: "0", top: "0", width: `${w}px`, height: `${h}px`, objectFit: "contain", borderRadius: "0", opacity: "1", transform: "none", filter: "none" });
  const cropBackdrop = (crop: number[]) => {
    const [x, y, cw, ch] = crop, scale = Math.max(w / (iw * cw), h / (ih * ch));
    const left = w / 2 - (x + cw / 2) * iw * scale, top = h / 2 - (y + ch / 2) * ih * scale;
    style("media", { left: `${left}px`, top: `${top}px`, width: `${iw * scale}px`, height: `${ih * scale}px`, objectFit: "fill" });
    return { scale, left, top };
  };
  if (config.packageId === "hf-screen-focus") {
    const backdrop = Array.isArray(config.props.backgroundCrop) ? cropBackdrop(config.props.backgroundCrop as number[]) : undefined;
    if (node("label").textContent?.trim()) style("title", { top: `${Math.max(h * .1, node("label").offsetTop + node("label").offsetHeight + u * .02)}px` });
    style("dim", { display: "block", zIndex: "1", opacity: String(num("dim", .65) * progress), ...(treatment ? { background: config.background } : {}) });
    const crops = [[num("cropX", .15), num("cropY", .2), num("cropWidth", .7), num("cropHeight", .35)]],
      outlines = [[num("highlightX", .05), num("highlightY", .1), num("highlightWidth", .9), num("highlightHeight", .8)]];
    for (const i of [2, 3]) if (Array.isArray(config.props[`card${i}Crop`])) { crops.push(config.props[`card${i}Crop`] as number[]); outlines.push(config.props[`card${i}Highlight`] as number[] || [.05, .1, .9, .8]); }
    const base = backdrop?.scale ?? Math.min(w / iw, h / ih), gap = u * .025, maxWidth = w * num("maxWidth", .85), maxHeight = h * num("maxHeight", .52);
    const sizes = crops.map(([, , cw, ch]) => ({ width: maxWidth, height: maxWidth * ih * ch / (iw * cw) }));
    const shrink = Math.min(1, Math.max(1, maxHeight - gap * (crops.length - 1)) / sizes.reduce((sum, size) => sum + size.height, 0));
    const totalHeight = sizes.reduce((sum, size) => sum + size.height * shrink, 0) + gap * (crops.length - 1);
    let rowTop = clamp(h * .51 - totalHeight / 2, 0, h - totalHeight);
    crops.forEach(([x, y, cw, ch], i) => {
      const suffix = i ? `-${i + 1}` : "", endWidth = sizes[i].width * shrink, endHeight = sizes[i].height * shrink;
      const width = mix(iw * cw * base, endWidth, progress), height = mix(ih * ch * base, endHeight, progress);
      const left = mix((backdrop?.left ?? (w - iw * base) / 2) + x * iw * base, (w - endWidth) / 2, progress);
      const top = mix((backdrop?.top ?? (h - ih * base) / 2) + y * ih * base, rowTop, progress); rowTop += endHeight + gap;
      style(`focus${suffix}`, { display: media ? "block" : "none", zIndex: String(2 + i), left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, borderRadius: `${u * (treatment?.radius ?? .018) * progress}px`, ...(treatment ? { outline: `${Math.max(1, u * .002 * treatment.outline)}px solid ${config.accent}` } : {}), boxShadow: `0 ${u * .035}px ${u * .09}px #0009` });
      const canvas = node(`detail${suffix}`) as HTMLCanvasElement;
      if (media) { canvas.width = Math.max(1, Math.round(iw * cw)); canvas.height = Math.max(1, Math.round(ih * ch)); canvas.getContext("2d")!.drawImage(image, x * iw, y * ih, iw * cw, ih * ch, 0, 0, canvas.width, canvas.height); }
      const from = config.props[i ? `card${i + 1}HighlightFrom` : "highlightFrom"] as number[] | undefined;
      const highlightProgress = config.intensity === 0 ? 1 : ease(clamp(time / num("highlightDuration", .22), 0, 1), "ease-in-out");
      const [hx, hy, hw, hh] = from ? outlines[i].map((target, axis) => mix(from[axis], target, highlightProgress)) : outlines[i];
      style(`outline${suffix}`, { left: `${hx * 100}%`, top: `${hy * 100}%`, width: `${hw * 100}%`, height: `${hh * 100}%`, border: `${Math.max(2, u * .006 * (treatment?.outline ?? 1))}px solid ${config.accent}`, borderRadius: `${u * .006}px`, opacity: String(progress) });
    });
  } else if (config.packageId === "hf-image-camera") {
    const sourceAspect = num("uiTextAspect", iw / ih);
    const { left, top, width, height } = projectImageCamera(config.props, w, h, media ? iw : sourceAspect, media ? ih : 1, progress);
    const tx = num("targetX", .5), ty = num("targetY", .5);
    style("media", { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, objectFit: "fill" });
    style("dim", { display: "block", zIndex: "1", background: "linear-gradient(transparent 50%,#000c)", opacity: "1" });
    const radius = Math.max(8, u * .022);
    style("pin", { display: media ? "block" : "none", zIndex: "2", left: `${left + num("pinX", tx) * width - radius}px`, top: `${top + num("pinY", ty) * height - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px`, boxSizing: "border-box", borderRadius: "50%", background: config.accent, border: `${Math.max(2, u * .004)}px solid #fff`, boxShadow: `0 0 0 ${radius * .7}px ${config.accent}55`, opacity: String(progress), transform: `scale(${.7 + progress * .3})` });
    style("title", { top: `${h * .72}px` }); fitHyperframesText("title", u * num("titleSize", .095), h * .1, minimum);
    if (typeof config.props.titleY === "number") style("title", { top: `${h * config.props.titleY - node("title").offsetHeight / 2}px` });
  } else if (config.packageId === "hf-media-hook" || config.packageId === "hf-color-card") {
    const hook = config.packageId === "hf-media-hook";
    const fill = hook ? config.background : colorCardSurface(config.props.surface, config.accent, config.background, config.foreground, Boolean(treatment));
    style("stage", { background: fill, color: legibleInk(fill, config.foreground) });
    style("media", { display: hook && media ? "block" : "none", objectFit: "cover" });
    if (hook && Array.isArray(config.props.mediaCrop)) cropBackdrop(config.props.mediaCrop as number[]);
    style("dim", { display: hook ? "block" : "none", zIndex: "1", background: treatment ? config.background : "#000", opacity: String(num("dim", .55)) });
    style("label", { color: hook && !treatment ? config.foreground : legibleInk(fill, config.foreground) });
    style("title", { top: `${h * .24}px`, fontWeight: "900", lineHeight: "1.05", textShadow: hook ? `0 ${u * .006}px ${u * .025}px #0008` : "none" });
    fitHyperframesText("title", u * num("titleSize", .19), h * .5, minimum);
    // Centre the actual measured heading, not a mostly empty fixed text box.
    style("title", { top: `${h * num("titleY", treatment?.titleY ?? .5) - node("title").offsetHeight / 2}px` });
    if (hook) for (const [index, word] of [...node("title").querySelectorAll<HTMLElement>("span")].entries()) {
      const reveal = Array.isArray(config.props.wordTimes) ? Number(config.props.wordTimes[index]) : index * (treatment?.motion === "type" ? .15 : treatment?.motion === "spring" ? .08 : .12);
      const p = config.intensity === 0 ? 1 : clamp((time - reveal) / .16, 0, 1);
      Object.assign(word.style, { opacity: String(p), transform: `translateY(${(1 - p) * u * .04}px) scale(${.9 + p * .1})` });
    }
    if (!hook) style("title", { opacity: String(progress), transform: `scale(${.92 + progress * .08})` });
  } else {
    const reveal = config.props.variant === "reveal";
    style("title", { top: `${h * .08}px` }); fitHyperframesText("title", u * num("titleSize", reveal ? .2 : .09), h * (reveal ? .3 : .14), minimum);
    if (reveal || typeof config.props.titleY === "number") style("title", { top: `${h * num("titleY", .48) - node("title").offsetHeight / 2}px` });
    style("label", { display: "none" });
    style("media", { left: `${w * .2}px`, top: `${h * (reveal ? .12 : .25)}px`, width: `${w * .6}px`, height: `${h * (reveal ? .2 : .3)}px`, objectFit: "contain", filter: `drop-shadow(0 0 ${u * .06 * num("glow", .5)}px ${config.accent})` });
    style("tags", { display: "flex", zIndex: "3", justifyContent: "center", flexWrap: "wrap", gap: `${u * .018}px`, left: `${w * .08}px`, top: `${h * .61}px`, width: `${w * .84}px`, fontSize: `${Math.max(minimum, u * .04)}px`, fontWeight: "700" });
    for (let i = 0; i < 6; i++) style(`tag-${i}`, { display: node(`tag-${i}`).textContent ? "block" : "none", color: config.foreground, padding: `${u * .012}px ${u * .025}px`, border: `${Math.max(1, u * .002)}px solid ${config.accent}`, borderRadius: `${u * .008}px` });
    style("cta", { display: node("cta").textContent ? "block" : "none", zIndex: "3", left: `${w * .15}px`, top: `${h * (reveal ? .8 : .73)}px`, width: `${w * .7}px`, background: config.accent, color: legibleInk(config.accent, config.foreground), padding: `${u * .025}px`, borderRadius: `${u * (treatment?.radius ?? .018)}px`, boxSizing: "border-box", lineHeight: "1.15" });
    fitHyperframesText("cta", u * .055, h * .13, minimum);
    style("media", { transform: `scale(${.92 + progress * .08})`, opacity: String(progress) });
    style("tags", { opacity: String(progress) }); style("cta", { opacity: String(progress) }); style("title", { opacity: String(progress) });
    style("subtitle", { top: `${h * (reveal ? .64 : .865)}px` });
    fitHyperframesText("subtitle", u * num("subtitleSize", reveal ? .055 : .032), h * (typeof config.props.subtitleSize === "number" ? .3 : reveal ? .1 : .06), minimum);
    if (typeof config.props.subtitleY === "number") style("subtitle", { top: `${h * config.props.subtitleY - node("subtitle").offsetHeight / 2}px` });
  }
  if (typeof config.props.counterTo === "number" && ["hf-screen-focus", "hf-color-card"].includes(config.packageId)) {
    const duration = num("counterDuration", 1);
    const p = duration === 0 || config.intensity === 0 ? 1 : clamp((time - num("counterStart", 0)) / duration, 0, 1);
    const value = mix(num("counterFrom", 0), num("counterTo", 100), ease(p, String(config.props.counterEasing || "linear")));
    const decimals = num("counterDecimals", 0), main = value.toFixed(decimals), complement = (100 - Number(main)).toFixed(decimals);
    const format = (number: string) => `${String(config.props.counterPrefix || "")}${config.language && !/^en(?:-|$)/i.test(config.language) ? formatCounterValue(Number(number), decimals, config.language) : number}${String(config.props.counterSuffix || "")}`;
    const paired = config.props.counterComplement === true;
    node("counter").textContent = paired ? `${format(main)} / ${format(complement)}` : format(main);
    const focus = config.packageId === "hf-screen-focus";
    style("counter", { display: "block", zIndex: "6", left: `${w * .075}px`, width: `${w * .85}px`, color: focus ? config.foreground : legibleInk(colorCardSurface(config.props.surface, config.accent, config.background, config.foreground, Boolean(treatment)), config.foreground), lineHeight: "1.05" });
    fitHyperframesText("counter", u * (focus ? .095 : .22), h * .25, minimum);
    style("counter", { top: `${h * num("counterY", focus ? .79 : .5) - node("counter").offsetHeight / 2}px` });
    if (!focus) {
      style("title", { top: `${h * .15}px`, transform: "none", opacity: "1" }); fitHyperframesText("title", u * num("titleSize", .09), h * .16, minimum);
      if (typeof config.props.titleY === "number") style("title", { top: `${h * config.props.titleY - node("title").offsetHeight / 2}px` });
    }
    if (config.props.counterBar === true) {
      // Text audits deliberately omit source media. Use the computed placeholder crop
      // geometry too; a hidden crop has a zero DOM rectangle and would place labels above the canvas.
      const cropStyle = node("focus").style;
      const bounds = !focus ? { left: 0, top: 0, width: w, height: h } : media ? node("focus").getBoundingClientRect() : { left: parseFloat(cropStyle.left), top: parseFloat(cropStyle.top), width: parseFloat(cropStyle.width), height: parseFloat(cropStyle.height) };
      const [x, y, width, height] = config.props.barRegion as number[] || (focus ? [.05, .8, .9, .08] : [.1, .67, .8, .025]);
      style("bar", { display: "block", zIndex: "6", left: `${bounds.left + bounds.width * x}px`, top: `${bounds.top + bounds.height * y}px`, width: `${bounds.width * width}px`, height: `${bounds.height * height}px`, background: "transparent", borderRadius: `${u * .01}px` });
      const percent = clamp(value, 0, 100), colors = config.props.barColors as [string, string] | undefined;
      const opacity = String(num("barOpacity", 1));
      style("bar-fill", { width: `${percent}%`, background: colors?.[0] || (focus ? config.accent : config.foreground), opacity });
      style("bar-rest", { left: `${percent}%`, width: `${100 - percent}%`, background: colors?.[1] || config.foreground + "44", opacity });
      const inside = config.props.counterInsideBar === true;
      if (inside) style("counter", { display: "none" });
      for (const [side, text] of [["left", format(main)], ["right", format(complement)]] as const) {
        const id = `bar-value-${side}`;
        node(id).textContent = text;
        style(id, { display: inside && (side === "left" || paired) ? "block" : "none", left: paired && side === "right" ? "52.5%" : "2.5%", width: paired ? "45%" : "95%", color: config.foreground, lineHeight: "1.05", opacity: "1" });
        fitHyperframesText(id, u * (focus ? .095 : .14), bounds.height * height * .8, minimum);
        style(id, { top: `${(bounds.height * height - node(id).offsetHeight) / 2}px` });
      }
    }
  }
  return true;
}

/** Reusable tags are composited over every scene, including camera and UI beats. */
export function renderSceneTags(config: SceneConfig, request: FrameRequest) {
  const tags = Array.isArray(config.props.tags) ? config.props.tags : config.packageId === "hf-brand-outro" && Array.isArray(config.props.items) ? config.props.items : [];
  const { width: w, height: h, minFontSize } = request, u = Math.min(w, h);
  if (!tags.length) { style("tags", { display: "none" }); return; }
  const defaultY = config.packageId === "hf-brand-outro" ? config.props.variant === "reveal" ? .74 : .61 : .87;
  style("tags", { display: "flex", zIndex: "7", justifyContent: "center", flexWrap: "wrap", gap: `${u * .018}px`, left: `${w * .075}px`, top: `${h * (typeof config.props.tagsY === "number" ? config.props.tagsY : defaultY)}px`, width: `${w * .85}px`, fontSize: `${Math.max(minFontSize, u * .04)}px`, fontWeight: "700", opacity: config.packageId === "hf-brand-outro" ? node("tags").style.opacity || "1" : "1" });
  for (let i = 0; i < 6; i++) style(`tag-${i}`, { display: tags[i] ? "block" : "none", color: config.foreground, background: config.background + "cc", padding: `${u * .012}px ${u * .025}px`, border: `${Math.max(1, u * .002)}px solid ${config.accent}`, borderRadius: `${u * .008}px` });
  if (config.packageId !== "hf-brand-outro" && config.props.tagsY === undefined) {
    const top = Math.min(defaultY * h, h * .91 - node("tags").offsetHeight); style("tags", { top: `${top}px` });
    if (node("subtitle").textContent) {
      const subtitleTop = Math.min(parseFloat(node("subtitle").style.top), top - node("subtitle").offsetHeight - u * .025);
      style("subtitle", { top: `${subtitleTop}px` });
      if (config.packageId === "hf-image-camera" && config.props.titleY === undefined) style("title", { top: `${Math.min(parseFloat(node("title").style.top), subtitleTop - node("title").offsetHeight - u * .025)}px` });
    }
  }
}
