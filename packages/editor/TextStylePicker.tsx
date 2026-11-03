"use client";
import { useEffect, useRef, useState } from "react";
import { clipSchema } from "../core/schema.js";
import { loadEditorFont } from "../core/fonts.js";
import { drawEditorText } from "../renderer/text-render.js";
import { TEXT_STYLE_PRESETS, type TextPreset, type TextPresetId } from "../core/text-style.js";
import s from "./editor.module.css";

function StylePreview({ preset, active }: { preset: TextPreset; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false, frame = 0;
    const clip = clipSchema.parse({ id: "sample", trackId: "sample", kind: "text", start: 0, duration: 2.4,
      text: "Make it count", ...preset.style,
      wordTimings: [{ text: "Make", start: 0, end: 0.8 }, { text: "it", start: 0.8, end: 1.5 }, { text: "count", start: 1.5, end: 2.4 }] });
    const draw = (time: number) => {
      const ctx = canvas.current?.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, 360, 156);
      ctx.fillStyle = "#17171f"; ctx.fillRect(0, 0, 360, 156);
      ctx.save(); ctx.translate(180, 78);
      drawEditorText(ctx, clip, time, 326, 0.31, 0);
      ctx.restore();
    };
    void loadEditorFont(preset.style.fontFamily).then(() => {
      if (cancelled) return;
      setError(false);
      const start = performance.now();
      const animate = active && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const tick = () => { if (cancelled) return; draw(animate ? ((performance.now() - start) / 1000) % 2.4 : 1.1); if (animate) frame = requestAnimationFrame(tick); };
      tick();
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [preset, active]);
  return <><canvas ref={canvas} width={360} height={156} aria-hidden="true" style={{ display: error ? "none" : undefined }} />{error ? <span className={s.stylePreviewError}>Preview unavailable</span> : null}</>;
}

export function TextStylePicker({ value, onChange, captionsOnly = false }: { value: TextPresetId | "custom"; onChange: (id: TextPresetId) => void; captionsOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<"captions" | "titles">("captions");
  const [hovered, setHovered] = useState<TextPresetId | null>(null);
  const available = TEXT_STYLE_PRESETS.filter(preset => !captionsOnly || preset.category === "captions");
  return <div className={s.stylePicker}>
    <label className={s.field}><span>{captionsOnly ? "Caption style" : "Text style"}</span>
      <select aria-label={captionsOnly ? "Caption style" : "Text style"} value={value} onChange={event => onChange(event.target.value as TextPresetId)}>
        <option value="custom" disabled>Custom</option>
        {(["captions", "titles"] as const).filter(group => !captionsOnly || group === "captions").map(group => <optgroup key={group} label={group === "captions" ? "Spoken-word captions" : "Titles & callouts"}>{available.filter(preset => preset.category === group).map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</optgroup>)}
      </select>
    </label>
    <button type="button" className={s.styleBrowseButton} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide style previews" : `Browse ${available.length} styles`}</button>
    {open ? <div className={s.styleBrowser}>
      {!captionsOnly ? <div className={s.styleCategories} aria-label="Style category">{(["captions", "titles"] as const).map(group => <button type="button" key={group} aria-pressed={category === group} onClick={() => setCategory(group)}>{group === "captions" ? "Captions" : "Titles"}</button>)}</div> : null}
      <p className={s.mutedHint}>{category === "captions" || captionsOnly ? "Every style follows the spoken word. Hover or focus to preview." : "Opening titles, chapter labels and callouts. Hover or focus to preview."}</p>
      <div className={s.styleGrid}>
        {available.filter(preset => captionsOnly || preset.category === category).map(preset => <button type="button" className={s.styleTile} key={preset.id} aria-label={`Apply ${preset.label}`} aria-pressed={value === preset.id} title={preset.use}
          onMouseEnter={() => setHovered(preset.id)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(preset.id)} onBlur={() => setHovered(null)} onClick={() => onChange(preset.id)}>
          <StylePreview preset={preset} active={hovered === preset.id} /><span>{preset.label}</span>
        </button>)}
      </div>
    </div> : null}
  </div>;
}
