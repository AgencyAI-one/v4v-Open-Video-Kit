"use client";
import { useEffect, useRef, useState } from "react";
import type { Timeline } from "../core/schema.js";
import { applyEditorOperations } from "../core/operations.js";
import type { SafeArea, TextLayoutReport } from "../core/layout.js";
import { inspectTextLayout, proposeTextFit } from "../renderer/text-layout.js";
import s from "./editor.module.css";
import c from "./creative.module.css";

export type TextGuideControls = { safeArea: SafeArea; onSafeArea: (area: SafeArea) => void; guides: boolean; onGuides: (show: boolean) => void; onSeek: (time: number) => void };
export function TextLayoutPanel({ timeline, selectedId, onTimeline, onSelect, onError, safeArea, onSafeArea, guides, onGuides, onSeek }: TextGuideControls & { timeline: Timeline; selectedId?: string; onTimeline: (timeline: Timeline) => unknown; onSelect: (id: string) => void; onError: (message: string) => void }) {
  const [report, setReport] = useState<TextLayoutReport>(), [proposal, setProposal] = useState<Awaited<ReturnType<typeof proposeTextFit>>>(), [busy, setBusy] = useState(false), [minimum, setMinimum] = useState(28);
  const generation = useRef(0), abort = useRef<AbortController>(), current = useRef(timeline); current.current = timeline;
  useEffect(() => { generation.current++; abort.current?.abort(); setReport(undefined); setProposal(undefined); setBusy(false); }, [timeline, safeArea, minimum]);
  useEffect(() => { generation.current++; abort.current?.abort(); setProposal(undefined); setBusy(false); }, [selectedId]);
  useEffect(() => () => { generation.current++; abort.current?.abort(); }, []);
  const run = async (fit = false) => {
    const serial = ++generation.current; abort.current?.abort(); const controller = new AbortController(); abort.current = controller; setBusy(true); setProposal(undefined);
    try {
      if (fit && selectedId) { const next = await proposeTextFit(timeline, selectedId, { safeArea, minFontSize: minimum }, controller.signal); if (serial === generation.current) setProposal(next); }
      else { const next = await inspectTextLayout(timeline, { safeArea, minFontSize: minimum }, controller.signal); if (serial === generation.current) setReport(next); }
    } catch (error) { if (serial === generation.current) onError(error instanceof Error ? error.message : String(error)); }
    finally { if (serial === generation.current) setBusy(false); }
  };
  const selected = timeline.clips.find(clip => clip.id === selectedId);
  return <section className={c.section} aria-label="Text layout review">
    <h3>Text & safe areas</h3>
    <p className={s.mutedHint}>Measure titles and captions with their actual fonts. Motion scenes and text inside footage need a visual review.</p>
    <label className={s.checkField}><input type="checkbox" checked={guides} onChange={e => onGuides(e.target.checked)} />Show safe-area guides</label>
    <details><summary>Editorial margins & minimum size</summary>
      <p className={s.mutedHint}>These are editable guides. Adjust them for the overlays at your destination.</p>
      <div className={c.marginFields}>{(["left", "right", "top", "bottom"] as const).map(edge => <label className={s.field} key={edge}><span>{edge[0].toUpperCase() + edge.slice(1)} margin %</span><input type="number" min={0} max={45} step={1} value={Math.round(safeArea[edge] * 100)} onChange={e => { const value = e.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 45) onSafeArea({ ...safeArea, [edge]: value / 100 }); }} /></label>)}</div>
      <label className={s.field}><span>Minimum size at 1080 short edge</span><input type="number" min={12} max={120} value={minimum} onChange={e => { const n = e.target.valueAsNumber; if (n >= 12 && n <= 120) setMinimum(n); }} /></label>
    </details>
    <button className={s.primaryButton} disabled={busy} onClick={() => void run()}>{busy ? "Measuring…" : "Measure text layout"}</button>
    {report ? <><p role="status" className={s.mutedHint}>{report.coverage.sampledFrames} sampled frames · {report.clips.length} text clips{report.coverage.limited ? " · sample limit reached" : ""}. {report.needsReview ? "Review the findings below." : "No issues found in measured text."}</p><ul className={c.issues}>{report.issues.map((issue, i) => <li key={i}><strong>{issue.severity}</strong><span>{issue.message}{issue.value !== undefined ? ` (${issue.value.toFixed(2)})` : ""}</span>{issue.clipId ? <button onClick={() => { onSelect(issue.clipId!); if (issue.time !== undefined) onSeek(issue.time); }}>View {issue.time !== undefined ? `${issue.time.toFixed(2)}s` : "clip"}</button> : null}</li>)}</ul></> : null}
    {selected?.kind === "text" ? <><button className={s.secondaryButton} disabled={busy || timeline.tracks.find(t => t.id === selected.trackId)?.locked} onClick={() => void run(true)}>Propose text fit</button><p className={s.mutedHint}>Reviews a smaller font for the selected static text. Words and timing stay editable.</p></> : null}
    {proposal ? <div role="status"><p>{proposal.changed ? `${proposal.originalSize.toFixed(1)} → ${proposal.proposedSize.toFixed(1)} px. Review and apply this size as one undoable edit.` : "The selected text already fits."}</p>{proposal.changed ? <button className={s.primaryButton} onClick={() => {
      if (current.current !== timeline) { onError("The timeline changed. Request a fresh proposal."); return; }
      try { onTimeline(applyEditorOperations(timeline, proposal.operations)); } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
    }}>Apply proposed size</button> : null}</div> : null}
  </section>;
}
