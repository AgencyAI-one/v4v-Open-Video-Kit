import { editorFontCss } from "../core/fonts.js";
import type { EditorClip } from "../core/schema.js";
import { activeWordMotion, mixTextColor, textMotion } from "../core/text-style.js";

export type TextPaint = {
  kind: "glyph" | "background";
  points: { x: number; y: number }[];
  color: string;
  alpha: number;
  fontSize: number;
  lineFit: number;
  /** Distinct HTML text blocks; inline words share their containing block. */
  textGroup?: string;
  /** HTML collision boxes use the block's line height, excluding font-metric overhang. */
  overlapPoints?: { x: number; y: number }[];
  /** A lexical word split across HTML lines, after minimum-size fitting. */
  brokenWord?: string;
  /** Shadows are deliberately excluded from ink bounds. */
  marker?: boolean;
};
export type TextPaintObserver = (paint: TextPaint) => void;

const envelopes = new WeakMap<AudioBuffer, Float32Array>();
/** RMS envelope at 50 Hz, cached per decoded source; silence remains zero. */
export function audioEnvelopeLevel(buffer: AudioBuffer, sourceTime: number) {
  if (sourceTime < 0 || sourceTime >= buffer.duration) return 0;
  let envelope = envelopes.get(buffer);
  if (!envelope) {
    const count = Math.ceil(buffer.duration * 50);
    envelope = new Float32Array(count);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let bucket = 0; bucket < count; bucket++) {
        const start = Math.floor(bucket * buffer.sampleRate / 50);
        const end = Math.min(samples.length, Math.floor((bucket + 1) * buffer.sampleRate / 50));
        let sum = 0, size = 0;
        for (let index = start; index < end; index += 8) { sum += samples[index] ** 2; size++; }
        envelope[bucket] += size ? sum / size / buffer.numberOfChannels : 0;
      }
    }
    for (let index = 0; index < count; index++) envelope[index] = Math.sqrt(envelope[index]);
    envelopes.set(buffer, envelope);
  }
  return envelope[Math.min(envelope.length - 1, Math.floor(sourceTime * 50))] || 0;
}

function roundedBox(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  if (radius && typeof ctx.roundRect === "function") {
    ctx.beginPath(); ctx.roundRect(x, y, width, height, Math.min(radius, height / 2, width / 2)); ctx.fill();
  } else ctx.fillRect(x, y, width, height);
}

export function drawEditorText(ctx: CanvasRenderingContext2D, clip: EditorClip, local: number, width: number, pixelScale: number, audioLevel: number, observe?: TextPaintObserver) {
  const size = clip.fontSize * pixelScale;
  const motion = textMotion(clip, local, clip.duration, audioLevel);
  ctx.globalAlpha *= motion.alpha;
  ctx.translate(motion.x * size, motion.y * size);
  ctx.scale(motion.scale, motion.scale);
  ctx.font = editorFontCss(clip.fontFamily, clip.fontWeight, size, clip.customFont);
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${clip.letterSpacing * size}px`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  let currentFit = 1;
  const record = (kind: TextPaint["kind"], x: number, y: number, w: number, h: number, color: string, marker = false) => {
    if (!observe || ctx.globalAlpha < 0.05 || w <= 0 || h <= 0) return;
    const m = ctx.getTransform();
    observe({ kind, color, alpha: ctx.globalAlpha, fontSize: size * Math.hypot(m.a, m.b), lineFit: currentFit, marker,
      points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => ({ x: m.a * px + m.c * py + m.e, y: m.b * px + m.d * py + m.f })) });
  };
  const box = (x: number, y: number, w: number, h: number, radius: number, marker = false) => {
    record("background", x, y, w, h, String(ctx.fillStyle), marker);
    roundedBox(ctx, x, y, w, h, radius);
  };
  const effect = clip.activeWordEffect === "none" && clip.textAnimation === "karaoke" ? "color" : clip.activeWordEffect;
  const animatedWords = ["pop", "shake", "swing", "spin", "box"].includes(effect);
  const displayedWords = clip.text.trim().split(/\s+/);
  const timedWordsMatch = clip.wordTimings.length === displayedWords.length && clip.wordTimings.every((word, i) => word.text.trim() === displayedWords[i]);
  const timed = effect !== "none" && timedWordsMatch;
  const padding = timed ? size * (effect === "box" ? 0.14 : animatedWords ? 0.05 : 0) : 0;
  const space = Math.max(ctx.measureText(" ").width, size * 0.22);
  const lineHeight = size * clip.lineHeight;
  const displayedText = clip.textTransform === "uppercase" ? clip.text.toUpperCase() : clip.text;
  type Token = { text: string; index: number; width: number };
  const lines: Token[][] = [];
  // Reserve the active word's outward growth in its neighbouring gap. Only one
  // word grows at a time, so the whole phrase needn't be stretched to fit it.
  const gap = (left: Token, right: Token) => timed && effect === "pop"
    ? Math.max(space, Math.max(left.width, right.width) * 0.16 * clip.animationIntensity - padding * 2 + size * 0.08)
    : space;
  const lineWidth = (line: Token[]) => line.reduce((sum, token, i) => sum + token.width + padding * 2 + (i ? gap(line[i - 1], token) : 0), 0);
  let index = 0;
  for (const paragraph of displayedText.split("\n")) {
    let line: Token[] = [];
    for (const text of paragraph.split(/\s+/).filter(Boolean)) {
      const token = { text, index: index++, width: ctx.measureText(text).width };
      if (line.length && lineWidth([...line, token]) > width * 0.92) { lines.push(line); line = []; }
      line.push(token);
    }
    lines.push(line);
  }
  const alignment = clip.textAlign === "left" ? -1 : clip.textAlign === "right" ? 1 : 0;
  const layout = lines.map(line => {
    const value = line.map(token => token.text).join(" ");
    const advance = lineWidth(line);
    const metrics = alignment && !timed ? ctx.measureText(value) : undefined;
    const stroke = clip.strokeWidth * pixelScale / 2;
    const left = metrics ? metrics.actualBoundingBoxLeft + stroke : advance / 2;
    const right = metrics ? metrics.actualBoundingBoxRight + stroke : advance / 2;
    const inkWidth = left + right;
    const fit = Math.min(1, width * .92 / Math.max(1, advance, alignment ? inkWidth : 0));
    const fittedPanel = clip.textBackground && clip.backgroundFit === "text";
    const inset = fittedPanel ? Math.min(size * .225, Math.max(0, width - inkWidth * fit) / 2) : 0;
    const x = alignment === -1 ? -width / 2 + inset + left * fit
      : alignment === 1 ? width / 2 - inset - right * fit : 0;
    const panelWidth = Math.min(width, (alignment ? inkWidth * fit : advance) + size * .45);
    return { value, advance, fit, x, panelWidth };
  });
  if (clip.textBackground) {
    ctx.fillStyle = clip.backgroundColor;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha *= clip.backgroundOpacity;
    if (clip.backgroundFit === "text") {
      layout.forEach(({ panelWidth: w }, i) => {
        box(alignment * (width - w) / 2 - w / 2, (i - (lines.length - 1) / 2) * lineHeight - size * 0.62, w, size * 1.24, clip.backgroundRadius * pixelScale);
      });
    } else box(-width / 2, -lines.length * lineHeight / 2 - size * 0.2, width, lines.length * lineHeight + size * 0.4, clip.backgroundRadius * pixelScale);
    ctx.globalAlpha = alpha;
  }
  const baseColor = mixTextColor(clip.color, clip.accentColor, motion.colorMix);
  const draw = (value: string, x: number, y: number, color: string, glow = false, marker = false) => {
    if (observe && value.trim()) {
      const metrics = ctx.measureText(value), stroke = clip.strokeWidth * pixelScale / 2;
      record("glyph", x - metrics.actualBoundingBoxLeft - stroke, y - metrics.actualBoundingBoxAscent - stroke,
        metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight + stroke * 2,
        metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent + stroke * 2, color, marker);
    }
    const shadow = clip.textShadow && !marker;
    ctx.shadowColor = glow ? clip.accentColor : shadow ? clip.shadowColor : "transparent";
    ctx.shadowBlur = glow ? size * 0.22 : shadow ? clip.shadowBlur * pixelScale : 0;
    ctx.shadowOffsetY = !glow && shadow ? clip.shadowOffsetY * pixelScale : 0;
    if (clip.strokeWidth > 0) {
      ctx.strokeStyle = clip.strokeColor;
      ctx.lineWidth = clip.strokeWidth * pixelScale;
      ctx.strokeText(value, x, y);
    }
    ctx.fillStyle = color; ctx.fillText(value, x, y);
    ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  };
  lines.forEach((line, lineIndex) => {
    const y = (lineIndex - (lines.length - 1) / 2) * lineHeight;
    const { value, advance: w, fit, x: lineX } = layout[lineIndex];
    ctx.save();
    currentFit = fit;
    ctx.translate(lineX, y); ctx.scale(fit, fit);
    if (!timed) {
      draw(value, 0, 0, baseColor);
    } else {
      let x = -w / 2;
      for (const [tokenIndex, token] of line.entries()) {
        const timing = clip.wordTimings[token.index];
        const active = local >= timing.start && local < timing.end;
        const center = x + padding + token.width / 2;
        if (active) {
          ctx.save(); ctx.translate(center, 0);
          if (animatedWords) {
            const wordMotion = activeWordMotion(effect, local - timing.start, timing.end - timing.start, clip.animationIntensity);
            ctx.translate(wordMotion.x * size, wordMotion.y * size);
            ctx.rotate(wordMotion.rotation); ctx.scale(wordMotion.scale, wordMotion.scale);
          }
          if (effect === "box") {
            ctx.fillStyle = clip.accentColor;
            box(-token.width / 2 - padding, -size * 0.58, token.width + padding * 2, size * 1.16, size * 0.14, true);
          } else if (effect === "underline") {
            ctx.fillStyle = clip.accentColor;
            box(-token.width / 2, size * 0.49, token.width, size * 0.065, size * 0.025, true);
          }
          draw(token.text, 0, 0, effect === "box" ? clip.activeWordColor : effect === "underline" ? baseColor : clip.accentColor, effect === "glow", effect === "box");
          ctx.restore();
        } else draw(token.text, center, 0, baseColor);
        x += token.width + padding * 2 + (line[tokenIndex + 1] ? gap(token, line[tokenIndex + 1]) : 0);
      }
    }
    ctx.restore();
  });
}
