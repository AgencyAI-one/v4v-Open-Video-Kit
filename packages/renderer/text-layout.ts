import { loadEditorFonts } from "../core/fonts.js";
import { loadTimelineBrandFonts } from "./brand-fonts.js";
import { clipAtTime } from "../core/animation.js";
import { clipGain, timelineSchema, type EditorClip, type Timeline } from "../core/schema.js";
import { resolveLayoutOptions, textContrast, type LayoutBounds, type LayoutIssue, type LayoutOptions, type TextLayoutReport } from "../core/layout.js";
import { drawEditorText, type TextPaint } from "./text-render.js";
import { resolveSafeArea } from "../core/safe-area.js";
import { motionFont } from "../core/product-style.js";
import { SceneTextMeasurer } from "./scene-text-layout.js";
import { isOpaqueHookLayer } from "../core/hook-variants.js";
import { planSceneLayout } from "../core/scene-layout.js";
import { applyEditorOperations } from "../core/operations.js";

type Point = { x: number; y: number };
const boundsOf = (points: Point[]): LayoutBounds => ({ left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)), top: Math.min(...points.map(p => p.y)), bottom: Math.max(...points.map(p => p.y)) });
const union = (a: LayoutBounds | undefined, b: LayoutBounds) => !a ? b : ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
const contains = (a: LayoutBounds, b: LayoutBounds, tolerance = 0.5) => b.left >= a.left - tolerance && b.top >= a.top - tolerance && b.right <= a.right + tolerance && b.bottom <= a.bottom + tolerance;
const intersects = (a: LayoutBounds, b: LayoutBounds) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
function polygonContains(outer: Point[], inner: Point[]) {
  return inner.every(p => {
    const sides = outer.map((a, i) => { const b = outer[(i + 1) % outer.length]; return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); });
    return sides.every(s => s >= -0.01) || sides.every(s => s <= 0.01);
  });
}
function polygonsOverlap(a: Point[], b: Point[]) {
  for (const polygon of [a, b]) for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], axis = { x: -(q.y - p.y), y: q.x - p.x };
    const pa = a.map(v => v.x * axis.x + v.y * axis.y), pb = b.map(v => v.x * axis.x + v.y * axis.y);
    if (Math.min(Math.max(...pa), Math.max(...pb)) <= Math.max(Math.min(...pa), Math.min(...pb)) + Math.hypot(axis.x, axis.y)) return false;
  }
  return true;
}
function sampleFrames(timeline: Timeline, clips: EditorClip[], max: number) {
  const candidates = new Set<number>(), add = (t: number, clip: EditorClip) => {
    const frame = Math.max(Math.ceil(clip.start * timeline.fps), Math.min(Math.ceil((clip.start + clip.duration) * timeline.fps) - 1, Math.round(t * timeline.fps)));
    if (frame >= clip.start * timeline.fps && frame < (clip.start + clip.duration) * timeline.fps) candidates.add(frame);
  };
  for (const clip of clips) {
    for (let t = 0; t < clip.duration; t += 0.25) add(clip.start + t, clip);
    for (const t of [0, 1 / timeline.fps, 0.1, 0.2, 0.3, clip.duration / 2, clip.duration - 0.1, clip.duration - 1 / timeline.fps]) if (t >= 0 && t < clip.duration) add(clip.start + t, clip);
    for (const word of clip.wordTimings) for (const t of [word.start, (word.start + word.end) / 2, word.end - 1 / timeline.fps]) add(clip.start + t, clip);
    for (const animation of clip.animations || []) for (const key of animation.keyframes) {
      const t = key.time - (animation.timeOffset || 0); if (t >= 0 && t < clip.duration) for (const delta of [-1 / timeline.fps, 0, 1 / timeline.fps]) add(clip.start + t + delta, clip);
    }
  }
  const sorted = [...candidates].sort((a, b) => a - b);
  return { count: sorted.length, frames: sorted.length <= max ? sorted : Array.from({ length: max }, (_, i) => sorted[Math.round(i * (sorted.length - 1) / (max - 1))]) };
}

/** Uses the renderer's actual glyph measurements and transforms, with no media download. */
export function measureTextFrame(ctx: CanvasRenderingContext2D, raw: EditorClip, timeline: Timeline, time: number, audioLevel = 0) {
  const local = time - raw.start, clip = clipAtTime(raw, local), paints: TextPaint[] = [];
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clip.opacity * clipGain(clip, local);
  ctx.translate((clip.x + clip.width / 2) * timeline.width, (clip.y + clip.height / 2) * timeline.height);
  ctx.rotate(clip.rotation * Math.PI / 180); ctx.scale(clip.scale, clip.scale);
  // Assigned box follows geometry but not the text's own entrance/word animation.
  const m = ctx.getTransform(), box = { left: -clip.width * timeline.width / 2, right: clip.width * timeline.width / 2, top: -clip.height * timeline.height / 2, bottom: clip.height * timeline.height / 2 };
  drawEditorText(ctx, clip.useBrandFont ? { ...clip, customFont: timeline.brand?.customFont } : clip, Math.max(0, local), clip.width * timeline.width, 1, audioLevel, paint => paints.push(paint)); ctx.restore();
  const inverse = m.inverse(), outsideBox = paints.filter(p => p.kind === "glyph").some(p => !contains(box, boundsOf(p.points.map(v => ({ x: inverse.a * v.x + inverse.c * v.y + inverse.e, y: inverse.b * v.x + inverse.d * v.y + inverse.f })))));
  const glyphs = paints.filter(p => p.kind === "glyph"), bounds = paints.reduce<LayoutBounds | undefined>((b, p) => union(b, boundsOf(p.points)), undefined);
  return { paints, glyphs, bounds, outsideBox, uiText: [] as Array<{ bounds: LayoutBounds; clipped: boolean }>, minFontSize: glyphs.length ? Math.min(...glyphs.map(p => p.fontSize)) : undefined, minLineFit: glyphs.length ? Math.min(...glyphs.map(p => p.lineFit)) : undefined };
}

export async function inspectTextLayout(raw: unknown, input: Partial<LayoutOptions> = {}, signal?: AbortSignal): Promise<TextLayoutReport> {
  signal?.throwIfAborted();
  const timeline = timelineSchema.parse(raw), options = resolveLayoutOptions(timeline, input);
  await loadTimelineBrandFonts(timeline);
  const clips = timeline.clips.filter(c => (c.kind === "text" && c.text.trim() || c.kind === "motion") && !timeline.tracks.find(t => t.id === c.trackId)?.hidden);
  await loadEditorFonts([...new Set(clips.map(c => c.motion ? motionFont(c.motion, timeline) : c.fontFamily))]);
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d")!, scenes = new SceneTextMeasurer(ctx, timeline), profile = resolveSafeArea(timeline);
  const full = { left: 0, top: 0, right: timeline.width, bottom: timeline.height }, safe = { left: options.safeArea.left * timeline.width, top: options.safeArea.top * timeline.height, right: (1 - options.safeArea.right) * timeline.width, bottom: (1 - options.safeArea.bottom) * timeline.height };
  let truncated = false, overlapComparisons = 0;
  const issues = new Map<string, LayoutIssue>(), add = (issue: Omit<LayoutIssue, "severity">) => { const key = `${issue.code}:${issue.clipId || ""}:${issue.otherClipId || ""}${issue.elementId ? `:${issue.elementId}:${issue.otherElementId}` : ""}`; if (!issues.has(key)) { if (issues.size >= 2000) truncated = true; else issues.set(key, { severity: "P1", ...issue }); } };
  const stats = new Map<string, TextLayoutReport["clips"][number]>(clips.map(c => [c.id, { clipId: c.id, measurement: c.motion?.htmlPackageId ? "dom-line-boxes" : "canvas-glyphs", samples: 0 }]));
  const transitionWindows = (timeline.transitions || []).flatMap(transition => {
    const to = timeline.clips.find(clip => clip.id === transition.toClipId)!;
    return timeline.tracks.find(track => track.id === to.trackId)?.hidden ? [] : [{ start: to.start - transition.duration / 2, end: to.start + transition.duration / 2, ids: [transition.fromClipId, transition.toClipId] }];
  });
  const layerOrder = new Map(timeline.tracks.map((track, index) => [track.id, index]));
  const opaqueLayers = timeline.clips.filter(clip => isOpaqueHookLayer(clip) && !timeline.tracks.find(track => track.id === clip.trackId)?.hidden);
  const samples = sampleFrames(timeline, clips, options.maxSamples); let measurements = 0, sampledFrames = 0, limited = samples.frames.length < samples.count;
  if (!profile.aspectMatches) add({ code: "SAFE_AREA_ASPECT", message: "The saved guide uses a different aspect ratio. Select a matching profile or define a custom destination guide." });
  try {
  outer: for (const frame of samples.frames) {
    signal?.throwIfAborted();
    const time = frame / timeline.fps, active: { clip: EditorClip; measure: ReturnType<typeof measureTextFrame> }[] = [];
    sampledFrames++;
    const transitioning = new Set(transitionWindows.filter(window => time >= window.start && time < window.end).flatMap(window => window.ids));
    const cover = opaqueLayers.filter(clip => time >= clip.start && time < clip.start + clip.duration && !transitioning.has(clip.id));
    for (const clip of clips) {
      if (time < clip.start || time >= clip.start + clip.duration) continue;
      if (cover.some(top => (layerOrder.get(top.trackId) ?? -1) > (layerOrder.get(clip.trackId) ?? -1))) {
        const stat = stats.get(clip.id)!; stat.occludedSamples = (stat.occludedSamples || 0) + 1; continue;
      }
      if (++measurements > 40000) { limited = true; measurements--; break outer; }
      const measure = clip.motion ? await scenes.measure(clip, time) : measureTextFrame(ctx, clip, timeline, time), stat = stats.get(clip.id)!;
      stat.samples++;
      for (const region of measure.uiText) {
        if (region.clipped) add({ clipId: clip.id, time, code: "SCENE_UI_TEXT_CLIPPED", bounds: region.bounds, message: "The camera crop clips a verified UI text region. Reduce zoom or adjust the camera target." });
        if (measure.glyphs.some(glyph => glyph.textGroup === "hf-title" && intersects(boundsOf(glyph.points), region.bounds))) add({ clipId: clip.id, time, code: "SCENE_TITLE_COVERS_UI_TEXT", bounds: region.bounds, message: "The camera heading covers a verified UI text region. Move the heading or adjust the camera." });
      }
      if (!measure.bounds || !measure.glyphs.length) continue;
      stat.bounds = union(stat.bounds, measure.bounds); stat.minFontSize = Math.min(stat.minFontSize ?? Infinity, measure.minFontSize!); stat.minLineFit = Math.min(stat.minLineFit ?? 1, measure.minLineFit!);
      const at = { clipId: clip.id, time, bounds: measure.bounds };
      if (!contains(full, measure.bounds)) add({ ...at, code: "TEXT_OFF_CANVAS", message: "Measured text or its panel extends outside the canvas." });
      if (!contains(safe, measure.bounds)) add({ ...at, code: "TEXT_SAFE_AREA", message: "Measured text or its panel crosses the selected editorial safe-area guide. Check your destination's overlays." });
      if (measure.outsideBox) add({ ...at, code: "TEXT_BOX_OVERFLOW", message: clip.motion ? "Scene text extends beyond its clipping container. Review the scene layout or wording." : "Text ink extends beyond its assigned box. Enlarge the box or review a font-size proposal." });
      const size = measure.minFontSize! * 1080 / Math.min(timeline.width, timeline.height);
      if (size + .01 < options.minFontSize) add({ ...at, code: "TEXT_TOO_SMALL", message: `Rendered text is below ${options.minFontSize} px per 1080-pixel short edge, including scaling.`, value: size });
      if (measure.minLineFit! < 0.9) add({ ...at, code: "TEXT_LINE_SQUEEZED", message: "An unbroken word is scaled down by more than 10% to fit its line.", value: measure.minLineFit });
      let unknownContrast = false;
      for (const glyph of measure.glyphs) {
        // Opaque own panels only: media, transparency and effects cannot be inferred from a colour pair.
        const background = measure.paints.find(p => p.kind === "background" && p.alpha >= 0.999 && p.marker === glyph.marker && polygonContains(p.points, glyph.points));
        if (glyph.alpha < 0.999 || glyph.marker || !background || clip.effects?.some(e => e.enabled) || clip.backgroundRadius > 0) { unknownContrast = true; continue; }
        const ratio = textContrast(glyph.color, background.color);
        if (ratio < options.minContrast) add({ ...at, code: "TEXT_LOW_CONTRAST", message: `Text against its opaque panel has contrast below ${options.minContrast}:1.`, value: ratio });
      }
      if (unknownContrast) add({ ...at, code: "TEXT_CONTRAST_REVIEW", message: "Contrast needs frame review: the backdrop, transparency, rounded corners or effects prevent a reliable flat-colour measurement." });
      for (const glyph of measure.glyphs) if (glyph.brokenWord) add({ ...at, code: "TEXT_WORD_BREAK", elementId: glyph.textGroup, message: `The word "${glyph.brokenWord.slice(0, 80)}" breaks across lines. Enlarge the text area or explicitly shorten the wording; review the actual frame.` });
      // Cross-clip checks cannot see a title colliding with its own subtitle.
      // Compare separate DOM blocks, not fragments of the same wrapped heading.
      // These collisions are independent of the compositor's transition window.
      const groups = new Map<string, TextPaint[]>();
      for (const glyph of measure.glyphs) if (glyph.textGroup) {
        const group = groups.get(glyph.textGroup) || []; group.push(glyph); groups.set(glyph.textGroup, group);
      }
      const blocks = [...groups];
      sceneOverlap: for (let a = 0; a < blocks.length; a++) for (let b = a + 1; b < blocks.length; b++) {
        if (overlapComparisons >= 200000) { limited = true; break sceneOverlap; }
        const [elementId, one] = blocks[a], [otherElementId, two] = blocks[b];
        if (issues.has(`TEXT_OVERLAP:${clip.id}::${elementId}:${otherElementId}`)) continue;
        let collision: LayoutBounds | undefined;
        compare: for (const p of one) for (const q of two) {
          if (++overlapComparisons > 200000) break sceneOverlap;
          const firstPoints = p.overlapPoints || p.points, secondPoints = q.overlapPoints || q.points;
          const first = boundsOf(firstPoints), second = boundsOf(secondPoints);
          if (intersects(first, second) && polygonsOverlap(firstPoints, secondPoints)) { collision = union(first, second); break compare; }
        }
        if (collision) add({ code: "TEXT_OVERLAP", clipId: clip.id, elementId, otherElementId, time, bounds: collision, message: `Text elements "${elementId.replace(/^hf-/, "")}" and "${otherElementId.replace(/^hf-/, "")}" overlap within this scene. Move or resize one text element and review the frame.` });
      }
      active.push({ clip, measure });
    }
    // Scene measurement excludes transition transforms/held handles. Ignore overlap
    // involving those scenes during the exact compositor window; other layers still count.
    // Conservative glyph-rectangle overlap, excluding panels and their shadows.
    overlap: for (let a = 0; a < active.length; a++) for (let b = a + 1; b < active.length; b++) {
      if (overlapComparisons >= 200000) { limited = true; break overlap; }
      const one = active[a], two = active[b];
      if (transitioning.has(one.clip.id) || transitioning.has(two.clip.id)) continue;
      if (!intersects(one.measure.bounds!, two.measure.bounds!)) continue;
      const key = `TEXT_OVERLAP:${one.clip.id}:${two.clip.id}`; if (issues.has(key)) continue;
      if (one.measure.glyphs.some(p => two.measure.glyphs.some(q => { if (++overlapComparisons > 200000) return false; return intersects(boundsOf(p.points), boundsOf(q.points)) && polygonsOverlap(p.points, q.points); }))) add({ code: "TEXT_OVERLAP", clipId: one.clip.id, otherClipId: two.clip.id, time, message: "Glyph rectangles from two visible text clips overlap. Review whether this is intentional." });
    }
    // Give an interactive host a chance to paint while checking long timelines.
    if (sampledFrames % 20 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  } finally { scenes.dispose(); }
  const unmeasuredClipIds = [...stats.values()].filter(s => !s.samples && !s.occludedSamples).map(s => s.clipId);
  limited ||= truncated || overlapComparisons > 200000;
  if (limited || unmeasuredClipIds.length) issues.set("TEXT_SAMPLING_LIMIT", { severity: "P1", code: "TEXT_SAMPLING_LIMIT", message: "A bounded frame, comparison or report limit was reached. Inspect a shorter selection; this is not a full-frame proof." });
  for (const clip of clips) {
    if (!stats.get(clip.id)!.samples && stats.get(clip.id)!.occludedSamples) continue;
    if (clip.mask) add({ code: "TEXT_MASK_REVIEW", clipId: clip.id, message: "A geometric mask can hide measured text. Inspect actual frames; automatic layout does not fit text inside a mask." });
    if (clip.motion?.htmlPackageId === "browser-stage" && !clip.motion.mediaAssetId) add({ code: "HTML_PLACEHOLDER_TEXT_REVIEW", clipId: clip.id, message: "The browser placeholder is Canvas text outside DOM line-box measurement. Supply the intended media and review the frame." });
    if (clip.motion && (clip.rotation || clip.animations?.some(a => a.property === "rotation"))) add({ code: "SCENE_ROTATION_REVIEW", clipId: clip.id, message: "Review rotated scene clipping: HTML bounds are axis-aligned line rectangles and internal Canvas clips are not reconstructed." });
    if (clip.audioReactive) add({ code: "TEXT_AUDIO_REACTIVE_REVIEW", clipId: clip.id, message: "Bounds use audio level zero. Inspect actual audio-reactive frames before release." });
  }
  return { needsReview: issues.size > 0, options, profile, units: "canvas-pixels", scope: clips.some(c => c.motion) ? "editable-text-clips" : "native-text-clips", coverage: { sampledFrames, candidateFrames: samples.count, clipMeasurements: measurements, limited, unmeasuredClipIds }, clips: [...stats.values()], issues: [...issues.values()], limitations: ["Sampled native text and motion Canvas glyphs, plus HTML DOM line boxes. Shadows, unannotated text inside images/video, browser media placeholders, faces and platform UI are excluded; no media is downloaded.", "Canvas glyph rectangles include stroke and transforms; HTML word-fragment line boxes exclude trailing wrap spaces but still include vertical font space, not exact ink. Fully opaque, untransformed built-in hook layers exclude covered lower-layer text from measurements. Other occlusion, scene contrast, rotated clipping and transitions require actual frame review. Separate HTML text blocks within one scene are also compared; native scene draw calls are not grouped for internal collision checks. Cross-clip overlaps involving an active transition scene are excluded within its compositor window; internal HTML collisions and unrelated layers remain checked. Intentional overlaps outside transitions and entrance motion can trigger review.", "Editorial safe-area guides are configurable, not official platform specifications. Contrast is measured only against an opaque own flat panel."] };
}

/** A dry-run only. Timing, wording, position and word timings are never changed. */
export async function proposeTextFit(raw: unknown, clipId: string, input: Partial<LayoutOptions> = {}, signal?: AbortSignal) {
  const timeline = timelineSchema.parse(raw), options = resolveLayoutOptions(timeline, input), clip = timeline.clips.find(c => c.id === clipId);
  if (!clip || clip.kind !== "text") throw new Error("Select a text clip.");
  if (timeline.tracks.find(t => t.id === clip.trackId)?.locked) throw new Error("Unlock this text layer before proposing a fit.");
  if (clip.mask) throw new Error("Automatic fit does not fit text inside a geometric mask. Adjust the mask or inspect the text manually.");
  if (clip.audioReactive || clip.animations?.length || !["none", "fade", "color-cycle", "karaoke"].includes(clip.textAnimation) || !["none", "color", "underline", "glow"].includes(clip.activeWordEffect)) throw new Error("Automatic fit supports text without geometry or word movement. Adjust animated text manually and inspect its frames.");
  const minimum = Math.max(8, options.minFontSize * Math.min(timeline.width, timeline.height) / 1080);
  const blocking = new Set(["TEXT_OFF_CANVAS", "TEXT_SAFE_AREA", "TEXT_BOX_OVERFLOW", "TEXT_TOO_SMALL", "TEXT_LINE_SQUEEZED", "SAFE_AREA_ASPECT"]);
  const originalSize = clip.fontSize; let size = originalSize;
  while (size >= minimum - 0.001) {
    const candidate = { ...timeline, clips: [{ ...clip, fontSize: size }] }, report = await inspectTextLayout({ ...candidate, transitions: undefined }, { ...options, maxSamples: Math.min(120, options.maxSamples) }, signal);
    if (!report.issues.some(i => blocking.has(i.code)) && report.clips[0]?.minFontSize !== undefined) return { clipId, originalSize, proposedSize: size, changed: size !== originalSize, operations: size === originalSize ? [] : [{ type: "update_clip" as const, clipId, changes: { fontSize: size } }], report };
    if (size <= minimum) break;
    size = Math.max(minimum, Math.floor(size * 0.92 * 100) / 100);
  }
  throw new Error("No readable font size fits both the text box and safe area. Enlarge or move the box, split the caption, or shorten the wording explicitly.");
}

/** Explicit scene-content proposal. A saved guide alone never changes scene pixels. */
export async function proposeSceneLayout(raw: unknown, clipId: string, signal?: AbortSignal) {
  const timeline = timelineSchema.parse(raw), layout = planSceneLayout(timeline, clipId);
  const operation = { type: "set_scene_layout" as const, clipId, layout }, candidate = applyEditorOperations(timeline, [operation]);
  const selected = candidate.clips.find(c => c.id === clipId)!;
  const report = await inspectTextLayout({ ...candidate, clips: [selected], transitions: undefined }, {}, signal);
  report.limitations.push("This proposal measures the selected scene only. Inspect the complete timeline and actual frames after applying it.");
  const blockers = new Set(["TEXT_OFF_CANVAS", "TEXT_SAFE_AREA", "TEXT_BOX_OVERFLOW", "TEXT_WORD_BREAK", "TEXT_OVERLAP", "TEXT_TOO_SMALL", "TEXT_LINE_SQUEEZED", "TEXT_SAMPLING_LIMIT", "SAFE_AREA_ASPECT", "TEXT_AUDIO_REACTIVE_REVIEW", "TEXT_MASK_REVIEW"]);
  const applicable = !report.issues.some(issue => blockers.has(issue.code)), changed = JSON.stringify(timeline.clips.find(c => c.id === clipId)!.motion!.layout) !== JSON.stringify(layout);
  return { clipId, changed, applicable, proposedLayout: layout, operations: applicable && changed ? [operation] : [], report };
}
