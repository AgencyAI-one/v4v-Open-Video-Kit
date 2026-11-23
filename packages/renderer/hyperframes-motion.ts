import { hyperframesDocument } from "../core/hyperframes-document.js";
import { colorCardSurface, productStyleTreatment, resolveMotionStyle } from "../core/product-style.js";
import { loadEditorFont, TEXT_FONTS } from "../core/fonts.js";
import { customFontFamily } from "../core/brand-font.js";
import { resolveSceneLayout } from "../core/scene-layout.js";
import { clipAtTime } from "../core/animation.js";
import type { EditorClip, Timeline } from "../core/schema.js";
import type { EditorResources } from "./render.js";
import type { HtmlMotionInstance } from "./html-motion.js";
import { inlineFont } from "./font-inline.js";
import { HF_BRIDGE, type FrameState, type SceneConfig } from "./hyperframes-protocol.js";

/** The sandbox owns animation time; a mirror preserves native layer composition and browser raster export. */
export function createHyperframesMotion(mount: HTMLElement, clip: EditorClip, timeline: Timeline, resources: Pick<EditorResources, "get">, textOnly = false): HtmlMotionInstance {
  const motion = clip.motion!, { style: design, brand, colors } = resolveMotionStyle(motion, timeline);
  const { tokens } = design, font = brand.font || tokens.font;
  const background = brand.background || tokens.background, foreground = brand.foreground || tokens.foreground, accent = brand.accent || tokens.accent;
  const treatment = colors ? productStyleTreatment(tokens) : undefined;
  // Text insets must not turn a full-frame colour statement into an inset card.
  const backdrop = motion.htmlPackageId === "hf-color-card" ? document.createElement("div") : undefined;
  if (backdrop) { Object.assign(backdrop.style, { position: "absolute", inset: "0", background: colorCardSurface(motion.props.surface, accent, background, foreground, Boolean(treatment)) }); mount.append(backdrop); }
  const mirror = document.createElement("div"); Object.assign(mirror.style, { position: "absolute", inset: "0", overflow: "hidden" }); mount.append(mirror);
  const iframe = document.createElement("iframe"); iframe.setAttribute("sandbox", "allow-scripts"); iframe.setAttribute("aria-hidden", "true"); iframe.title = "HyperFrames composition runtime";
  Object.assign(iframe.style, { position: "fixed", left: "-100000px", top: "0", width: "1080px", height: "1920px", border: "0", pointerEvents: "none" });
  let disposed = false, sequence = 0, root: HTMLElement, prepared: Promise<void> | undefined;
  const calls = new Map<number, { resolve: (data: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let helloResolve: () => void;
  const hello = new Promise<void>(resolve => { helloResolve = resolve; });
  const receive = (event: MessageEvent) => {
    if (disposed || event.source !== iframe.contentWindow || event.origin !== "null" || event.data?.channel !== HF_BRIDGE) return;
    if (event.data.hello) { helloResolve(); return; }
    const call = calls.get(event.data.id); if (!call) return;
    clearTimeout(call.timer); calls.delete(event.data.id);
    if (event.data.error) call.reject(new Error(`HyperFrames: ${event.data.error}`)); else call.resolve(event.data.data);
  };
  window.addEventListener("message", receive);
  function call(action: string, data: unknown) {
    if (disposed) return Promise.reject(new Error("HyperFrames scene was disposed."));
    return new Promise<unknown>((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => { calls.delete(id); reject(new Error(`HyperFrames ${action} timed out.`)); }, 20000);
      calls.set(id, { resolve, reject, timer }); iframe.contentWindow!.postMessage({ channel: HF_BRIDGE, id, action, data }, "*");
    });
  }
  async function prepare() {
    if (disposed) throw new Error("HyperFrames scene was disposed.");
    const [html, fontCss] = await Promise.all([hyperframesDocument(motion.htmlPackageId!, motion.props, motion.sourceDuration || clip.duration + (motion.timeOffset || 0)), inlineFont(font, brand.customFont), brand.customFont ? undefined : loadEditorFont(font)]);
    if (disposed) throw new Error("HyperFrames scene was disposed.");
    const parsed = new DOMParser().parseFromString(html, "text/html"); root = document.importNode(parsed.body.firstElementChild!, true) as HTMLElement; mirror.append(root);
    iframe.src = "/hyperframes/runner.html"; document.body.append(iframe);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([hello, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("HyperFrames preview did not start. The browser may be blocking the embedded preview, or its runtime files may have failed to load. Check the browser console for details.")), 15000); })]); }
    finally { clearTimeout(timer); }
    const config: SceneConfig = { html, packageId: motion.htmlPackageId!, props: motion.props, fontCss, font: brand.customFont ? `"${customFontFamily(brand.customFont)}"` : TEXT_FONTS[font], background, foreground, accent, treatment, language: timeline.language, duration: motion.sourceDuration || clip.duration + (motion.timeOffset || 0), fps: timeline.fps, textOnly, intensity: design.tokens.motion === "cut" ? 0 : design.tokens.intensity };
    await call("init", config);
  }
  return {
    prepare() { return prepared ||= prepare(); },
    async renderAt(time, width, height) {
      await (prepared ||= prepare());
      const currentClip = clipAtTime(clip, Math.max(0, time)), layout = resolveSceneLayout(currentClip, timeline, width, height);
      // Minimums use the full canvas short edge, independently of content insets.
      const minFontSize = layout.minFontSize || 28 * Math.min(timeline.width, timeline.height) / 1080 / currentClip.scale;
      if (motion.layout) Object.assign(mirror.style, { left: `${layout.left}px`, top: `${layout.top}px`, width: `${layout.width}px`, height: `${layout.height}px` });
      const w = layout.width, h = layout.height; iframe.style.width = `${Math.max(1, w)}px`; iframe.style.height = `${Math.max(1, h)}px`;
      let media: string | undefined;
      const mediaAssetId = motion.mediaAssetId || (motion.htmlPackageId === "hf-brand-outro" ? brand.logoAssetId : undefined);
      if (mediaAssetId && !textOnly) {
        const asset = await resources.get(mediaAssetId), source = asset.image || (await asset.sink?.getCanvas(Math.min(Math.max(0, clip.trimStart + time * clip.speed), asset.duration - .001)))?.canvas;
        if (!source) throw new Error("HyperFrames media could not be decoded.");
        const scale = Math.min(1, 2048 / Math.max(source.width, source.height)), canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(source.width * scale)); canvas.height = Math.max(1, Math.round(source.height * scale));
        canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height); media = canvas.toDataURL("image/png");
        (root.querySelector("#hf-media") as HTMLImageElement).src = media;
      }
      const states = await call("frame", { time: Math.max(0, time + (motion.timeOffset || 0)), width: w, height: h, minFontSize, media }) as FrameState[];
      if (disposed) throw new Error("HyperFrames scene was disposed.");
      for (const state of states) {
        const el = state.id === root.id ? root : root.querySelector<HTMLElement>(`#${CSS.escape(state.id)}`); if (!el) continue;
        el.style.cssText = state.style; if (state.text !== undefined) el.textContent = state.text;
        if (state.bitmap && el instanceof HTMLCanvasElement) {
          const image = new Image(); image.src = state.bitmap; await image.decode(); el.width = state.width!; el.height = state.height!; el.getContext("2d")!.drawImage(image, 0, 0);
        }
      }
      const image = root.querySelector<HTMLImageElement>("#hf-media"); if (media && image) await image.decode();
    },
    dispose() {
      disposed = true; window.removeEventListener("message", receive); iframe.remove(); mirror.remove(); backdrop?.remove(); helloResolve!();
      for (const call of calls.values()) { clearTimeout(call.timer); call.reject(new Error("HyperFrames scene was disposed.")); } calls.clear();
    },
  };
}
