"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import { applyEditorOperations } from "../core/operations.js";
import { duckingOptionsSchema, duckingSelectionSchema, type AudioDuckingProposal, type DuckingSelection } from "../core/ducking.js";
import type { Timeline } from "../core/schema.js";
import { useEditorHost } from "./host.js";
import s from "./editor.module.css";

function candidates(timeline: Timeline) {
  return timeline.clips.filter(c => ["audio", "video", "shot"].includes(c.kind) && (c.assetId || c.shot?.resultAssetId) && c.volume > 0 && !timeline.tracks.find(t => t.id === c.trackId)?.muted && !timeline.tracks.find(t => t.id === c.trackId)?.hidden);
}
export function AudioDuckingPanel({ timeline, readOnly, onSave, onTimeline, onSeek, onError }: {
  timeline: Timeline; readOnly: boolean; onSave: () => Promise<{ id: string; revision: number }>;
  onTimeline: (timeline: Timeline) => unknown; onSeek: (time: number) => void; onError: (message: string) => void;
}) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), clips = candidates(timeline);
  const [selection, setSelection] = useState<DuckingSelection>(() => ({ voiceClipIds: clips.filter(c => c.trackId === "voice").map(c => c.id).slice(0, 500), musicClipIds: clips.filter(c => c.trackId === "music").map(c => c.id).slice(0, 20) }));
  const [options, setOptions] = useState(duckingOptionsSchema.parse({})), [proposal, setProposal] = useState<AudioDuckingProposal>(), [busy, setBusy] = useState(false);
  const serial = useRef(0), controller = useRef<AbortController>(), measured = useRef<Timeline>(), current = useRef(timeline); current.current = timeline;
  useEffect(() => { serial.current++; controller.current?.abort(); setProposal(undefined); setBusy(false); }, [timeline, selection, options]);
  useEffect(() => () => { serial.current++; controller.current?.abort(); }, []);
  useEffect(() => { const ids = new Set(candidates(timeline).map(c => c.id)); setSelection(s => ({ voiceClipIds: s.voiceClipIds.filter(id => ids.has(id)), musicClipIds: s.musicClipIds.filter(id => ids.has(id)) })); }, [timeline]);
  const valid = duckingSelectionSchema.safeParse(selection), selectedMusic = clips.filter(c => selection.musicClipIds.includes(c.id));
  const analyze = async () => {
    if (!host.duckingAnalysis || !valid.success) return;
    const generation = ++serial.current; controller.current?.abort(); const abort = new AbortController(); controller.current = abort; setBusy(true); setProposal(undefined);
    try {
      const saved = await onSave(); if (generation !== serial.current) return;
      const result = await host.duckingAnalysis(saved.id, saved.revision, valid.data, options, abort.signal);
      if (generation === serial.current) { measured.current = timeline; setProposal(result); }
    } catch (error) { if (generation === serial.current) onError(error instanceof Error ? error.message : String(error)); }
    finally { if (generation === serial.current) setBusy(false); }
  };
  const margin = (value: number | null) => value === null ? "No overlapping music" : `${value >= 0 ? "+" : ""}${value.toFixed(1)} dB`;
  return <section aria-label={uiT("Music ducking")}>
    <h3><EditorMessage text={"Music under voice"} /></h3>
    <p className={s.mutedHint}><EditorMessage text={"Measure the voice and music, then review music volume that lowers during speech and recovers in pauses."} /></p>
    {clips.length < 2 ? <p className={s.mutedHint}><EditorMessage text={"Add voice and music clips to compare their levels."} /></p> : <>
      {(["voiceClipIds", "musicClipIds"] as const).map(key => <label className={s.field} key={key}><span>{key === "voiceClipIds" ? uiT("Voice clips") : uiT("Music clips")}</span><select aria-label={key === "voiceClipIds" ? uiT("Voice clips") : uiT("Music clips")} multiple size={Math.min(4, clips.length)} value={selection[key]} onChange={e => setSelection(s => ({ ...s, [key]: Array.from(e.target.selectedOptions, option => option.value) }))}>{clips.map(c => <option key={c.id} value={c.id}>{c.name} · {c.start.toFixed(1)}s</option>)}</select></label>)}
      <p className={s.mutedHint}><EditorMessage text={"Ctrl/⌘ selects several clips. Choose different clips for voice and music."} /></p>
      <details><summary><EditorMessage text={"Balance & timing"} /></summary>{([
        ["targetMarginDb", "Voice above music (dB)", 3, 30, 1], ["maximumReductionDb", "Maximum reduction (dB)", 3, 48, 1], ["minimumReductionDb", "Minimum reduction (dB)", 0, 24, 1],
        ["thresholdDbfs", "Voice activity threshold (dBFS)", -70, -20, 1], ["attack", "Lower music before voice (seconds)", .02, 1, .02], ["hold", "Hold after voice (seconds)", 0, 2, .05], ["release", "Music recovery (seconds)", .04, 2, .05],
      ] as const).map(([key, label, min, max, step]) => <label className={s.field} key={key}><span>{<EditorMessage text={label} />}</span><input aria-label={uiT(label)} type="number" min={min} max={max} step={step} value={options[key]} onChange={e => { const parsed = duckingOptionsSchema.safeParse({ ...options, [key]: e.target.valueAsNumber }); if (parsed.success) setOptions(parsed.data); }} /></label>)}</details>
      <button className={s.secondaryButton} disabled={busy || readOnly || !valid.success} onClick={() => void analyze()}>{busy ? uiT("Measuring voice and music…") : uiT("Propose music ducking")}</button>
      {proposal ? <><p role="status">{proposal.applicable ? uiT("Listen and review the proposed music levels before applying.") : proposal.reason}</p>
        <p className={s.mutedHint}><EditorMessage text={"Voice above music during active voice:"} />{" "}{margin(proposal.comparison.marginDb)} → {margin(proposal.after.marginDb)}<EditorMessage text={". Measured RMS levels; listen to check clarity."} /></p>
        {!proposal.targetMet ? <p role="alert"><EditorMessage text={"The measured balance is below your target. Review voice volume or a greater maximum reduction."} /></p> : null}
        <button className={s.secondaryButton} onClick={() => onSeek(Math.max(0, (proposal.intervals[0]?.start || 0) - .5))}><EditorMessage text={"Review first voice interval"} /></button>
        <p className={s.mutedHint}><EditorMessage text={"Replaces automation on the selected music clips. Base volume and fades stay intact."} /></p>
        <button className={s.primaryButton} disabled={!proposal.applicable || readOnly} onClick={() => {
          if (current.current !== measured.current) { onError("The timeline changed. Measure the current mix again."); return; }
          try { onTimeline(applyEditorOperations(timeline, proposal.operations)); } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
        }}><EditorMessage text={"Apply music ducking"} /></button>
        <details><summary><EditorMessage text={"Measurement details"} /></summary>{proposal.warnings.map(w => <p className={s.mutedHint} key={w}>{w}</p>)}<p className={s.mutedHint}>{proposal.intervals.length}{" "}<EditorMessage text={"measured phrases ·"} />{" "}{proposal.operations.length}{" "}<EditorMessage text={"changed music clips."} /></p></details>
      </> : null}
      {selectedMusic.some(c => c.audioEnvelope) ? <><p className={s.mutedHint}><EditorMessage text={"Saved automation is active. Recalculate after changing voice timing or gain, or moving music."} /></p><button className={s.secondaryButton} disabled={readOnly || busy} onClick={() => {
        try { onTimeline(applyEditorOperations(timeline, selectedMusic.filter(c => c.audioEnvelope).map(c => ({ type: "set_audio_envelope", clipId: c.id, envelope: null })))); }
        catch (error) { onError(error instanceof Error ? error.message : String(error)); }
      }}><EditorMessage text={"Clear selected music automation"} /></button></> : null}
    </>}
  </section>;
}
