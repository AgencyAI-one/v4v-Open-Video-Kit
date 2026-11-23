"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";
import { useState } from "react";

import type { EditorClip, EditorMedia } from "../core/schema.js";
import { MOTION_BLOCK_DEFINITIONS, type MotionField } from "../core/motion-blocks.js";
import { hyperframesScene } from "../core/hyperframes-scenes.js";
import { EDITORIAL_RECIPES, editorialSettingsSchema } from "../core/editorial-scenes.js";
import { motionSchema } from "../core/creative-schema.js";
import { htmlMotionPackage } from "../core/html-motion.js";
import s from "./editor.module.css";

export function MotionFields({ clip, media, onChange }: { clip: EditorClip; media: EditorMedia[]; onChange: (changes: Partial<EditorClip>) => void }) {
  const uiT = useEditorTranslator();

  if (!clip.motion) return null;
  const motion = clip.motion, definition = hyperframesScene(motion.htmlPackageId) || MOTION_BLOCK_DEFINITIONS.find(b => b.id === motion.blockId)!;
  const editorial = motion.blockId === "library" ? EDITORIAL_RECIPES.find(recipe => recipe.id === motion.props.recipeId) : undefined;
  const set = (field: MotionField, raw: string) => {
    const current = motion.props[field.key];
    const displayed = Array.isArray(current) ? current.join(field.type === "values" ? ", " : "\n") : String(current ?? "");
    if (raw === displayed) return;
    if (!raw.trim() && hyperframesScene(motion.htmlPackageId)) { const props = { ...motion.props }; delete props[field.key]; onChange({ motion: { ...motion, props } }); return; }
    const value = field.type === "boolean" ? raw === "true" : field.type === "number" ? Number(raw) : field.type === "items" ? raw.split("\n").filter(Boolean) : field.type === "values" ? raw.split(",").filter(s => s.trim()).map(Number) : raw;
    onChange({ motion: { ...motion, props: { ...motion.props, [field.key]: value } } });
  };
  return <details className={s.inspectorSection} open><summary><EditorMessage text={"Scene content ·"} />{" "}{(editorial && uiT(editorial.name)) || htmlMotionPackage(motion.htmlPackageId || "")?.name || MOTION_BLOCK_DEFINITIONS.find(b => b.id === motion.blockId)!.name}</summary>
    {definition.fields.filter(field => !editorial || ["title", "subtitle", "items"].includes(field.key)).map((field: MotionField) => { const value = motion.props[field.key]; const text = Array.isArray(value) ? value.join(field.type === "values" ? ", " : "\n") : String(value ?? ""); return <label className={s.field} key={`${clip.id}-${field.key}-${text}`}><span>{<EditorMessage text={field.label} />}</span>{field.type === "select" ? <select aria-label={uiT(field.label)} value={text} onChange={e => set(field, e.target.value)}><option value="">{uiT("Scene default")}</option>{field.options?.map(option => <option key={option.value} value={option.value}>{<EditorMessage text={option.label} />}</option>)}</select> : field.type === "boolean" ? <input aria-label={uiT(field.label)} type="checkbox" checked={value === true} onChange={e => set(field, String(e.target.checked))} /> : ["paragraph", "items", "values"].includes(field.type) ? <textarea aria-label={uiT(field.label)} defaultValue={text} rows={3} onBlur={e => set(field, e.target.value)} /> : <input aria-label={uiT(field.label)} type={field.type === "number" ? "number" : "text"} step="any" placeholder={uiT(field.placeholder)} defaultValue={text} onBlur={e => set(field, e.target.value)} />}</label>; })}
    {!editorial && "media" in definition && definition.media ? <label className={s.field}><span><EditorMessage text={"Scene image or video"} /></span><select value={motion.mediaAssetId || ""} onChange={e => onChange({ motion: { ...motion, mediaAssetId: e.target.value || undefined } })}><option value="">{uiT("No media selected")}</option>{media.filter(m => m.kind !== "audio").map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label> : null}
    {editorial ? <EditorialFields key={clip.id + JSON.stringify(motion.props.editorial)} motion={motion} media={media} maxMedia={editorial.maxMedia} minMedia={editorial.minMedia} onChange={onChange} /> : null}
    <label className={s.field}><span><EditorMessage text={"Keep this clip’s style"} /></span><input type="checkbox" checked={Boolean(clip.styleLocked)} onChange={e => onChange({ styleLocked: e.target.checked })} /></label>
  </details>;
}

function EditorialFields({ motion, media, minMedia, maxMedia, onChange }: {
  motion: NonNullable<EditorClip["motion"]>; media: EditorMedia[]; minMedia: number; maxMedia: number;
  onChange: (changes: Partial<EditorClip>) => void;
}) {
  const uiT = useEditorTranslator();
  const [error, setError] = useState("");
  const settings = motion.props.editorial ? JSON.stringify(motion.props.editorial, null, 2) : "";
  const assetIds = Array.isArray(motion.props.assetIds) && motion.props.assetIds.length ? motion.props.assetIds.filter((id): id is string => typeof id === "string") : motion.mediaAssetId ? [motion.mediaAssetId] : [];
  const save = (props: typeof motion.props, clearFallback = false) => {
    const mediaAssetId = clearFallback ? undefined : motion.mediaAssetId;
    try {
      const next = motionSchema.parse({ ...motion, mediaAssetId, props });
      setError("");
      onChange({ motion: next });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Invalid composition settings."); }
  };
  return <>
    {Array.from({ length: Math.min(maxMedia, assetIds.length + 1) }, (_, slot) => <label className={s.field} key={slot}>
      <span>{uiT("Media slot {p0}", { p0: slot + 1 })}</span>
      <select value={assetIds[slot] ?? ""} onChange={event => {
        const next = [...assetIds];
        next[slot] = event.target.value;
        save({ ...motion.props, assetIds: next.filter(Boolean) }, true);
      }}>
        <option value="" disabled={slot < minMedia}>{uiT("No media")}</option>
        {media.filter(item => item.kind !== "audio").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>)}
    <label className={s.field}><span>{uiT("Transparent backdrop")}</span><input type="checkbox" checked={motion.props.transparent === true} onChange={event => save({ ...motion.props, transparent: event.target.checked })} /></label>
    <label className={s.field}><span>{uiT("Editorial settings (JSON)")}</span><textarea defaultValue={settings} rows={4} onBlur={event => {
      const raw = event.target.value;
      if (raw === settings) return;
      try {
        const props = { ...motion.props };
        if (raw.trim()) props.editorial = editorialSettingsSchema.parse(JSON.parse(raw));
        else delete props.editorial;
        save(props);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Invalid composition settings."); }
    }} /></label>
    {error ? <p role="alert">{uiT(error)}</p> : null}
  </>;
}
