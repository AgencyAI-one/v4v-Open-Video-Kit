import { loadEditorFonts } from "../core/fonts.js";
import { loadTimelineBrandFonts } from "./brand-fonts.js";
import { clipAtTime, ease, seededRandom } from "../core/animation.js";
import { motionFont } from "../core/product-style.js";
import { clipGain, type EditorClip, type Timeline } from "../core/schema.js";
import { audioEnvelopeGain } from "../core/audio-envelope.js";
import type { EditorTransition } from "../core/creative-schema.js";
import { audioEnvelopeLevel, drawEditorText } from "./text-render.js";
import { applyClipMask } from "./clip-mask.js";
import { drawMotionFrame } from "./motion-render.js";
import { libraryScenePropsSchema, librarySceneAssetIds } from "../core/library-scene-props.js";
import { libraryRecipe } from "../core/reviewed-libraries.js";
import { compositeReviewedShader, reviewedShaderTransition } from "./reviewed-transitions.js";
import { applyReviewedEffects } from "./reviewed-effects.js";
import type { EditorResources } from "./render.js";

const surface = (width: number, height: number) => {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  return canvas;
};
async function audioLevel(timeline: Timeline, time: number, resources: EditorResources, sourceClipId?: string) {
  let energy = 0;
  for (const source of timeline.clips) {
    const track = timeline.tracks.find(t => t.id === source.trackId);
    const assetId = source.assetId || source.shot?.resultAssetId;
    if (!assetId || !["audio", "video", "shot"].includes(source.kind) || track?.muted || track?.hidden || source.volume === 0 || time < source.start || time >= source.start + source.duration || sourceClipId && source.id !== sourceClipId) continue;
    const sourceTime = source.trimStart + (time - source.start) * source.speed;
    const { buffer, start } = await resources.audioWindow(assetId, sourceTime);
    if (buffer) energy += (audioEnvelopeLevel(buffer, sourceTime - start) * source.volume * clipGain(source, time - source.start) * audioEnvelopeGain(source.audioEnvelope, time - source.start)) ** 2;
  }
  return Math.min(1, Math.sqrt(energy) * 3.5);
}
async function mediaFrame(resources: EditorResources, id: string, time: number, streamId = id) {
  return resources.videoFrame(id, time, streamId);
}
export async function drawClipFrame(canvas: HTMLCanvasElement, raw: EditorClip, timeline: Timeline, time: number, resources: EditorResources) {
  const names: Record<string, string> = { brightness: "brightness", contrast: "contrast", saturation: "saturate", grayscale: "grayscale", sepia: "sepia", hue: "hue-rotate", blur: "blur" };
  const filter = (raw.effects || []).filter(e => e.enabled && names[e.id]).map(effect => `${names[effect.id]}(${effect.amount}${effect.id === "hue" ? "deg" : effect.id === "blur" ? "px" : ""})`).join(" ");
  if (!filter && !raw.mask) { await drawClipContent(canvas, raw, timeline, time, resources); return; }
  // Apply a filter once to the composited clip, not thousands of times to each text/motif primitive.
  const layer = surface(canvas.width, canvas.height); await drawClipContent(layer, raw, timeline, time, resources);
  const context = canvas.getContext("2d")!; context.save(); applyClipMask(context, clipAtTime(raw, Math.max(0, time - raw.start)), canvas.width, canvas.height); context.filter = filter || "none"; context.drawImage(layer, 0, 0); context.restore();
}
async function drawClipContent(canvas: HTMLCanvasElement, raw: EditorClip, timeline: Timeline, time: number, resources: EditorResources) {
  const local = Math.max(0, time - raw.start), clip = clipAtTime(raw, local);
  const c = canvas.getContext("2d")!;
  const x = clip.x * canvas.width, y = clip.y * canvas.height, w = clip.width * canvas.width, h = clip.height * canvas.height;
  const effects = (clip.effects || []).filter(e => e.enabled);
  c.save(); c.globalAlpha = clip.opacity * clipGain(clip, local);
  c.translate(x + w / 2, y + h / 2); c.rotate(clip.rotation * Math.PI / 180); c.scale(clip.scale, clip.scale);
  if (clip.kind === "text") {
    drawEditorText(c, clip.useBrandFont ? { ...clip, customFont: timeline.brand?.customFont } : clip, local, w, canvas.width / timeline.width, clip.audioReactive ? await audioLevel(timeline, time, resources, clip.audioSourceClipId) : 0);
  } else if (clip.kind === "motion") {
    if (clip.motion?.htmlPackageId) c.drawImage(await resources.htmlFrame(raw, timeline, local, w, h), -w / 2, -h / 2, w, h);
    else {
      const media = clip.motion?.mediaAssetId ? await mediaFrame(resources, clip.motion.mediaAssetId, clip.trimStart + local * clip.speed) : undefined;
      if (clip.motion?.blockId === "library") {
        const props = libraryScenePropsSchema.parse(clip.motion.props), recipe = libraryRecipe(props.recipeId)!;
        const primaryIds = props.assetIds.length ? props.assetIds : clip.motion.mediaAssetId ? [clip.motion.mediaAssetId] : [];
        if (primaryIds.length < recipe.minMedia) throw new Error(`${recipe.name} requires ${recipe.minMedia} owned media files.`);
        const ids = [...new Set([...primaryIds, ...librarySceneAssetIds(props)])];
        const frames = await Promise.all(ids.map(async id => {
          const resource = await resources.get(id);
          if (resource.duration && clip.trimStart + clip.duration * clip.speed > resource.duration + .06) throw new Error("Creative scene exceeds a source video's actual duration.");
          const frame = await mediaFrame(resources,id,clip.trimStart+local*clip.speed);
          if (!frame) throw new Error("Could not decode the creative scene's owned media.");
          return frame;
        }));
        drawMotionFrame(c, clip, timeline, local, w, h, media || undefined, undefined, { ids, frames });
      } else drawMotionFrame(c, clip, timeline, local, w, h, media || undefined);
    }
  } else if (clip.kind === "shot" && !(clip.assetId || clip.shot?.resultAssetId)) {
    c.fillStyle = "#1e293b"; c.fillRect(-w / 2, -h / 2, w, h);
    const placeholder = { ...clip, kind: "text" as const, text: `AI SHOT · PLACEHOLDER\n${clip.shot?.prompt || "Add a prompt"}`, fontFamily: "inter" as const, fontSize: Math.min(timeline.width, timeline.height) * 0.04, textBackground: false, color: "#e2e8f0", textShadow: false };
    drawEditorText(c, placeholder, local, w * 0.85, canvas.width / timeline.width, 0);
  } else {
    const id = clip.assetId || clip.shot?.resultAssetId;
    if (id) {
      const resource = await resources.get(id);
      if (resource.duration && clip.trimStart + clip.duration * clip.speed > resource.duration + 0.06) throw new Error(`${clip.name} extends beyond its source. Shorten the clip.`);
      const image = await mediaFrame(resources, id, clip.trimStart + local * clip.speed, clip.id);
      if (!image) throw new Error(`Cannot decode ${clip.name}. Use a supported image, MP4 or WebM.`);
      const cover = Math.max(w / image.width, h / image.height);
      const contain = Math.min(w / image.width, h / image.height);
      const scale = clip.fit === "cover" ? cover : contain;
      c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.clip();
      if (clip.fit === "contain-blur" && cover / contain > 1.001) {
        const blur = Math.min(w, h) * .025;
        const backdrop = Math.max((w + 6 * blur) / image.width, (h + 6 * blur) / image.height);
        c.save();
        c.filter = `blur(${blur}px)`;
        c.drawImage(image, -image.width * backdrop / 2, -image.height * backdrop / 2, image.width * backdrop, image.height * backdrop);
        c.restore();
      }
      c.drawImage(image, -image.width * scale / 2, -image.height * scale / 2, image.width * scale, image.height * scale);
    }
  }
  c.filter = "none";
  for (const effect of effects) {
    if (effect.id === "vignette") {
      const gradient = c.createRadialGradient(0, 0, Math.min(w, h) * 0.2, 0, 0, Math.max(w, h) * 0.7);
      gradient.addColorStop(0, "transparent"); gradient.addColorStop(1, `rgba(0,0,0,${effect.amount})`);
      c.fillStyle = gradient; c.fillRect(-w / 2, -h / 2, w, h);
    } else if (effect.id === "grain" && effect.amount) {
      c.save(); c.globalAlpha *= effect.amount * 0.3; c.fillStyle = "#ffffff";
      const frame = Math.floor(time * timeline.fps), seed = clip.motion?.seed || 1;
      for (let i = 0; i < 500; i++) c.fillRect((seededRandom(seed + frame, i * 2) - 0.5) * w, (seededRandom(seed + frame, i * 2 + 1) - 0.5) * h, 1, 1);
      c.restore();
    }
  }
  c.restore();
  const pixels = effects.find(e => e.id === "pixelate");
  if (pixels && pixels.amount > 1) {
    const small = surface(Math.max(1, Math.ceil(canvas.width / pixels.amount)), Math.max(1, Math.ceil(canvas.height / pixels.amount)));
    small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
    c.clearRect(0, 0, canvas.width, canvas.height); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, canvas.width, canvas.height); c.imageSmoothingEnabled = true;
  }
  applyReviewedEffects(canvas,effects,raw.motion?.seed||7);
}

export function compositeTransition(c: CanvasRenderingContext2D, a: HTMLCanvasElement, b: HTMLCanvasElement, transition: EditorTransition, progress: number) {
  const p = Math.max(0, Math.min(1, ease(progress, transition.easing))), w = a.width, h = a.height, kind = transition.kind;
  c.save();
  if (reviewedShaderTransition(kind)) {
    compositeReviewedShader(c,a,b,transition,p); c.restore(); return;
  } else if (kind === "brush-wipe" || kind === "paper-tear") {
    c.drawImage(a,0,0);c.beginPath();
    if (kind === "brush-wipe") for(let row=0;row<12;row++){const edge=w*p+Math.sin(p*Math.PI)*Math.sin(row*2.4)*w*.08;c.rect(0,row*h/12,Math.max(0,edge),h/12+1);}
    else {c.moveTo(0,0);for(let row=0;row<=32;row++)c.lineTo(w*p+Math.sin(p*Math.PI)*Math.sin(row*2.2)*w*.025,row*h/32);c.lineTo(0,h);c.closePath();}
    c.clip();c.drawImage(b,0,0);
  } else if (kind === "dip-black" || kind === "dip-white") {
    c.fillStyle = kind === "dip-black" ? "#000000" : "#ffffff"; c.fillRect(0, 0, w, h); c.globalAlpha = Math.abs(p * 2 - 1); c.drawImage(p < 0.5 ? a : b, 0, 0);
  } else if (kind === "whip-left" || kind === "whip-right") {
    const direction = kind === "whip-left" ? -1 : 1;
    c.filter = `blur(${Math.sin(p * Math.PI) * w * .025}px)`;
    c.drawImage(a, direction * p * w, 0); c.drawImage(b, -direction * (1 - p) * w, 0);
  } else if (kind === "zoom-through") {
    const scaleA = 1 + p * 3, scaleB = .5 + p * .5;
    c.translate(w / 2, h / 2); c.globalAlpha = 1 - p; c.drawImage(a, -w * scaleA / 2, -h * scaleA / 2, w * scaleA, h * scaleA);
    c.globalAlpha = p; c.drawImage(b, -w * scaleB / 2, -h * scaleB / 2, w * scaleB, h * scaleB);
  } else if (kind.startsWith("slide-")) {
    const horizontal = kind.endsWith("left") || kind.endsWith("right"), direction = kind.endsWith("left") || kind.endsWith("up") ? -1 : 1;
    c.drawImage(a, horizontal ? direction * p * w : 0, horizontal ? 0 : direction * p * h);
    c.drawImage(b, horizontal ? -direction * (1 - p) * w : 0, horizontal ? 0 : -direction * (1 - p) * h);
  } else if (kind === "zoom-in" || kind === "zoom-out") {
    c.drawImage(a, 0, 0); const scale = kind === "zoom-in" ? 1.4 - 0.4 * p : 0.6 + 0.4 * p;
    c.globalAlpha = p; c.translate(w / 2, h / 2); c.scale(scale, scale); c.drawImage(b, -w / 2, -h / 2);
  } else if (kind === "blur") {
    c.filter = `blur(${Math.sin(p * Math.PI) * 20}px)`; c.drawImage(p < 0.5 ? a : b, 0, 0);
  } else if (kind === "pixelate") {
    const source = p < 0.5 ? a : b, step = 1 + Math.sin(p * Math.PI) * 50;
    const small = surface(Math.max(1, Math.ceil(w / step)), Math.max(1, Math.ceil(h / step))); small.getContext("2d")!.drawImage(source, 0, 0, small.width, small.height);
    c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, w, h);
  } else if (kind === "dissolve") { c.drawImage(a, 0, 0); c.globalAlpha = p; c.drawImage(b, 0, 0); }
  else {
    const closing = kind === "iris-close"; c.drawImage(closing ? b : a, 0, 0); c.beginPath();
    if (kind === "wipe-left") c.rect(w * (1 - p), 0, w * p, h);
    else if (kind === "wipe-right") c.rect(0, 0, w * p, h);
    else if (kind === "wipe-up") c.rect(0, h * (1 - p), w, h * p);
    else if (kind === "wipe-down") c.rect(0, 0, w, h * p);
    else if (kind === "iris-open" || closing) c.arc(w / 2, h / 2, Math.hypot(w, h) / 2 * (closing ? 1 - p : p), 0, Math.PI * 2);
    else if (kind === "split") c.rect(w * (1 - p) / 2, 0, w * p, h);
    else if (kind === "diagonal") { c.moveTo(-h, 0); c.lineTo((w + h) * p, 0); c.lineTo((w + h) * p - h, h); c.lineTo(-h, h); c.closePath(); }
    else if (kind === "clock") { c.moveTo(w / 2, h / 2); c.arc(w / 2, h / 2, Math.hypot(w, h), -Math.PI / 2, p * Math.PI * 2 - Math.PI / 2); c.closePath(); }
    c.clip(); c.drawImage(closing ? a : b, 0, 0);
  }
  c.restore();
}

export async function drawKitFrame(canvas: HTMLCanvasElement, timeline: Timeline, time: number, resources: EditorResources) {
  const activeTransitions = (timeline.transitions || []).filter(t => { const next = timeline.clips.find(c => c.id === t.toClipId)!; return time >= next.start - t.duration / 2 && time < next.start + t.duration / 2; });
  const transitionIds = new Set(activeTransitions.flatMap(t => [t.fromClipId, t.toClipId]));
  const active = timeline.clips.filter(clip => !timeline.tracks.find(t => t.id === clip.trackId)?.hidden && (transitionIds.has(clip.id) || time >= clip.start && time < clip.start + clip.duration));
  resources.releaseVideoStreams(new Set([...active.map(clip => clip.id), ...(timeline.audioSettings?.coverAssetId ? [timeline.audioSettings.coverAssetId] : [])]));
  const fonts = active.flatMap(clip => clip.kind === "text" ? [clip.fontFamily] : clip.motion ? [motionFont(clip.motion, timeline)] : clip.kind === "shot" ? ["inter" as const] : []);
  await Promise.all([loadEditorFonts(fonts), loadTimelineBrandFonts(timeline, active)]);
  const output = surface(canvas.width, canvas.height), c = output.getContext("2d")!;
  c.fillStyle = timeline.background; c.fillRect(0, 0, output.width, output.height);
  if (timeline.mode === "audiobook" && timeline.audioSettings?.coverAssetId) {
    const image = await mediaFrame(resources, timeline.audioSettings.coverAssetId, 0);
    if (image) { const scale = Math.min(output.width / image.width, output.height / image.height); c.drawImage(image, (output.width - image.width * scale) / 2, (output.height - image.height * scale) / 2, image.width * scale, image.height * scale); }
  }
  for (const track of timeline.tracks) {
    if (track.hidden || track.kind === "audio") continue;
    const clips = timeline.clips.filter(clip => clip.trackId === track.id);
    const transitions = (timeline.transitions || []).filter(t => {
      const next = clips.find(clip => clip.id === t.toClipId);
      return next && time >= next.start - t.duration / 2 && time < next.start + t.duration / 2;
    });
    const participating = new Set(transitions.flatMap(t => [t.fromClipId, t.toClipId]));
    for (const clip of clips) {
      if (participating.has(clip.id) || time < clip.start || time >= clip.start + clip.duration) continue;
      if (clip.effects?.some(e => e.id === "pixelate" && e.enabled && e.amount > 1)) {
        const frame = surface(output.width, output.height); await drawClipFrame(frame, clip, timeline, time, resources); c.drawImage(frame, 0, 0);
      } else await drawClipFrame(output, clip, timeline, time, resources);
    }
    for (const transition of transitions) {
      const from = clips.find(clip => clip.id === transition.fromClipId)!, to = clips.find(clip => clip.id === transition.toClipId)!;
      const a = surface(output.width, output.height), b = surface(output.width, output.height);
      await drawClipFrame(a, from, timeline, Math.min(from.start + from.duration - 1 / timeline.fps, Math.max(from.start, time)), resources);
      await drawClipFrame(b, to, timeline, Math.min(to.start + to.duration - 1 / timeline.fps, Math.max(to.start, time)), resources);
      compositeTransition(c, a, b, transition, (time - to.start + transition.duration / 2) / transition.duration);
    }
  }
  const target = canvas.getContext("2d"); if (!target) throw new Error("Canvas is unavailable.");
  target.clearRect(0, 0, canvas.width, canvas.height); target.drawImage(output, 0, 0);
}
