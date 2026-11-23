"use client";
import { useRef, useState } from "react";
import type { EditorMedia } from "../core/schema.js";
import { analyzeBrowserUi, rectifyBrowserUi } from "../renderer/montage-inspection.js";
import { EditorResources } from "../renderer/render.js";
import s from "./editor.module.css";

const initialCorners = [.12, .12, .88, .12, .88, .88, .12, .88];
const cornerNames = ["Top left", "Top right", "Bottom right", "Bottom left"];

export function ScreenPreparationPanel({ media, onSave }: { media: EditorMedia[]; onSave: (source: EditorMedia, image: Blob) => Promise<void> }) {
  const [assetId, setAssetId] = useState(""), [regionId, setRegionId] = useState("");
  const [analysis, setAnalysis] = useState<Awaited<ReturnType<typeof analyzeBrowserUi>>>();
  const [corners, setCorners] = useState<number[]>(initialCorners);
  const [manual, setManual] = useState(false);
  const dragging = useRef(-1);
  const place = (index: number, x: number, y: number) => setCorners(previous => previous.map((value, axis) => {
    if (axis !== index * 2 && axis !== index * 2 + 1) return value;
    return Math.max(0, Math.min(1, axis % 2 ? y : x));
  }));
  const [busy, setBusy] = useState(false), [status, setStatus] = useState("");
  const sources = media.filter(item => item.kind === "image");
  const source = sources.find(item => item.id === assetId);
  const selected = analysis?.regions.find(region => region.id === regionId);
  if (!sources.length) return null;
  async function inspect() {
    if (!source) return;
    setBusy(true); setStatus(""); setAnalysis(undefined); setManual(false);
    const resources = new EditorResources([source]);
    try {
      const report = await analyzeBrowserUi(resources, source.id);
      setAnalysis(report); setRegionId(report.regions[0]?.id || "");
      if (!report.regions.length) { setCorners(initialCorners); setManual(true); setStatus("Automatic edges were unclear. Adjust the four handles to match the screen."); }
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { resources.dispose(); setBusy(false); }
  }
  async function save() {
    if (!source || !analysis || (!manual && !selected)) return;
    setBusy(true); setStatus("");
    const resources = new EditorResources([source]);
    try {
      const result = await rectifyBrowserUi(resources, source.id, analysis.fingerprint, manual ? corners : selected!.id);
      await onSave(source, result.blob);
      setStatus("Saved the flattened image. You can detect a smaller card in it or select it as scene media.");
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { resources.dispose(); setBusy(false); }
  }
  return <details>
    <summary>Extract a screen or UI card</summary>
    <label className={s.field}><span>Screenshot</span><select aria-label="Screenshot" value={assetId} disabled={busy} onChange={event => { setAssetId(event.target.value); setAnalysis(undefined); setStatus(""); }}>
      <option value="">Choose an image</option>
      {sources.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <button type="button" className={s.secondaryButton} onClick={() => void inspect()} disabled={!source || busy}>Detect screen edges</button>
    {analysis && source ? <>
      {manual ? <>
        <div style={{ position: "relative", width: "fit-content", maxWidth: "100%", lineHeight: 0 }}>
          <img src={source.url} alt="Source screenshot for manual corners" style={{ maxWidth: "100%", maxHeight: 320 }} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Screen corner editor"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }}
            onPointerMove={event => {
              if (dragging.current < 0) return;
              const rect = event.currentTarget.getBoundingClientRect();
              place(dragging.current, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
            }}
            onLostPointerCapture={() => { dragging.current = -1; }}>
            <polygon points={cornerNames.map((_, i) => `${corners[i * 2] * 100},${corners[i * 2 + 1] * 100}`).join(" ")}
              vectorEffect="non-scaling-stroke" fill="#32e6a128" stroke="#32e6a1" strokeWidth="2" />
            {cornerNames.map((name, i) => <circle key={name} cx={corners[i * 2] * 100} cy={corners[i * 2 + 1] * 100} r="2.5"
              aria-label={name} tabIndex={0} fill="#32e6a1" stroke="#040910" style={{ cursor: "move" }}
              onPointerDown={event => { dragging.current = i; event.currentTarget.setPointerCapture(event.pointerId); }}
              onKeyDown={event => {
                const dx = event.key === "ArrowLeft" ? -.01 : event.key === "ArrowRight" ? .01 : 0;
                const dy = event.key === "ArrowUp" ? -.01 : event.key === "ArrowDown" ? .01 : 0;
                if (dx || dy) { event.preventDefault(); place(i, corners[i * 2] + dx, corners[i * 2 + 1] + dy); }
              }} />)}
          </svg>
        </div>
        <p className={s.mutedHint}>Drag each handle to the matching corner of the screen.</p>
      </> : <>
        <img src={analysis.preview} alt="Detected screen and card edges" style={{ width: "100%", maxHeight: 260, objectFit: "contain" }} />
        <label className={s.field}><span>Detected region</span><select value={regionId} onChange={event => setRegionId(event.target.value)} disabled={busy}>
          {analysis.regions.map(region => <option key={region.id} value={region.id}>{region.id} · {Math.round(region.confidence * 100)}%</option>)}
        </select></label>
        {selected?.requiresReview ? <p role="status">Edges are ambiguous. This crop may include the device surround. Inspect the highlighted region before saving.</p> : null}
      </>}
      {analysis.regions.length ? <button type="button" className={s.secondaryButton} disabled={busy} onClick={() => {
        if (!manual && selected) setCorners(selected.quad.flatMap(point => [point.x / (analysis.sample.width - 1), point.y / (analysis.sample.height - 1)]));
        setManual(!manual);
      }}>{manual ? "Use detected edges" : "Adjust corners"}</button> : null}
      <button type="button" className={s.secondaryButton} onClick={() => void save()} disabled={busy || (!manual && !selected)}>Save flattened image</button>
    </> : null}
    {status ? <p role="status">{status}</p> : null}
  </details>;
}
