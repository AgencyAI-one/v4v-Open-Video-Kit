"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { CLIP_MASK_SHAPES, type ClipMask } from "../core/clip-mask.js";
import type { EditorClip } from "../core/schema.js";
import s from "./editor.module.css";

export function ClipMaskControls({ clip, apply }: { clip: EditorClip; apply: (operations: unknown) => void }) {
  const uiT = useEditorTranslator();

  const mask = clip.mask;
  const set = (value: unknown) => apply([{ type: "set_mask", clipId: clip.id, mask: value }]);
  const labels = { circle: "Circle", ellipse: "Ellipse", "rounded-rect": "Rounded rectangle" };
  return <section aria-label={uiT("Clip mask")}>
    <label className={s.field}><span><EditorMessage text={"Mask shape"} /></span><select aria-label={uiT("Mask shape")} value={mask?.shape || "none"} onChange={event => {
      const shape = event.target.value;
      if (shape === "none") { set(null); return; }
      const bounds = mask ? { x: mask.x, y: mask.y, width: mask.width, height: mask.height } : {};
      set({ ...bounds, shape, ...(shape === "rounded-rect" ? { radius: mask?.shape === "rounded-rect" ? mask.radius : .15 } : {}) });
    }}><option value="none">{uiT("None")}</option>{CLIP_MASK_SHAPES.map(shape => <option key={shape} value={shape}>{labels[shape]}</option>)}</select></label>
    {mask ? <>
      <p className={s.mutedHint}><EditorMessage text={"Bounds are percentages of this clip. The mask follows its motion and rotation. Check that your text remains visible."} /></p>
      {(["x", "y", "width", "height"] as const).map(key => <label key={key} className={s.field}><span><EditorMessage text={"Mask"} />{" "}{key}, %</span><input key={`${clip.id}-${mask[key]}`} type="number" min={key === "width" || key === "height" ? 1 : 0} max={key === "x" || key === "y" ? 99 : 100} step={1} defaultValue={Number((mask[key] * 100).toFixed(4))} onBlur={event => { const value = Number(event.target.value) / 100; if (Number.isFinite(value) && value !== mask[key]) set({ ...mask, [key]: value }); }} /></label>)}
      {mask.shape === "rounded-rect" ? <label className={s.field}><span><EditorMessage text={"Mask corner radius, %"} /></span><input key={`${clip.id}-${mask.radius}`} type="number" min={0} max={50} step={1} defaultValue={Number((mask.radius * 100).toFixed(4))} onBlur={event => { const radius = Number(event.target.value) / 100; if (Number.isFinite(radius) && radius !== mask.radius) set({ ...mask, radius } satisfies ClipMask); }} /></label> : null}
      <button className={s.secondaryButton} onClick={() => set(null)}><EditorMessage text={"Clear mask"} /></button>
    </> : null}
  </section>;
}
