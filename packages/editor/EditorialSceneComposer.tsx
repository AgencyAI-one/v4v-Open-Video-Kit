"use client";

import { useState } from "react";
import { newId, timelineDuration, type EditorMedia, type Timeline } from "../core/schema.js";
import { EDITORIAL_RECIPES } from "../core/editorial-scenes.js";
import { planLibraryScene } from "../core/library-scene-plan.js";
import { EditorMessage, useEditorTranslator } from "./i18n.js";
import s from "./editor.module.css";
import c from "./creative.module.css";

type Recipe = typeof EDITORIAL_RECIPES[number];
type Operations = ReturnType<typeof planLibraryScene>["operations"];
type Warnings = ReturnType<typeof planLibraryScene>["warnings"];
const endpoints = ["Line start X (%)", "Line start Y (%)", "Line end X (%)", "Line end Y (%)"] as const;

export function EditorialSceneComposer({ recipe, timeline, media, onAdd, onCancel }: {
  recipe: Recipe; timeline: Timeline; media: EditorMedia[];
  onAdd: (id: string, operations: Operations) => void;
  onCancel: () => void;
}) {
  const t = useEditorTranslator();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [items, setItems] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [duration, setDuration] = useState("5");
  const [mark, setMark] = useState(recipe.id === "progress-marks");
  const [horizontal, setHorizontal] = useState("50");
  const [vertical, setVertical] = useState("50");
  const [dimension, setDimension] = useState("");
  const [points, setPoints] = useState(["20", "72", "80", "72"]);
  const [warnings, setWarnings] = useState<Warnings>([]);
  const [error, setError] = useState("");
  const annotate = recipe.id === "editorial-photo" || recipe.id === "progress-marks";
  const visual = media.filter(item => item.kind === "image" || item.kind === "video");

  function add() {
    try {
      const id = newId();
      const [x1, y1, x2, y2] = points.map(point => Number(point) / 100);
      const plan = planLibraryScene(timeline, {
        id, start: timelineDuration(timeline), duration: Math.round(Number(duration) * timeline.fps) / timeline.fps,
        props: {
          recipeId: recipe.id, title, subtitle, assetIds: selected.filter(Boolean),
          items: items.split("\n").map(item => item.trim()).filter(Boolean),
          ...(annotate ? { editorial: {
            marks: mark ? [{ kind: "ring", point: [Number(horizontal) / 100, Number(vertical) / 100] }] : [],
            dimensions: dimension.trim() ? [{ from: [x1, y1], to: [x2, y2], label: dimension }] : []
          } } : {})
        }
      }, visual);
      setError("");
      if (plan.warnings.length && !warnings.length) { setWarnings(plan.warnings); return; }
      onAdd(id, plan.operations);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  }

  return <form aria-label={t("Create your scene")} className={c.composer} onChange={() => { setWarnings([]); setError(""); }} onSubmit={event => { event.preventDefault(); add(); }}>
    <h3>{t(recipe.name)}</h3>
    <p className={s.mutedHint}>{t(recipe.description)}</p>
    <label className={s.field}><span><EditorMessage text={"Heading"} /></span>
      <input value={title} maxLength={160} required={recipe.id === "kinetic-words"} onChange={event => setTitle(event.target.value)} />
    </label>
    <label className={s.field}><span><EditorMessage text={"Subtitle"} /></span>
      <input value={subtitle} maxLength={600} onChange={event => setSubtitle(event.target.value)} />
    </label>
    <label className={s.field}><span><EditorMessage text={"List items, one per line"} /></span>
      <textarea value={items} maxLength={2000} rows={3} onChange={event => setItems(event.target.value)} />
    </label>
    {Array.from({ length: recipe.maxMedia }, (_, slot) =>
      <label className={s.field} key={slot}><span>{t("Media slot {p0}", { p0: slot + 1 })}</span>
        <select value={selected[slot] ?? ""} required={slot < recipe.minMedia} onChange={event => {
          const next = [...selected]; next[slot] = event.target.value; setSelected(next);
        }}>
          <option value="">{t("Choose from your Library")}</option>
          {visual.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    )}
    {annotate && <>
      <label className={s.field}><span><EditorMessage text={"Add a ring over the image"} /></span>
        <input type="checkbox" checked={mark} onChange={event => setMark(event.target.checked)} />
      </label>
      {mark && <>
        <label className={s.field}><span><EditorMessage text={"Horizontal position (%)"} /></span>
          <input type="number" min={0} max={100} required value={horizontal} onChange={event => setHorizontal(event.target.value)} />
        </label>
        <label className={s.field}><span><EditorMessage text={"Vertical position (%)"} /></span>
          <input type="number" min={0} max={100} required value={vertical} onChange={event => setVertical(event.target.value)} />
        </label>
      </>}
      <label className={s.field}><span><EditorMessage text={"Draw-on line label"} /></span>
        <input value={dimension} maxLength={80} onChange={event => setDimension(event.target.value)} />
      </label>
      {dimension.trim() && <div className={c.marginFields}>
        {endpoints.map((label, index) => <label key={label} className={s.field}><span>{t(label)}</span>
          <input type="number" min={0} max={100} step="any" required value={points[index]} onChange={event => {
            const value = event.target.value;
            setPoints(current => current.map((point, position) => position === index ? value : point));
          }} />
        </label>)}
      </div>}
    </>}
    <label className={s.field}><span><EditorMessage text={"Scene duration, seconds"} /></span>
      <input type="number" min={.1} max={600} step="any" required value={duration} onChange={event => setDuration(event.target.value)} />
    </label>
    {warnings.length > 0 && <ul role="alert">{warnings.map(warning => <li key={`${warning.code}-${warning.index}`}>{t(warning.message)}</li>)}</ul>}
    {error && <p role="alert">{t(error)}</p>}
    <div className={c.actions}>
      <button type="submit" className={s.primaryButton}><EditorMessage text={warnings.length ? "Add scene with crop warnings" : "Add scene"} /></button>
      <button type="button" className={s.secondaryButton} onClick={onCancel}><EditorMessage text={"Cancel"} /></button>
    </div>
  </form>;
}
