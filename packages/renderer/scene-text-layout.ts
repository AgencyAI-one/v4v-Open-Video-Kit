import { clipAtTime } from "../core/animation.js";
import { clipGain, type EditorClip, type Timeline } from "../core/schema.js";
import type { LayoutBounds } from "../core/layout.js";
import { resolveSceneLayout } from "../core/scene-layout.js";
import { drawMotionFrame } from "./motion-render.js";
import { createHtmlMotion, type HtmlMotionInstance } from "./html-motion.js";
import type { TextPaint } from "./text-render.js";

type Point = { x: number; y: number };
const corners = (left: number, top: number, right: number, bottom: number): Point[] => [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
const transform = (points: Point[], m: DOMMatrix) => points.map(p => ({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }));
function opaqueHex(color: string) {
  const match = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
  return match && "#" + match.slice(1).map(value => Number(value).toString(16).padStart(2, "0")).join("");
}
const contains = (outer: DOMRect, inner: DOMRect) => inner.left >= outer.left - 1 && inner.top >= outer.top - 1 && inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1;

export function summarizeTextPaints(paints: TextPaint[], outsideBox: boolean) {
  const glyphs = paints.filter(p => p.kind === "glyph"), points = paints.flatMap(p => p.points);
  const bounds: LayoutBounds | undefined = points.length ? { left: Math.min(...points.map(p => p.x)), top: Math.min(...points.map(p => p.y)), right: Math.max(...points.map(p => p.x)), bottom: Math.max(...points.map(p => p.y)) } : undefined;
  return { paints, glyphs, bounds, outsideBox, uiText: [] as Array<{ bounds: LayoutBounds; clipped: boolean }>, minFontSize: glyphs.length ? Math.min(...glyphs.map(p => p.fontSize)) : undefined, minLineFit: glyphs.length ? Math.min(...glyphs.map(p => p.lineFit)) : undefined };
}

/** Observes the trusted renderer's actual draw calls; never modifies global Canvas prototypes. */
function observeCanvasText(ctx: CanvasRenderingContext2D, paints: TextPaint[], onPaint?: (paint: TextPaint) => void) {
  const originalFill = ctx.fillText, originalStroke = ctx.strokeText;
  const observe = (stroke: boolean, value: string, x: number, y: number, maxWidth?: number) => {
    if (!value.trim() || ctx.globalAlpha < .05) return;
    const metrics = ctx.measureText(value), fit = maxWidth === undefined || !metrics.width ? 1 : Math.min(1, maxWidth / metrics.width);
    const m = ctx.getTransform(), padding = stroke ? ctx.lineWidth / 2 : 0;
    const font = Number(ctx.font.match(/([\d.]+)px/)?.[1] || 0), color = stroke ? ctx.strokeStyle : ctx.fillStyle;
    const paint: TextPaint = { kind: "glyph", points: transform(corners(x - metrics.actualBoundingBoxLeft * fit - padding, y - metrics.actualBoundingBoxAscent - padding, x + metrics.actualBoundingBoxRight * fit + padding, y + metrics.actualBoundingBoxDescent + padding), m), color: typeof color === "string" ? color : "#000000", alpha: ctx.globalAlpha, fontSize: font * Math.min(Math.hypot(m.a, m.b) * fit, Math.hypot(m.c, m.d)), lineFit: fit }; paints.push(paint); onPaint?.(paint);
  };
  ctx.fillText = function(value, x, y, maxWidth) { observe(false, value, x, y, maxWidth); originalFill.call(this, value, x, y, maxWidth); };
  ctx.strokeText = function(value, x, y, maxWidth) { observe(true, value, x, y, maxWidth); originalStroke.call(this, value, x, y, maxWidth); };
  return () => { ctx.fillText = originalFill; ctx.strokeText = originalStroke; };
}

type HtmlLayer = { mount: HTMLDivElement; instance: HtmlMotionInstance };
/** Bounded, isolated text-only scene host. Media and embedded media text are deliberately excluded. */
export class SceneTextMeasurer {
  private surface?: HTMLDivElement;
  private root?: HTMLDivElement;
  private html = new Map<string, HtmlLayer>();
  private placeholder = document.createElement("canvas");
  constructor(private ctx: CanvasRenderingContext2D, private timeline: Timeline) { this.placeholder.width = this.placeholder.height = 1; }
  private async htmlLayer(raw: EditorClip) {
    if (!this.root) {
      this.surface = document.createElement("div");
      Object.assign(this.surface.style, { position: "fixed", left: "-20000px", top: "0", width: `${this.timeline.width}px`, height: `${this.timeline.height}px`, pointerEvents: "none" });
      const shadow = this.surface.attachShadow({ mode: "closed" }), reset = document.createElement("style");
      reset.textContent = ":host{all:initial}*{box-sizing:border-box}canvas{display:block}div{margin:0;padding:0;border:0}";
      this.root = document.createElement("div"); Object.assign(this.root.style, { position: "relative", width: `${this.timeline.width}px`, height: `${this.timeline.height}px` });
      shadow.append(reset, this.root); document.body.append(this.surface);
    }
    let layer = this.html.get(raw.id);
    if (!layer) {
      const mount = document.createElement("div"); this.root.append(mount);
      const instance = createHtmlMotion(mount, raw, this.timeline, { get: async () => { throw new Error("Text inspection must not load media."); } }, { textLayoutOnly: true });
      layer = { mount, instance }; this.html.set(raw.id, layer); await instance.prepare();
      while (this.html.size > 24) { const id = this.html.keys().next().value!, oldest = this.html.get(id)!; oldest.instance.dispose(); oldest.mount.remove(); this.html.delete(id); }
    } else { this.html.delete(raw.id); this.html.set(raw.id, layer); }
    return layer;
  }
  async measure(raw: EditorClip, time: number) {
    const local = Math.max(0, time - raw.start), clip = clipAtTime(raw, local), w = clip.width * this.timeline.width, h = clip.height * this.timeline.height, paints: TextPaint[] = [];
    if (!clip.motion?.htmlPackageId) {
      const ctx = this.ctx; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clip.opacity * clipGain(clip, local);
      ctx.translate((clip.x + clip.width / 2) * this.timeline.width, (clip.y + clip.height / 2) * this.timeline.height); ctx.rotate(clip.rotation * Math.PI / 180); ctx.scale(clip.scale, clip.scale);
      let assignedBox: { bounds: LayoutBounds; inverse: DOMMatrix } | undefined, outsideAssignedBox = false;
      const inverse = ctx.getTransform().inverse(), region = resolveSceneLayout(clip, this.timeline, w, h), restore = observeCanvasText(ctx, paints, paint => {
        if (assignedBox) outsideAssignedBox ||= transform(paint.points, assignedBox.inverse).some(p => p.x < assignedBox!.bounds.left - .5 || p.x > assignedBox!.bounds.right + .5 || p.y < assignedBox!.bounds.top - .5 || p.y > assignedBox!.bounds.bottom + .5);
      });
      try { drawMotionFrame(ctx, clip, this.timeline, local, w, h, clip.motion?.mediaAssetId ? this.placeholder : undefined, bounds => { assignedBox = bounds ? { bounds, inverse: ctx.getTransform().inverse() } : undefined; }); }
      finally { restore(); ctx.restore(); }
      const left = -w / 2 + region.left, top = -h / 2 + region.top;
      const outsideBox = outsideAssignedBox || paints.some(p => transform(p.points, inverse).some(v => v.x < left - .5 || v.x > left + region.width + .5 || v.y < top - .5 || v.y > top + region.height + .5));
      return summarizeTextPaints(paints, outsideBox);
    }
    const { mount, instance } = await this.htmlLayer(raw);
    Object.assign(mount.style, { position: "absolute", left: `${clip.x * this.timeline.width}px`, top: `${clip.y * this.timeline.height}px`, width: `${w}px`, height: `${h}px`, opacity: String(clip.opacity * clipGain(clip, local)), transform: `rotate(${clip.rotation}deg) scale(${clip.scale})`, transformOrigin: "center center" });
    await instance.renderAt(local, w, h);
    const origin = this.root!.getBoundingClientRect(); let outsideBox = false;
    const textGroups = new Map<Element, string>(), measuredPanels = new Set<Element>();
    const words = new Intl.Segmenter(undefined, { granularity: "word" });
    const walker = document.createTreeWalker(mount, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.trim()) continue;
      const parent = node.parentElement!; let alpha = 1, scale = 1, visible = true;
      const clipping: DOMRect[] = [];
      for (let ancestor: HTMLElement | null = parent; ancestor && ancestor !== this.root; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor); alpha *= Number(style.opacity);
        if (style.display === "none" || style.visibility !== "visible") visible = false;
        if (style.transform !== "none") { const m = new DOMMatrix(style.transform); scale *= Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)); }
        if ([style.overflowX, style.overflowY].some(v => ["hidden", "clip", "scroll", "auto"].includes(v))) clipping.push(ancestor.getBoundingClientRect());
      }
      if (!visible || alpha < .05) continue;
      const style = getComputedStyle(parent), range = document.createRange();
      // Word-reveal spans and inline styling belong to one text block. Comparing
      // them with one another would mistake normal word animation for a collision.
      let block = parent;
      while (block.parentElement && block.parentElement !== mount && ["inline", "inline-block", "contents"].includes(getComputedStyle(block).display)) block = block.parentElement;
      if (!measuredPanels.has(block)) {
        measuredPanels.add(block);
        const css = getComputedStyle(block), color = opaqueHex(css.backgroundColor);
        if (color && css.backgroundImage === "none" && parseFloat(css.borderRadius) === 0) {
          const rect = block.getBoundingClientRect();
          paints.push({ kind: "background", points: corners(rect.left - origin.left, rect.top - origin.top, rect.right - origin.left, rect.bottom - origin.top), color, alpha, fontSize: 0, lineFit: 1 });
        }
      }
      if (!textGroups.has(block)) textGroups.set(block, block.id || `text-${textGroups.size + 1}`);
      const textGroup = textGroups.get(block)!;
      const blockRect = block.getBoundingClientRect();
      // Whole-node ranges include invisible spaces hanging past a wrapped line.
      // Measure non-whitespace fragments so those spaces cannot masquerade as clipped ink.
      for (const word of node.textContent!.matchAll(/\S+/gu)) {
        range.setStart(node, word.index!); range.setEnd(node, word.index! + word[0].length);
        const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height);
        let brokenWord: string | undefined;
        if (rects.length > 1) for (const part of words.segment(word[0])) {
          if (!part.isWordLike) continue;
          range.setStart(node, word.index! + part.index); range.setEnd(node, word.index! + part.index + part.segment.length);
          const lines = [...range.getClientRects()].filter(rect => rect.width && rect.height);
          // Bidi fragments on one line and normal breaks at hyphens are not split words.
          if (lines.some(rect => Math.abs(rect.top - lines[0].top) > Math.max(1, lines[0].height * .25))) { brokenWord = part.segment; break; }
        }
        for (const rect of rects) {
          if (!rect.width || !rect.height) continue;
          outsideBox ||= clipping.some(box => !contains(box, rect));
          // Range rectangles can exceed the CSS line height for fonts with tall
          // ascent/descent metrics. Keep those conservative bounds for overflow,
          // but do not treat that extra font space as a neighbouring text block.
          const top = Math.max(rect.top, blockRect.top), bottom = Math.max(top, Math.min(rect.bottom, blockRect.bottom));
          paints.push({ kind: "glyph", points: corners(rect.left - origin.left, rect.top - origin.top, rect.right - origin.left, rect.bottom - origin.top), color: opaqueHex(style.color) || style.color, alpha, fontSize: parseFloat(style.fontSize) * scale, lineFit: 1, textGroup, brokenWord, overlapPoints: corners(rect.left - origin.left, top - origin.top, rect.right - origin.left, bottom - origin.top) });
        }
      }
      range.detach();
    }
    const report = summarizeTextPaints(paints, outsideBox);
    const regions = clip.motion.props.uiTextRegions;
    if (clip.motion.htmlPackageId === "hf-image-camera" && Array.isArray(regions)) {
      const image = mount.querySelector<HTMLElement>("#hf-media")!, stage = mount.querySelector<HTMLElement>("#hf-stage")!;
      const viewport = stage.getBoundingClientRect(), imageStyle = image.style;
      const width = parseFloat(imageStyle.width) * clip.scale, height = parseFloat(imageStyle.height) * clip.scale;
      const left = viewport.left - origin.left + parseFloat(imageStyle.left) * clip.scale;
      const top = viewport.top - origin.top + parseFloat(imageStyle.top) * clip.scale;
      for (let i = 0; i < regions.length; i += 4) {
        const [x, y, w, h] = regions.slice(i, i + 4).map(Number);
        const box = { left: left + x * width, top: top + y * height, right: left + (x + w) * width, bottom: top + (y + h) * height };
        const frame = { left: viewport.left - origin.left, right: viewport.right - origin.left, top: viewport.top - origin.top, bottom: viewport.bottom - origin.top };
        const bounds = { left: Math.max(frame.left, box.left), top: Math.max(frame.top, box.top), right: Math.min(frame.right, box.right), bottom: Math.min(frame.bottom, box.bottom) };
        if (bounds.left < bounds.right && bounds.top < bounds.bottom) report.uiText.push({ bounds, clipped: bounds.left > box.left + 1 || bounds.top > box.top + 1 || bounds.right < box.right - 1 || bounds.bottom < box.bottom - 1 });
      }
    }
    return report;
  }
  dispose() { for (const layer of this.html.values()) layer.instance.dispose(); this.html.clear(); this.surface?.remove(); this.root = undefined; this.surface = undefined; }
}
