"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import { applyEditorOperations } from "../core/operations.js";
import { silenceOptionsSchema, type SilenceProposal } from "../core/silence.js";
import type { Timeline } from "../core/schema.js";
import { useEditorHost } from "./host.js";
import s from "./editor.module.css";

export function SilencePanel({ timeline, selectedId, readOnly, onSave, onTimeline, onSeek, onError }: {
  timeline: Timeline; selectedId?: string; readOnly: boolean; onSave: () => Promise<{ id: string; revision: number }>;
  onTimeline: (timeline: Timeline) => unknown; onSeek: (time: number) => void; onError: (message: string) => void;
}) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), [options, setOptions] = useState(silenceOptionsSchema.parse({}));
  const [proposal, setProposal] = useState<SilenceProposal>(), [selected, setSelected] = useState<number[]>([]), [busy, setBusy] = useState(false);
  const generation = useRef(0), controller = useRef<AbortController>(), measured = useRef<Timeline>(), current = useRef(timeline); current.current = timeline;
  useEffect(() => { generation.current++; controller.current?.abort(); setProposal(undefined); setSelected([]); setBusy(false); }, [timeline, selectedId, options]);
  useEffect(() => () => { generation.current++; controller.current?.abort(); }, []);
  const clip = timeline.clips.find(c => c.id === selectedId), supported = clip && ["audio", "video", "shot"].includes(clip.kind);
  const analyze = async () => {
    if (!clip || !host.silenceAnalysis) return;
    const serial = ++generation.current; controller.current?.abort(); const abort = new AbortController(); controller.current = abort; setBusy(true); setProposal(undefined);
    try {
      const saved = await onSave(); if (serial !== generation.current) return;
      const next = await host.silenceAnalysis(saved.id, saved.revision, clip.id, options, abort.signal);
      if (serial === generation.current) { measured.current = timeline; setProposal(next); setSelected(next.ranges.map((_, i) => i)); }
    } catch (error) { if (serial === generation.current) onError(error instanceof Error ? error.message : String(error)); }
    finally { if (serial === generation.current) setBusy(false); }
  };
  return <section aria-label={uiT("Silence review")}>
    <h3><EditorMessage text={"Review quiet pauses"} /></h3>
    <p className={s.mutedHint}><EditorMessage text={"Select a voice or video clip. Measure its source audio, listen to the proposed intervals, then choose which to remove. Every layer moves together."} /></p>
    {supported ? <p className={s.mutedHint}><EditorMessage text={"Selected:"} />{" "}{clip.name}</p> : null}
    <details><summary><EditorMessage text={"Detection settings"} /></summary>{([
      ["thresholdDbfs", "Quiet threshold (dBFS)", -70, -20, 1],
      ["minimumSilence", "Minimum pause (seconds)", .2, 10, .1],
      ["padding", "Keep on each side (seconds)", .04, 1, .02],
    ] as const).map(([key, label, min, max, step]) => <label key={key} className={s.field}><span>{<EditorMessage text={label} />}</span><input aria-label={uiT(label)} type="number" min={min} max={max} step={step} value={options[key]} onChange={e => { const next = silenceOptionsSchema.safeParse({ ...options, [key]: e.target.valueAsNumber }); if (next.success) setOptions(next.data); }} /></label>)}</details>
    <button className={s.secondaryButton} disabled={busy || !supported || readOnly} onClick={() => void analyze()}>{busy ? uiT("Measuring audio…") : uiT("Propose quiet cuts")}</button>
    {proposal ? <><p role="status">{<EditorMessage text={proposal.reason} />}</p><p className={s.mutedHint}>{proposal.ranges.length}{" "}<EditorMessage text={"intervals ·"} />{" "}{proposal.removedSeconds.toFixed(2)}{" "}<EditorMessage text={"seconds proposed ·"} />{" "}{proposal.affectedClipIds.length}{" "}<EditorMessage text={"clips affected."} /></p>
      {proposal.ranges.map((range, i) => <div key={i}><label className={s.checkField}><input type="checkbox" disabled={!proposal.applicable} checked={selected.includes(i)} onChange={e => setSelected(ids => e.target.checked ? [...ids, i].sort((a, b) => a - b) : ids.filter(id => id !== i))} />{range.start.toFixed(2)}–{range.end.toFixed(2)} s</label><button className={s.secondaryButton} onClick={() => onSeek(Math.max(0, range.start - .5))}><EditorMessage text={"Review at"} />{" "}{Math.max(0, range.start - .5).toFixed(2)} s</button></div>)}
      {proposal.warnings.map(w => <p className={s.mutedHint} key={w}>{w}</p>)}
      {proposal.removedTransitions.length ? <p className={s.mutedHint}><EditorMessage text={"Transitions to review:"} />{" "}{proposal.removedTransitions.join(", ")}</p> : null}
      <button className={s.primaryButton} disabled={!proposal.applicable || !selected.length || readOnly} onClick={() => {
        if (current.current !== measured.current) { onError("The timeline changed. Analyze again."); return; }
        try { onTimeline(applyEditorOperations(timeline, [{ type: "remove_time_ranges", ranges: selected.map(i => proposal.ranges[i]) }])); }
        catch (error) { onError(error instanceof Error ? error.message : String(error)); }
      }}><EditorMessage text={"Apply"} />{" "}{selected.length} {selected.length === 1 ? uiT("cut") : uiT("cuts")}{" "}<EditorMessage text={"to all layers"} /></button><p className={s.mutedHint}><EditorMessage text={"This is one undoable edit. Listen to the joins after applying."} /></p></> : null}
  </section>;
}
