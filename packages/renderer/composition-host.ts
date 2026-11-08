import { clipGain, type EditorClip, type Timeline } from "../core/schema.js";
import { clipAtTime, ease, seededRandom } from "../core/animation.js";
import { loadEditorFonts } from "../core/fonts.js";
import { loadTimelineBrandFonts } from "./brand-fonts.js";
import { creativeStyle } from "../core/library.js";
import { checkTimeline } from "../core/check.js";
import type { EditorTransition } from "../core/creative-schema.js";
import type { EditorResources } from "./render.js";
import { drawClipFrame, compositeTransition } from "./frame-render.js";
import { clipMaskCss } from "./clip-mask.js";
import { createHtmlMotion, type HtmlMotionInstance } from "./html-motion.js";
import { requiresRasterTransition } from "./reviewed-transitions.js";
import { reviewedRasterEffect } from "./reviewed-effects.js";

export const hasHtmlMotion = (timeline: Timeline) => timeline.clips.some(clip => Boolean(clip.motion?.htmlPackageId) && !timeline.tracks.find(track => track.id === clip.trackId)?.hidden);
const position = (node: HTMLElement, width: number, height: number) => Object.assign(node.style, { position: "absolute", left: "0", top: "0", width: `${width}px`, height: `${height}px`, margin: "0", padding: "0", pointerEvents: "none" });
type Layer = { wrapper: HTMLDivElement; canvas?: HTMLCanvasElement; content?: HTMLDivElement; overlay?: HTMLCanvasElement; motion?: HtmlMotionInstance };

/** The same DOM/Canvas layer host serves interactive preview and Chromium frame capture. */
export class CompositionHost {
  private layers = new Map<string, Layer>();
  private surface: HTMLDivElement;
  private content: HTMLDivElement;
  private disposed = false;
  private observer: ResizeObserver;
  constructor(private mount: HTMLElement, private timeline: Timeline, private resources: EditorResources, private width: number, private height: number) {
    this.surface = document.createElement("div"); position(this.surface, width, height);
    const shadow = this.surface.attachShadow({ mode: "closed" });
    const reset = document.createElement("style"); reset.textContent = ":host{all:initial}*{box-sizing:border-box}canvas{display:block}div{margin:0;padding:0;border:0}";
    this.content = document.createElement("div"); position(this.content, width, height); this.content.style.overflow = "hidden"; this.content.style.background = timeline.background;
    shadow.append(reset, this.content); mount.append(this.surface);
    const resize = () => { this.surface.style.transformOrigin = "0 0"; this.surface.style.transform = `scale(${mount.clientWidth / width || 1})`; };
    this.observer = new ResizeObserver(resize); this.observer.observe(mount); resize();
  }
  async prepare() {
    const issues = checkTimeline(this.timeline).issues.filter(issue => issue.severity === "P0");
    if (issues.length) throw new Error(issues.map(issue => issue.message).join(" "));
    const clips = this.timeline.clips.filter(clip => !this.timeline.tracks.find(track => track.id === clip.trackId)?.hidden);
    await loadTimelineBrandFonts(this.timeline, clips);
    await loadEditorFonts(clips.flatMap(clip => clip.kind === "text" ? [clip.fontFamily] : clip.motion ? [clip.motion.styleOverrides?.font || this.timeline.style?.overrides?.font || this.timeline.brand?.font || creativeStyle(clip.motion.styleId || this.timeline.style?.id || "signal-type", this.timeline.styleProfiles).tokens.font] : clip.kind === "shot" ? ["inter" as const] : []));
  }
  private async layer(raw: EditorClip, time: number) {
    let layer = this.layers.get(raw.id);
    if (!layer) {
      const wrapper = document.createElement("div"); position(wrapper, this.width, this.height); layer = { wrapper }; this.layers.set(raw.id, layer);
      this.content.append(wrapper);
      const raster = raw.effects?.some(effect => effect.enabled && (reviewedRasterEffect(effect.id) || effect.id === "pixelate" && effect.amount > 1)) || this.timeline.transitions?.some(transition => requiresRasterTransition(transition.kind) && [transition.fromClipId, transition.toClipId].includes(raw.id));
      if (raw.motion?.htmlPackageId && !raster) {
        layer.content = document.createElement("div"); wrapper.append(layer.content);
        layer.motion = createHtmlMotion(layer.content, raw, this.timeline, this.resources); await layer.motion.prepare();
        layer.overlay = document.createElement("canvas"); Object.assign(layer.overlay.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" }); layer.content.append(layer.overlay);
      } else { layer.canvas = document.createElement("canvas"); layer.canvas.width = this.width; layer.canvas.height = this.height; wrapper.append(layer.canvas); }
    }
    Object.assign(layer.wrapper.style, { opacity: "1", filter: "none", transform: "none", clipPath: "none" });
    if (layer.canvas) {
      layer.canvas.getContext("2d")!.clearRect(0, 0, this.width, this.height);
      await drawClipFrame(layer.canvas, raw, this.timeline, time, this.resources);
    } else {
      const local = Math.max(0, time - raw.start), clip = clipAtTime(raw, local), w = clip.width * this.width, h = clip.height * this.height;
      Object.assign(layer.content!.style, { position: "absolute", left: `${clip.x * this.width}px`, top: `${clip.y * this.height}px`, width: `${w}px`, height: `${h}px`, opacity: String(clip.opacity * clipGain(clip, local)), transform: `rotate(${clip.rotation}deg) scale(${clip.scale})`, transformOrigin: "center center", clipPath: clipMaskCss(clip.mask, w, h) });
      const filterNames: Record<string, string> = { brightness: "brightness", contrast: "contrast", saturation: "saturate", grayscale: "grayscale", sepia: "sepia", hue: "hue-rotate", blur: "blur" };
      layer.content!.style.filter = (clip.effects || []).filter(effect => effect.enabled && filterNames[effect.id]).map(effect => `${filterNames[effect.id]}(${effect.amount}${effect.id === "hue" ? "deg" : effect.id === "blur" ? "px" : ""})`).join(" ") || "none";
      await layer.motion!.renderAt(local, w, h);
      const overlay = layer.overlay!; if (overlay.width !== Math.round(w) || overlay.height !== Math.round(h)) { overlay.width = Math.max(1, Math.round(w)); overlay.height = Math.max(1, Math.round(h)); }
      const c = overlay.getContext("2d")!; c.clearRect(0, 0, overlay.width, overlay.height);
      for (const effect of (clip.effects || []).filter(effect => effect.enabled)) {
        if (effect.id === "vignette") {
          const gradient = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .2, w / 2, h / 2, Math.max(w, h) * .7); gradient.addColorStop(0, "transparent"); gradient.addColorStop(1, `rgba(0,0,0,${effect.amount})`); c.fillStyle = gradient; c.fillRect(0, 0, w, h);
        } else if (effect.id === "grain" && effect.amount) {
          c.save(); c.globalAlpha = effect.amount * .3; c.fillStyle = "#ffffff";
          const seed = (clip.motion?.seed || 1) + Math.floor(time * this.timeline.fps);
          for (let i = 0; i < 500; i++) c.fillRect(seededRandom(seed, i * 2) * w, seededRandom(seed, i * 2 + 1) * h, 1, 1); c.restore();
        }
      }
    }
    return layer;
  }
  private transition(group: HTMLElement, from: Layer, to: Layer, transition: EditorTransition, value: number) {
    const p = Math.max(0, Math.min(1, ease(value, transition.easing))), kind = transition.kind, w = this.width, h = this.height;
    if (from.canvas && to.canvas) { const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h; compositeTransition(canvas.getContext("2d")!, from.canvas, to.canvas, transition, value); group.append(canvas); return; }
    group.append(from.wrapper, to.wrapper);
    if (kind === "dissolve") { to.wrapper.style.opacity = String(p); return; }
    if (kind === "dip-black" || kind === "dip-white") { group.style.background = kind === "dip-black" ? "#000" : "#fff"; from.wrapper.style.opacity = String(p < .5 ? 1 - 2 * p : 0); to.wrapper.style.opacity = String(p < .5 ? 0 : 2 * p - 1); return; }
    if (kind === "whip-left" || kind === "whip-right") { const direction = kind === "whip-left" ? -1 : 1; group.style.filter = `blur(${Math.sin(p * Math.PI) * w * .025}px)`; from.wrapper.style.transform = `translateX(${direction * p * w}px)`; to.wrapper.style.transform = `translateX(${-direction * (1 - p) * w}px)`; return; }
    if (kind === "zoom-through") { from.wrapper.style.transform = `scale(${1 + p * 3})`; from.wrapper.style.opacity = String(1 - p); to.wrapper.style.transform = `scale(${.5 + p * .5})`; to.wrapper.style.opacity = String(p); return; }
    if (kind.startsWith("slide-")) { const horizontal = kind.endsWith("left") || kind.endsWith("right"), sign = kind.endsWith("left") || kind.endsWith("up") ? -1 : 1; from.wrapper.style.transform = `translate(${horizontal ? sign * p * w : 0}px,${horizontal ? 0 : sign * p * h}px)`; to.wrapper.style.transform = `translate(${horizontal ? -sign * (1 - p) * w : 0}px,${horizontal ? 0 : -sign * (1 - p) * h}px)`; return; }
    if (kind === "zoom-in" || kind === "zoom-out") { to.wrapper.style.opacity = String(p); to.wrapper.style.transform = `scale(${kind === "zoom-in" ? 1.4 - .4 * p : .6 + .4 * p})`; return; }
    if (kind === "blur") { from.wrapper.style.opacity = p < .5 ? "1" : "0"; to.wrapper.style.opacity = p < .5 ? "0" : "1"; group.style.filter = `blur(${Math.sin(p * Math.PI) * 20}px)`; return; }
    let clip = "none", target = to.wrapper;
    if (kind === "wipe-left") clip = `inset(0 0 0 ${(1 - p) * 100}%)`;
    else if (kind === "wipe-right") clip = `inset(0 ${(1 - p) * 100}% 0 0)`;
    else if (kind === "wipe-up") clip = `inset(${(1 - p) * 100}% 0 0 0)`;
    else if (kind === "wipe-down") clip = `inset(0 0 ${(1 - p) * 100}% 0)`;
    else if (kind === "split") clip = `inset(0 ${(1 - p) * 50}%)`;
    else if (kind === "iris-open" || kind === "iris-close") { if (kind === "iris-close") { group.append(from.wrapper); target = from.wrapper; } clip = `circle(${Math.hypot(w, h) / 2 * (kind === "iris-close" ? 1 - p : p)}px at 50% 50%)`; }
    else if (kind === "diagonal") clip = `polygon(${-h}px 0,${(w + h) * p}px 0,${(w + h) * p - h}px ${h}px,${-h}px ${h}px)`;
    else if (kind === "clock") { const points = [`${w / 2}px ${h / 2}px`], radius = Math.hypot(w, h), steps = Math.max(1, Math.ceil(180 * p)); for (let i = 0; i <= steps; i++) { const angle = -Math.PI / 2 + p * Math.PI * 2 * i / steps; points.push(`${w / 2 + Math.cos(angle) * radius}px ${h / 2 + Math.sin(angle) * radius}px`); } clip = `polygon(${points.join(",")})`; }
    else throw new Error(`HTML transition ${kind} requires a raster proxy.`);
    target.style.clipPath = clip;
  }
  async renderAt(time: number) {
    if (this.disposed) throw new Error("Composition host was disposed.");
    const used = new Set<string>(), frame = document.createDocumentFragment();
    for (const track of this.timeline.tracks) {
      if (track.hidden || track.kind === "audio") continue;
      const clips = this.timeline.clips.filter(clip => clip.trackId === track.id), transitions = (this.timeline.transitions || []).filter(transition => { const next = clips.find(clip => clip.id === transition.toClipId); return next && time >= next.start - transition.duration / 2 && time < next.start + transition.duration / 2; });
      const participating = new Set(transitions.flatMap(transition => [transition.fromClipId, transition.toClipId]));
      for (const clip of clips) if (!participating.has(clip.id) && time >= clip.start && time < clip.start + clip.duration) { const layer = await this.layer(clip, time); used.add(clip.id); frame.append(layer.wrapper); }
      for (const transition of transitions) {
        const from = clips.find(clip => clip.id === transition.fromClipId)!, to = clips.find(clip => clip.id === transition.toClipId)!;
        const heldTime = (clip: EditorClip) => Math.min(clip.start + clip.duration - 1 / this.timeline.fps, Math.max(clip.start, time));
        const a = await this.layer(from, heldTime(from)), b = await this.layer(to, heldTime(to)); used.add(from.id); used.add(to.id);
        const group = document.createElement("div"); position(group, this.width, this.height); this.transition(group, a, b, transition, (time - to.start + transition.duration / 2) / transition.duration); frame.append(group);
      }
    }
    if (this.disposed) return;
    this.content.replaceChildren(frame);
    for (const [id, layer] of this.layers) if (!used.has(id)) { layer.motion?.dispose(); this.layers.delete(id); }
  }
  /** Exact DOM + canvas-bitmap key after renderAt, used only by the fixed-size export host. */
  async frameSignature() {
    const state = [this.content.outerHTML, ...[...this.content.querySelectorAll("canvas")].map(canvas => canvas.toDataURL("image/png"))].join("\n");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
    return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  }
  dispose() { this.disposed = true; this.observer.disconnect(); for (const layer of this.layers.values()) layer.motion?.dispose(); this.layers.clear(); this.surface.remove(); }
}
