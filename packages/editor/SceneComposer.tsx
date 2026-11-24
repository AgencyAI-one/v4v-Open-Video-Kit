"use client";
import type { StyleColors } from "../core/product-style.js";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useState } from "react";
import { MOTION_BLOCK_DEFINITIONS, type MotionField } from "../core/motion-blocks.js";
import { clipSchema, newId, timelineDuration, type EditorClip, type EditorMedia, type Timeline } from "../core/schema.js";
import { creativeStyle } from "../core/library.js";
import type { HTML_MOTION_PACKAGES } from "../core/html-motion.js";
import { hyperframesScene } from "../core/hyperframes-scenes.js";
import s from "./editor.module.css";
import c from "./creative.module.css";

export type SceneChoice = { blockId: typeof MOTION_BLOCK_DEFINITIONS[number]["id"]; name: string; htmlPackageId?: typeof HTML_MOTION_PACKAGES[number]["id"] };

/** Compose user content before committing a scene. Gallery films never enter this path. */
export function SceneComposer({ choice, timeline, media, styleId, styleColors, onAdd, onCancel }: {
  choice: SceneChoice; timeline: Timeline; media: EditorMedia[]; styleId?: string; styleColors?: StyleColors;
  onAdd: (clip: EditorClip) => void; onCancel: () => void;
}) {
  const uiT = useEditorTranslator();

  const definition = hyperframesScene(choice.htmlPackageId) || MOTION_BLOCK_DEFINITIONS.find(block => block.id === choice.blockId)!;
  const [values, setValues] = useState<Record<string, string>>({}), [duration, setDuration] = useState(hyperframesScene(choice.htmlPackageId) ? "1.5" : "5"), [mediaId, setMediaId] = useState("");
  const [error, setError] = useState("");
  const fields: readonly MotionField[] = definition.fields;
  const firstText = "optionalHeading" in definition && definition.optionalHeading ? undefined : fields.find(field => field.type === "text" || field.type === "paragraph");
  const track = timeline.tracks.find(track => track.kind === "visual" && !track.locked && !track.hidden);
  const selectedStyle = creativeStyle(styleId || timeline.style?.id || "signal-type", timeline.styleProfiles);
  const add = () => {
    try {
      if (!track) throw new Error("Add or unlock a visible video layer first.");
      if ("requiredMedia" in definition && definition.requiredMedia && !mediaId) throw new Error("Choose your image or video for this scene.");
      if (firstText && !values[firstText.key]?.trim()) throw new Error(`Enter ${firstText.label.toLowerCase()} for your scene.`);
      const seconds = Number(duration);
      if (!Number.isFinite(seconds) || seconds < 1 / timeline.fps || seconds > 600) throw new Error("Choose a duration between one frame and 600 seconds.");
      const props: Record<string, string | number | boolean | string[] | number[]> = { emptyLabel: "" };
      if (!hyperframesScene(choice.htmlPackageId)) for (const field of fields) props[field.key] = field.type === "number" ? 0 : ["items", "values"].includes(field.type) ? [] : "";
      for (const field of fields) {
        const raw = values[field.key]?.trim(); if (!raw) continue;
        props[field.key] = field.type === "boolean" ? raw === "true" : field.type === "number" ? Number(raw) : field.type === "items" ? raw.split("\n").map(item => item.trim()).filter(Boolean) : field.type === "values" ? raw.split(",").map(item => Number(item.trim())) : raw;
      }
      // Empty fields stay empty; no demo slogans, stock artwork or teaching footage.
      const clip = clipSchema.parse({ id: newId(), trackId: track.id, kind: "motion", name: choice.name,
        start: timelineDuration(timeline), duration: Math.round(seconds * timeline.fps) / timeline.fps,
        motion: { blockId: choice.blockId, ...(choice.htmlPackageId ? { htmlPackageId: choice.htmlPackageId } : {}), styleId: selectedStyle.id, styleColors: styleColors ?? timeline.style?.colors, props, ...(mediaId ? { mediaAssetId: mediaId } : {}) },
      });
      onAdd(clip);
    } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
  };
  return <form aria-label={uiT("Create your scene")} className={c.composer} onSubmit={event => { event.preventDefault(); add(); }}>
    <h3>{choice.name}</h3><p className={s.mutedHint}><EditorMessage text={"Write your content. This creates an editable scene at the end of your film."} /></p>
    <p className={s.mutedHint}><EditorMessage text={"Style:"} />{" "}{selectedStyle.name}</p>
    {fields.map(field => <label className={s.field} key={field.key}><span>{<EditorMessage text={field.label} />}{field === firstText ? " *" : ""}</span>
      {field.type === "select" ? <select aria-label={uiT(field.label)} value={values[field.key] || ""} onChange={event => setValues({ ...values, [field.key]: event.target.value })}><option value="">{uiT("Scene default")}</option>{field.options?.map(option => <option key={option.value} value={option.value}>{<EditorMessage text={option.label} />}</option>)}</select> : field.type === "boolean" ? <input aria-label={uiT(field.label)} type="checkbox" checked={values[field.key] === "true"} onChange={event => setValues({ ...values, [field.key]: String(event.target.checked) })} /> : ["paragraph", "items", "values"].includes(field.type) ? <textarea aria-label={uiT(field.label)} value={values[field.key] || ""} rows={3} maxLength={4000} required={field === firstText} onChange={event => setValues({ ...values, [field.key]: event.target.value })} /> : <input aria-label={uiT(field.label)} autoFocus={field === firstText} value={values[field.key] || ""} placeholder={uiT(field.placeholder)} type={field.type === "number" ? "number" : "text"} step="any" maxLength={4000} required={field === firstText} onChange={event => setValues({ ...values, [field.key]: event.target.value })} />}
    </label>)}
    {"media" in definition && definition.media ? <label className={s.field}><span><EditorMessage text={"Your image or video"} /></span><select value={mediaId} onChange={event => setMediaId(event.target.value)}><option value="">{uiT("Choose from your Library")}</option>{media.filter(item => item.kind !== "audio").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><small>{"requiredMedia" in definition && definition.requiredMedia ? uiT("Upload your file in Media first, then choose it here.") : uiT("Upload your file in Media first, or attach it after adding the scene.")}</small></label> : null}
    <label className={s.field}><span><EditorMessage text={"Scene duration, seconds"} /></span><input type="number" min={1 / timeline.fps} max={600} step="any" required value={duration} onChange={event => setDuration(event.target.value)} /></label>
    {!track ? <p role="alert"><EditorMessage text={"Add or unlock a visible video layer first."} /></p> : null}
    {error ? <p role="alert">{<EditorMessage text={error} />}</p> : null}
    <div className={c.actions}><button type="submit" className={s.primaryButton} disabled={!track}><EditorMessage text={"Add scene"} /></button><button type="button" className={s.secondaryButton} onClick={onCancel}><EditorMessage text={"Cancel"} /></button></div>
  </form>;
}
