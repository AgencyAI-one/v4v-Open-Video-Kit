import { resolveSceneLayout } from "../core/scene-layout.js";
import type { LayoutBounds } from "../core/layout.js";
import { drawTechniqueStudy } from "./technique-render.js";
import { formatCounterValue } from "../core/motion-blocks.js";
import { legibleInk, resolveMotionStyle } from "../core/product-style.js";
import { editorFontCss } from "../core/fonts.js";
import { ease, seededRandom } from "../core/animation.js";
import type { EditorClip, Timeline } from "../core/schema.js";
import type { StyleMotif } from "../core/library.js";
import { readableColor, contrastRatio } from "../core/color.js";
import { drawReviewedScene, type LibraryMediaFrame, type LibraryTextOptions } from "./reviewed-scenes.js";

function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius = 0) {
  c.beginPath(); c.roundRect(x, y, Math.max(0, w), Math.max(0, h), radius); c.fill();
}
function text(c: CanvasRenderingContext2D, value: string, x: number, y: number, w: number, h: number, size: number, font: string, align: CanvasTextAlign = "left", minimum = 0, onTextBox?: (box?: LayoutBounds) => void, options?: LibraryTextOptions) {
  const centered = options?.verticalAlign === "middle";
  size = Math.max(size, minimum);
  c.textAlign = align;
  c.textBaseline = centered ? "alphabetic" : "top";
  let lines: string[] = [], metrics: TextMetrics[] = [], verticalOffset = 0;
  for (let attempt = 0; attempt < 30; attempt++) {
    c.font = font.replace("SIZE", `${size}px`); lines = [];
    if (options?.singleLine) lines = [value.replace(/\s+/g, " ").trim()];
    else for (const paragraph of value.split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/)) {
        if (line && c.measureText(`${line} ${word}`).width > w) { lines.push(line); line = word; } else line += `${line ? " " : ""}${word}`;
      }
      lines.push(line);
    }
    metrics = lines.map(line => c.measureText(line));
    const top = Math.min(...metrics.map((m, i) => i * size * 1.2 - m.actualBoundingBoxAscent));
    const bottom = Math.max(...metrics.map((m, i) => i * size * 1.2 + m.actualBoundingBoxDescent));
    verticalOffset = centered ? (h - top - bottom) / 2 : minimum ? Math.max(0, -top) : 0;
    const fits = minimum || centered
      ? metrics.every(m => m.actualBoundingBoxLeft + m.actualBoundingBoxRight <= w) && bottom - (centered ? top : Math.min(0, top)) <= h
      : lines.length * size * 1.2 <= h && metrics.every(m => m.width <= w);
    if (fits || size <= (minimum || 8) || minimum > 0 && attempt === 29) break;
    size = minimum ? Math.max(minimum, size * .9) : size * .9;
  }
  onTextBox?.({ left: x, top: y, right: x + w, bottom: y + h });
  try { lines.forEach((line, i) => {
    let tx = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
    const ty = y + i * size * 1.2 + verticalOffset, m = metrics[i];
    // Preserve diacritics and side bearings; never squeeze an unreadable word.
    if (minimum && m.actualBoundingBoxLeft + m.actualBoundingBoxRight <= w) tx = Math.max(x + m.actualBoundingBoxLeft, Math.min(x + w - m.actualBoundingBoxRight, tx));
    if (minimum) c.fillText(line, tx, ty); else c.fillText(line, tx, ty, w);
  }); } finally { onTextBox?.(); }
}

export function drawMotif(c: CanvasRenderingContext2D, motif: StyleMotif, w: number, h: number, time: number, seed: number, accent: string) {
  c.save(); c.strokeStyle = accent; c.fillStyle = accent; c.globalAlpha *= 0.12;
  const u = Math.min(w, h);
  if (["grid", "blueprint", "dots", "pixels"].includes(motif)) {
    const step = u / (motif === "pixels" ? 16 : 14);
    for (let x = 0, i = 0; x < w; x += step, i++) for (let y = 0, j = 0; y < h; y += step, j++) {
      if (motif === "dots") { c.beginPath(); c.arc(x, y, 1.5, 0, Math.PI * 2); c.fill(); }
      else if (motif === "pixels") { if (seededRandom(seed, i * 100 + j) > 0.75) c.fillRect(x, y, step - 2, step - 2); }
      else { c.strokeRect(x, y, step, step); }
    }
  } else if (motif === "orbits") {
    for (let i = 1; i < 6; i++) { c.beginPath(); c.ellipse(w / 2, h / 2, u * 0.14 * i, u * 0.1 * i, time * 0.02, 0, Math.PI * 2); c.stroke(); }
  } else if (motif === "stripes") {
    c.lineWidth = u / 28; for (let x = -h; x < w + h; x += u / 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + h, h); c.stroke(); }
  } else if (motif === "halftone") {
    for (let x = 0; x < w; x += u / 25) for (let y = 0; y < h; y += u / 25) { c.beginPath(); c.arc(x, y, u / 140 * (1 + x / w), 0, Math.PI * 2); c.fill(); }
  } else if (["paper", "film"].includes(motif)) {
    for (let i = 0; i < 1000; i++) { const x = seededRandom(seed, i * 2) * w, y = seededRandom(seed, i * 2 + 1) * h; c.fillRect(x, y, motif === "film" ? 2 : 1, 1); }
    if (motif === "film") { c.globalAlpha = 0.25; c.fillStyle = "#000000"; c.fillRect(0, 0, w, h * 0.045); c.fillRect(0, h * 0.955, w, h * 0.045); }
  } else if (motif === "scanlines") {
    for (let y = 0; y < h; y += 5) c.fillRect(0, y, w, 1);
  } else if (motif === "frame") {
    c.lineWidth = 2; c.strokeRect(w * 0.035, h * 0.035, w * 0.93, h * 0.93);
  } else if (["neon", "waves", "glass"].includes(motif)) {
    for (let i = 0; i < 4; i++) {
      const x = w * (0.15 + i * 0.26) + Math.sin(time * 0.2 + i) * w * 0.04, y = h * (0.3 + i * 0.12);
      const gradient = c.createRadialGradient(x, y, 0, x, y, u * 0.65); gradient.addColorStop(0, accent); gradient.addColorStop(1, "transparent");
      c.fillStyle = gradient; c.fillRect(0, 0, w, h);
    }
    if (motif === "glass") { c.globalAlpha = 0.06; c.fillStyle = "#ffffff"; box(c, w * 0.08, h * 0.1, w * 0.84, h * 0.8, u * 0.04); }
  }
  c.restore();
}

/** Trusted native blocks: deterministic Canvas drawing, editable through JSON props. */
export function drawMotionFrame(c: CanvasRenderingContext2D, clip: EditorClip, timeline: Timeline, local: number, w: number, h: number, media?: CanvasImageSource & { width: number; height: number }, onTextBox?: (box?: LayoutBounds) => void, libraryFrames?: { ids: string[]; frames: LibraryMediaFrame[] }) {
  const motion = clip.motion!, outerWidth = w, outerHeight = h, layout = resolveSceneLayout(clip, timeline, w, h);
  w = layout.width; h = layout.height;
  local += motion.timeOffset || 0;
  const { style, brand, colors } = resolveMotionStyle(motion, timeline);
  const tokens = style.tokens;
  const profile = timeline.styleProfiles?.find(item => item.id === style.id), intensity = profile ? tokens.intensity : 1;
  const p = motion.props;
  const str = (key: string, fallback = "") => typeof p[key] === "string" ? p[key] as string : fallback;
  const num = (key: string, fallback: number) => typeof p[key] === "number" ? p[key] as number : fallback;
  const list = (key: string, fallback: string[]) => Array.isArray(p[key]) ? (p[key] as unknown[]).map(String) : fallback;
  const foreground = brand.foreground || tokens.foreground, accent = brand.accent || tokens.accent, background = brand.background || tokens.background;
  const font = brand.font || tokens.font;
  const fontTemplate = editorFontCss(font, 700, 1, brand.customFont).replace("1px", "SIZE");
  const unit = Math.min(w, h), margin = unit * 0.075, inner = w - margin * 2;
  const title = str("title", clip.name), subtitle = str("subtitle"), items = list("items", ["First idea", "Supporting evidence", "Next step"]);
  const staticProfile = Boolean(profile && (intensity === 0 || tokens.motion === "cut"));
  const enter = staticProfile ? 1 : ease(Math.min(1, local / (profile ? .3 + (1 - intensity) * .7 : .65)), tokens.motion === "spring" ? "back-out" : "ease-out");
  const reveal = tokens.motion === "cut" ? 1 : Math.min(1, enter);
  c.save(); c.translate(-outerWidth / 2, -outerHeight / 2);
  c.beginPath(); c.rect(0, 0, outerWidth, outerHeight); c.clip();
  if (motion.blockId === "library") {
    c.translate(layout.left, layout.top);
    drawReviewedScene(c, { ...p, ...(staticProfile ? { intensity: 0 } : {}) }, local, w, h, libraryFrames?.frames || (media ? [media] : []),
      (value,x,y,width,height,size,align="left",options) => text(c,value,x,y,width,height,size,fontTemplate,align,layout.minFontSize,onTextBox,options),
      { background, foreground, accent, titleSurface: brand.background || (colors === "style" ? background : undefined) }, motion.seed, libraryFrames?.ids || (motion.mediaAssetId ? [motion.mediaAssetId] : []),
      { duration: motion.sourceDuration || clip.duration, font: size => fontTemplate.replace("SIZE", `${size}px`) });
    c.restore(); return;
  }
  c.fillStyle = brand.background || tokens.background; c.fillRect(0, 0, outerWidth, outerHeight);
  if (motion.blockId !== "technique") drawMotif(c, tokens.motif, outerWidth, outerHeight, staticProfile ? 0 : local * intensity, motion.seed, accent);
  c.translate(layout.left, layout.top);
  if (motion.layout) { c.beginPath(); c.rect(0, 0, w, h); c.clip(); }
  if (motion.blockId === "technique") {
    drawTechniqueStudy(c, str("techniqueId", "dolly-in"), local, motion.sourceDuration || clip.duration, w, h, motion.seed, num("strength", 1), title, subtitle, layout.minFontSize);
    c.restore(); return;
  }
  c.globalAlpha *= reveal;
  c.translate(0, (1 - enter) * unit * 0.06 * intensity);
  const center = p.align === "center" || (p.align !== "left" && (tokens.layout === "center" || tokens.layout === "poster"));
  const align = center ? "center" : "left";
  const write = (value: string, x: number, y: number, width: number, height: number, size = unit * 0.075, alignment: CanvasTextAlign = align) => text(c, value, x, y, width, height, size, fontTemplate, alignment, layout.minFontSize, onTextBox);
  const label = () => { c.fillStyle = readableColor(background, accent, foreground); write(str("label", brand.name || ""), margin, margin, inner, unit * (colors ? .09 : .06), unit * (colors ? .04 : .022), colors ? align : "left"); };
  const image = (x: number, y: number, iw: number, ih: number) => {
    c.save(); c.fillStyle = media ? background : accent; c.globalAlpha *= media ? 1 : 0.12; box(c, x, y, iw, ih, tokens.radius);
    if (media) { c.beginPath(); c.rect(x, y, iw, ih); c.clip(); const s = Math.min(iw / media.width, ih / media.height); c.drawImage(media, x + (iw - media.width * s) / 2, y + (ih - media.height * s) / 2, media.width * s, media.height * s); }
    c.restore();
  };
  label(); c.fillStyle = foreground;
  switch (motion.blockId) {
    case "background": break;
    case "counter": {
      write(title, margin, h * .2, inner, h * .16, unit * num("titleSize", colors ? .105 : .075));
      const amount = num("value", 0), initial = num("counterFrom", 0);
      const duration = num("counterDuration", colors ? 0 : Math.min(2, motion.sourceDuration || clip.duration));
      const count = duration === 0 ? amount : initial + (amount - initial) * ease(local / duration, "ease-out");
      const decimals = num("counterDecimals", Math.min(4, (String(amount).split(".")[1] || "").length));
      const display = formatCounterValue(count, decimals, timeline.language);
      c.fillStyle = legibleInk(background, readableColor(background, accent, foreground));
      write(`${display}${str("suffix")}`, margin, h * .42, inner, h * .25, unit * .22);
      c.fillStyle = foreground; write(subtitle, margin, h * .74, inner, h * .12, unit * (colors ? .05 : .035)); break;
    }
    case "list": case "timeline": {
      write(title, margin, h * 0.14, inner, h * 0.17);
      const row = Math.min(h * 0.12, h * 0.52 / Math.max(1, items.length));
      items.forEach((item, i) => { c.save(); c.globalAlpha *= Math.max(0, Math.min(1, (local - i * 0.18) / 0.3)); c.fillStyle = accent; box(c, margin, h * 0.36 + row * i, unit * 0.045, unit * 0.045, motion.blockId === "timeline" ? unit : 3); c.fillStyle = foreground; write(item, margin + unit * 0.08, h * 0.355 + row * i, inner - unit * 0.08, row * 0.85, unit * 0.04, "left"); c.restore(); }); break;
    }
    case "comparison": {
      write(title, margin, h * 0.16, inner, h * 0.17);
      const gap = unit * 0.04, half = (inner - gap) / 2;
      for (let i = 0; i < 2; i++) { c.fillStyle = i ? accent : foreground; c.save(); c.globalAlpha *= 0.1; box(c, margin + i * (half + gap), h * 0.4, half, h * 0.35, tokens.radius); c.restore(); c.fillStyle = foreground; write(str(i ? "right" : "left", i ? "After" : "Before"), margin + i * (half + gap) + gap / 2, h * 0.48, half - gap, h * 0.23, unit * 0.06, "center"); } break;
    }
    case "chart": {
      write(title, margin, h * 0.15, inner, h * 0.16);
      const values = Array.isArray(p.values) ? (p.values as unknown[]).map(Number).filter(Number.isFinite).slice(0, 12) : [];
      if (!values.length) { write(str("emptyLabel", "Add verified values"), margin, h * 0.5, inner, h * 0.15, unit * 0.04); break; }
      const max = Math.max(1, ...values), step = inner / Math.max(1, values.length);
      values.forEach((value, i) => { const bh = Math.max(0, value / max) * h * 0.4 * ease(local / 1.2, "ease-out"); c.fillStyle = accent; box(c, margin + i * step, h * 0.8 - bh, step * 0.7, bh, 2); c.fillStyle = foreground; write(String(value), margin + i * step, h * 0.82, step * 0.7, h * 0.06, unit * 0.03, "center"); }); break;
    }
    case "browser": case "device": {
      write(title, margin, h * 0.13, inner, h * 0.17);
      const bw = motion.blockId === "device" ? Math.min(inner, h * 0.32) : inner, bx = (w - bw) / 2;
      c.fillStyle = foreground; box(c, bx - 3, h * 0.34 - 3, bw + 6, h * 0.5 + 6, tokens.radius + 4);
      c.fillStyle = tokens.background; box(c, bx, h * 0.34, bw, h * 0.5, tokens.radius);
      for (let i = 0; i < 3; i++) { c.fillStyle = accent; c.beginPath(); c.arc(bx + 12 + i * 12, h * 0.34 + 14, 3, 0, Math.PI * 2); c.fill(); }
      const ix = bx + 8, iy = h * 0.34 + 30, iw = bw - 16, ih = h * 0.5 - 38;
      image(ix, iy, iw, ih);
      if (!media) {
        c.save(); c.beginPath(); c.rect(ix, iy, iw, ih); c.clip();
        const pad = Math.min(unit * 0.035, iw * 0.1), row = ih * 0.17;
        c.fillStyle = accent; write(str("url", "example.com"), ix + pad, iy + pad, iw - pad * 2, row, unit * 0.028, "left");
        items.slice(0, 3).forEach((item, i) => {
          const top = iy + ih * 0.25 + i * row;
          c.fillStyle = foreground; c.save(); c.globalAlpha *= 0.08; box(c, ix + pad, top, iw - pad * 2, row * 0.8, 4); c.restore();
          c.fillStyle = foreground; write(item, ix + pad * 2, top + row * 0.18, iw - pad * 4, row * 0.6, unit * 0.03, "left");
        });
        c.fillStyle = accent; write(subtitle, ix + pad, iy + ih * 0.84, iw - pad * 2, ih * 0.12, unit * 0.022, "left"); c.restore();
      }
      if (media && subtitle) { c.fillStyle = foreground; write(subtitle, margin, h * .88, inner, h * .07, unit * .025, "left"); }
      break;
    }
    case "product": {
      const split = w > h;
      const iw = split ? w * 0.45 : inner, ih = split ? h * 0.65 : h * 0.42;
      image(margin, h * 0.18, iw, ih);
      const tx = split ? w * 0.56 : margin, ty = split ? h * 0.25 : h * 0.65, tw = split ? w * 0.37 : inner;
      write(title, tx, ty, tw, h * 0.16, unit * 0.065, "left"); c.fillStyle = accent; write(str("price", subtitle), tx, ty + h * 0.17, tw, h * 0.1, unit * 0.055, "left"); break;
    }
    case "code": {
      write(title, margin, h * 0.15, inner, h * 0.16); c.fillStyle = accent;
      const source = str("code", "const idea = 'Make it clear';\nrender(idea);");
      const shown = tokens.motion === "type" && !staticProfile ? source.slice(0, Math.floor(local * 28)) : source;
      write(shown, margin, h * 0.4, inner, h * 0.42, unit * 0.04, "left"); break;
    }
    case "quote":
      c.fillStyle = accent; write("“", margin, h * 0.16, inner, h * 0.15, unit * 0.18);
      c.fillStyle = foreground; write(str("quote", title), margin, h * 0.35, inner, h * 0.35, unit * 0.075); c.fillStyle = accent; write(str("author", subtitle), margin, h * 0.77, inner, h * 0.1, unit * 0.035); break;
    case "callout":
      image(margin, h * 0.2, inner, h * 0.55); c.strokeStyle = accent; c.lineWidth = unit * 0.006; c.beginPath(); c.moveTo(w * 0.72, h * 0.5); c.lineTo(w * 0.55, h * 0.71); c.stroke(); c.fillStyle = foreground; write(title, margin, h * 0.78, inner, h * 0.14, unit * 0.06); break;
    case "end-card":
      write(title, margin, h * 0.3, inner, h * 0.25, unit * 0.11); c.fillStyle = accent; box(c, w * 0.18, h * 0.65, w * 0.64, unit * 0.12, tokens.radius); c.fillStyle = contrastRatio(accent, background) > contrastRatio(accent, foreground) ? background : foreground; write(str("cta", "Learn more"), w * 0.21, h * 0.65 + unit * 0.03, w * 0.58, unit * 0.07, unit * 0.045, "center"); break;
    case "title": default: {
      const visible = tokens.motion === "type" && !staticProfile ? title.slice(0, Math.floor(local * 24)) : title;
      write(visible, margin, h * (tokens.layout === "editorial" ? 0.24 : 0.32), inner, h * 0.31, unit * num("titleSize", tokens.layout === "poster" ? .14 : colors ? .13 : .1));
      c.fillStyle = accent; box(c, center ? w * 0.4 : margin, h * 0.67, center ? w * 0.2 : unit * 0.16, unit * 0.008, 0);
      c.fillStyle = foreground; write(subtitle, margin, h * 0.73, inner, h * 0.14, unit * (colors ? .055 : .04)); break;
    }
  }
  c.restore();
}
