"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import type { EditorClip, EditorMedia } from "../core/schema.js";
import { MOTION_BLOCK_DEFINITIONS, type MotionField } from "../core/motion-blocks.js";
import { hyperframesScene } from "../core/hyperframes-scenes.js";
import { htmlMotionPackage } from "../core/html-motion.js";
import s from "./editor.module.css";

export function MotionFields({ clip, media, onChange }: { clip: EditorClip; media: EditorMedia[]; onChange: (changes: Partial<EditorClip>) => void }) {
  const uiT = useEditorTranslator();

  if (!clip.motion) return null;
  const motion = clip.motion, definition = hyperframesScene(motion.htmlPackageId) || MOTION_BLOCK_DEFINITIONS.find(b => b.id === motion.blockId)!;
  const set = (field: MotionField, raw: string) => {
    const current = motion.props[field.key];
    const displayed = Array.isArray(current) ? current.join(field.type === "values" ? ", " : "\n") : String(current ?? "");
    if (raw === displayed) return;
    if (!raw.trim() && hyperframesScene(motion.htmlPackageId)) { const props = { ...motion.props }; delete props[field.key]; onChange({ motion: { ...motion, props } }); return; }
    const value = field.type === "boolean" ? raw === "true" : field.type === "number" ? Number(raw) : field.type === "items" ? raw.split("\n").filter(Boolean) : field.type === "values" ? raw.split(",").filter(s => s.trim()).map(Number) : raw;
    onChange({ motion: { ...motion, props: { ...motion.props, [field.key]: value } } });
  };
  return <details className={s.inspectorSection} open><summary><EditorMessage text={"Scene content ·"} />{" "}{htmlMotionPackage(motion.htmlPackageId || "")?.name || MOTION_BLOCK_DEFINITIONS.find(b => b.id === motion.blockId)!.name}</summary>
    {definition.fields.map((field: MotionField) => { const value = motion.props[field.key]; const text = Array.isArray(value) ? value.join(field.type === "values" ? ", " : "\n") : String(value ?? ""); return <label className={s.field} key={`${clip.id}-${field.key}-${text}`}><span>{<EditorMessage text={field.label} />}</span>{field.type === "select" ? <select aria-label={uiT(field.label)} value={text} onChange={e => set(field, e.target.value)}><option value="">{uiT("Scene default")}</option>{field.options?.map(option => <option key={option.value} value={option.value}>{<EditorMessage text={option.label} />}</option>)}</select> : field.type === "boolean" ? <input aria-label={uiT(field.label)} type="checkbox" checked={value === true} onChange={e => set(field, String(e.target.checked))} /> : ["paragraph", "items", "values"].includes(field.type) ? <textarea aria-label={uiT(field.label)} defaultValue={text} rows={3} onBlur={e => set(field, e.target.value)} /> : <input aria-label={uiT(field.label)} type={field.type === "number" ? "number" : "text"} step="any" placeholder={uiT(field.placeholder)} defaultValue={text} onBlur={e => set(field, e.target.value)} />}</label>; })}
    {"media" in definition && definition.media ? <label className={s.field}><span><EditorMessage text={"Scene image or video"} /></span><select value={motion.mediaAssetId || ""} onChange={e => onChange({ motion: { ...motion, mediaAssetId: e.target.value || undefined } })}><option value="">{uiT("No media selected")}</option>{media.filter(m => m.kind !== "audio").map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label> : null}
    <label className={s.field}><span><EditorMessage text={"Keep this clip’s style"} /></span><input type="checkbox" checked={Boolean(clip.styleLocked)} onChange={e => onChange({ styleLocked: e.target.checked })} /></label>
  </details>;
}
