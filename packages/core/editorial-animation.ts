import { z } from "zod";
import { applyEditorOperations, type EditorOperation } from "./operations.js";
import { newId, roundTime, type Timeline } from "./schema.js";

export const editorialAnimationSchema = z.object({
  clipIds: z.array(z.string().min(1).max(100)).min(1).max(50),
  preset: z.enum(["premium", "lesson", "app"]).default("premium"),
  holdImageIds: z.array(z.string().min(1).max(100)).max(50).default([]),
}).strict();

const lightTransitions = ["dissolve", "slide-up", "zoom-in"] as const;

export function planEditorialAnimation(timeline: Timeline, raw: z.input<typeof editorialAnimationSchema>) {
  const input = editorialAnimationSchema.parse(raw);
  const selected = new Set(input.clipIds), hold = new Set(input.holdImageIds);
  if (selected.size !== input.clipIds.length || [...hold].some(id => !selected.has(id))) throw new Error("Select each scene once and hold only selected scenes.");
  const clips = timeline.clips.filter(clip => selected.has(clip.id));
  const tracks = new Set(clips.map(clip => clip.trackId));
  const track = timeline.tracks.find(item => tracks.has(item.id));
  if (clips.length !== selected.size || tracks.size !== 1 || track?.kind !== "visual" || track.hidden || track.locked) {
    throw new Error("Choose saved scenes on one visible, unlocked visual layer.");
  }
  const layer = timeline.clips.filter(clip => clip.trackId === track.id).sort((a, b) => a.start - b.start);
  const scenes = layer.filter(clip => selected.has(clip.id));
  const operations: EditorOperation[] = [];
  for (const [index, clip] of scenes.entries()) {
    const camera = ["hf-image-camera", "hf-screen-focus"].includes(clip.motion?.htmlPackageId ?? "") || clip.motion?.props.recipeId === "editorial-photo";
    const punchIn = input.preset === "lesson" && ["motion", "image", "video", "capture"].includes(clip.kind);
    if (!camera && !hold.has(clip.id) && !clip.animations?.some(animation => animation.property === "scale") && (clip.kind === "image" || punchIn)) {
      const odd = index % 2 === 1, duration = clip.duration, midpoint = Math.min(duration / 2, odd ? .35 : .4);
      const keyframes = punchIn
        ? [{ time: 0, value: odd ? 1.14 : 1.10, easing: "linear" as const }, { time: midpoint, value: odd ? 1.06 : 1, easing: "ease-out" as const }, { time: duration, value: odd ? 1 : 1.05, easing: "ease-in-out" as const }]
        : [{ time: 0, value: 1, easing: "linear" as const }, { time: duration, value: 1.08, easing: "ease-in-out" as const }];
      operations.push({ type: "set_animations", clipId: clip.id, animations: [...(clip.animations ?? []), { property: "scale", keyframes }] });
    }
    const next = scenes[index + 1];
    if (!next || layer[layer.indexOf(clip) + 1] !== next || Math.abs(next.start - clip.start - clip.duration) > 1 / (timeline.fps * 3)) continue;
    if (timeline.transitions?.some(transition => transition.toClipId === next.id)) continue;
    const preferred = input.preset === "premium" ? [.35, .33, .37][index % 3]
      : input.preset === "app" ? .22 : Math.min(clip.duration, next.duration) >= 1.8 ? .3 : .2;
    const duration = roundTime(Math.min(preferred, clip.duration, next.duration), timeline.fps);
    if (duration < .04 || duration > Math.min(clip.duration, next.duration) + .001) continue;
    operations.push({ type: "set_transition", transition: {
      id: newId(),
      fromClipId: clip.id, toClipId: next.id, kind: input.preset === "app" ? "slide-up" : lightTransitions[index % 3],
      duration, easing: "ease-in-out", handles: "hold",
    } });
  }
  if (operations.length) applyEditorOperations(timeline, operations);
  return { operations, preset: input.preset, clipIds: scenes.map(clip => clip.id) };
}
