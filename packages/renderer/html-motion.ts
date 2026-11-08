import { editorFontCss, loadEditorFont } from "../core/fonts.js";
import { loadBrandFont } from "../core/brand-font.js";
import { creativeStyle } from "../core/library.js";
import { resolveSceneLayout } from "../core/scene-layout.js";
import { clipAtTime, ease, seededRandom } from "../core/animation.js";
import { htmlMotionPackage } from "../core/html-motion.js";
import { isHyperframesPackage } from "../core/hyperframes.js";
import { createHyperframesMotion } from "./hyperframes-motion.js";
import type { EditorClip, Timeline } from "../core/schema.js";
import type { EditorResources } from "./render.js";

export type HtmlMotionInstance = { prepare: () => Promise<void>; renderAt: (time: number, width: number, height: number) => Promise<void>; dispose: () => void };
const element = (tag: "div" | "span", parent: HTMLElement, text = "", style: Partial<CSSStyleDeclaration> = {}) => {
  const node = document.createElement(tag); node.textContent = text; Object.assign(node.style, { boxSizing: "border-box", margin: "0", padding: "0", ...style }); parent.append(node); return node;
};

/** Original reviewed DOM compositions. All content is textContent; no clocks, eval, remote code or automatic CSS animation. */
export function createHtmlMotion(mount: HTMLElement, clip: EditorClip, timeline: Timeline, resources: Pick<EditorResources, "get"> & Partial<Pick<EditorResources, "videoFrame">>, options: { textLayoutOnly?: boolean } = {}): HtmlMotionInstance {
  const motion = clip.motion!, pack = htmlMotionPackage(motion.htmlPackageId || "");
  if (!pack || pack.blockId !== motion.blockId) throw new Error("HTML motion package is unavailable or incompatible with the block.");
  if (isHyperframesPackage(pack.id)) return createHyperframesMotion(mount, clip, timeline, resources, Boolean(options.textLayoutOnly));
  const style = creativeStyle(motion.styleId || timeline.style?.id || "signal-type", timeline.styleProfiles), brand = { ...timeline.brand, ...timeline.style?.overrides, ...motion.styleOverrides };
  const background = brand.background || style.tokens.background, foreground = brand.foreground || style.tokens.foreground, accent = brand.accent || style.tokens.accent, font = brand.font || style.tokens.font;
  const profile = timeline.styleProfiles?.find(item => item.id === style.id), intensity = profile ? style.tokens.intensity : 1;
  const progressAt = (time: number, duration: number) => profile && (intensity === 0 || style.tokens.motion === "cut") ? 1 : ease(time / (profile ? duration * (1.3 - intensity) : duration), profile && style.tokens.motion === "spring" ? "back-out" : "ease-out");
  const text = (key: string) => typeof motion.props[key] === "string" ? motion.props[key] as string : "";
  const items = Array.isArray(motion.props.items) ? motion.props.items.slice(0, 6).map(String) : [];
  const content = element("div", mount, "", { position: "absolute", inset: "0", overflow: "hidden", color: foreground, background: pack.id === "feature-columns" ? "transparent" : background });
  const frame = motion.layout ? element("div", content, "", { position: "absolute", overflow: "hidden" }) : content;
  const label = element("div", frame, text("label"), { position: "absolute", textTransform: "uppercase", letterSpacing: ".15em", color: accent });
  const heading = element("div", frame, text("title"), { position: "absolute", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: "1.05", letterSpacing: "-.035em", fontWeight: "700" });
  const subtitle = element("div", frame, text("subtitle"), { position: "absolute", lineHeight: "1.4", whiteSpace: "pre-wrap", overflowWrap: "anywhere" });
  const line = element("div", frame, "", { position: "absolute", background: accent, transformOrigin: "left center" });
  const cards = items.map((item, index) => {
    const card = element("div", frame, "", { position: "absolute", background, border: `1px solid ${accent}`, overflow: "hidden" });
    const number = element("div", card, String(index + 1).padStart(2, "0"), { color: accent, opacity: ".8" });
    const copy = element("div", card, item, { whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: "1.22" });
    return { card, number, copy };
  });
  const browser = pack.id === "browser-stage" ? element("div", frame, "", { position: "absolute", background, border: `1px solid ${foreground}40`, overflow: "hidden", boxShadow: `0 14px 40px ${foreground}20` }) : undefined;
  const address = browser ? element("div", browser, text("url") || "Product screen", { position: "absolute", left: "0", right: "0", top: "0", color: foreground, background: `${foreground}10`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }) : undefined;
  const mediaCanvas = browser ? document.createElement("canvas") : undefined;
  if (mediaCanvas && browser) { Object.assign(mediaCanvas.style, { position: "absolute", display: "block" }); browser.append(mediaCanvas); }
  let disposed = false, minimum = 0;
  const fitted = new Map<HTMLElement, { key: string; size: number }>();
  const fit = (node: HTMLElement, size: number, maxHeight: number) => {
    if (motion.layout) { node.style.maxHeight = `${maxHeight}px`; node.style.height = `${maxHeight}px`; node.style.lineHeight = "normal"; node.style.overflow = "hidden"; }
    size = Math.max(size, minimum);
    // Content and font are immutable for this instance. Avoid fitting the same long
    // paragraph on every sampled frame, while retaining fractional-width changes.
    const css = getComputedStyle(node), key = JSON.stringify([css.width, css.paddingLeft, css.paddingRight, css.fontFamily, css.fontWeight, node.style.lineHeight, size, maxHeight, minimum]);
    const cached = fitted.get(node);
    if (cached?.key === key) { node.style.fontSize = `${cached.size}px`; return; }
    node.style.fontSize = `${size}px`;
    for (let i = 0; i < 24 && (node.scrollHeight > maxHeight + 1 || node.scrollWidth > node.clientWidth + 1) && (!minimum || size > minimum); i++) { size = minimum ? Math.max(minimum, size * .92) : size * .92; node.style.fontSize = `${size}px`; }
    fitted.set(node, { key, size });
  };
  return {
    async prepare() { await (brand.customFont ? loadBrandFont(brand.customFont) : loadEditorFont(font)); if (disposed) return; content.style.font = editorFontCss(font, 400, 24, brand.customFont); },
    async renderAt(time, w, h) {
      if (disposed) throw new Error("HTML motion instance was disposed.");
      const layout = resolveSceneLayout(clipAtTime(clip, Math.max(0, time)), timeline, w, h); minimum = layout.minFontSize;
      if (motion.layout) Object.assign(frame.style, { left: `${layout.left}px`, top: `${layout.top}px`, width: `${layout.width}px`, height: `${layout.height}px` });
      w = layout.width; h = layout.height;
      const u = Math.min(w, h), local = Math.max(0, time + (motion.timeOffset || 0)), enter = progressAt(local, .65);
      Object.assign(label.style, { left: `${w * .075}px`, top: `${h * .08}px`, fontSize: `${Math.max(minimum, u * .025)}px`, opacity: String(enter) });
      const titleHeight = h * (pack.id === "type-poster" ? .56 : .16);
      Object.assign(heading.style, { left: `${w * .075}px`, top: `${h * .16}px`, width: `${w * .85}px`, opacity: String(enter), transform: `translateY(${(1 - enter) * u * .1 * intensity}px)` });
      if (pack.id === "feature-columns") Object.assign(heading.style, { background, padding: `${u * .012}px ${u * .025}px`, borderRadius: `${u * .012}px` });
      fit(heading, u * (pack.id === "type-poster" ? .125 : .072), titleHeight);
      Object.assign(subtitle.style, { left: `${w * .08}px`, top: `${h * (pack.id === "type-poster" ? .79 : .34)}px`, width: `${w * .78}px`, opacity: String(progressAt(local - .2, .65)) }); fit(subtitle, u * .033, h * (pack.id === "type-poster" ? .16 : .07));
      Object.assign(line.style, { left: `${w * .075}px`, top: `${h * .73}px`, width: `${w * .2}px`, height: `${Math.max(2, u * .009)}px`, transform: `scaleX(${enter})`, display: pack.id === "type-poster" ? "block" : "none" });
      const columns = w / h > 1.2 ? Math.min(3, cards.length || 1) : Math.min(2, cards.length || 1), rows = Math.ceil(cards.length / columns);
      cards.forEach(({ card, number, copy }, index) => {
        const cw = w * .85 / columns - u * .015, ch = h * .49 / Math.max(1, rows) - u * .015, progress = progressAt(local - index * .13, .6);
        Object.assign(card.style, { left: `${w * .075 + index % columns * w * .85 / columns}px`, top: `${h * .43 + Math.floor(index / columns) * h * .49 / rows}px`, width: `${cw}px`, height: `${ch}px`, padding: `${u * .025}px`, borderRadius: `${u * .016}px`, opacity: String(progress), transform: `translateY(${(1 - progress) * u * .08 * intensity}px) rotate(${(1 - progress) * (seededRandom(motion.seed, index) - .5) * 6 * intensity}deg)`, display: pack.id === "feature-columns" ? "block" : "none" });
        number.style.fontSize = `${Math.max(minimum, u * .024)}px`; number.style.marginBottom = `${u * .02}px`; fit(copy, u * .042, motion.layout ? Math.max(1, ch - u * .05 - 2 - number.offsetHeight - u * .02) : ch - u * .1);
      });
      if (browser && address && mediaCanvas) {
        const bw = w * .85, bh = h * .49, bar = Math.max(u * .055, minimum * 2.6);
        Object.assign(browser.style, { left: `${w * .075}px`, top: `${h * .43}px`, width: `${bw}px`, height: `${bh}px`, borderRadius: `${u * .018}px`, opacity: String(enter), transform: `translateY(${(1 - enter) * u * .08 * intensity}px)` });
        Object.assign(address.style, { height: `${bar}px`, padding: `${bar * .2}px ${u * .025}px`, fontSize: `${Math.max(minimum, u * .024)}px` });
        // Text inspection needs identical DOM layout, without decoding or allocating media frames.
        if (options.textLayoutOnly) return;
        const mw = Math.max(1, Math.round(bw)), mh = Math.max(1, Math.round(bh - bar));
        if (mediaCanvas.width !== mw || mediaCanvas.height !== mh) { mediaCanvas.width = mw; mediaCanvas.height = mh; }
        Object.assign(mediaCanvas.style, { top: `${bar}px`, width: `${bw}px`, height: `${bh - bar}px` });
        const c = mediaCanvas.getContext("2d")!; c.clearRect(0, 0, mw, mh);
        if (motion.mediaAssetId) {
          const media = await resources.get(motion.mediaAssetId), source = resources.videoFrame
            ? await resources.videoFrame(motion.mediaAssetId, clip.trimStart + time * clip.speed, `html:${clip.id}`)
            : media.image || (await media.sink?.getCanvas(Math.min(Math.max(0, clip.trimStart + time * clip.speed), media.duration - .001)))?.canvas;
          if (!source) throw new Error("HTML browser source could not be decoded.");
          const scale = Math.min(mw / source.width, mh / source.height); c.drawImage(source, (mw - source.width * scale) / 2, (mh - source.height * scale) / 2, source.width * scale, source.height * scale);
        } else { c.fillStyle = foreground; c.font = editorFontCss(font, 400, Math.max(minimum, u * .025), brand.customFont); c.textAlign = "center"; c.fillText("Add your product screen", mw / 2, mh / 2); }
      }
    },
    dispose() { disposed = true; content.remove(); },
  };
}
