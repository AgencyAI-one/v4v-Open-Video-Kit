"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import type { Timeline } from "../core/schema.js";
import { applyEditorOperations } from "../core/operations.js";
import type { TextLayoutReport } from "../core/layout.js";
import { SAFE_AREA_PROFILES, safeAreaProfileSchema, resolveSafeArea, type SafeAreaProfileBinding } from "../core/safe-area.js";
import { inspectTextLayout, proposeTextFit, proposeSceneLayout } from "../renderer/text-layout.js";
import s from "./editor.module.css";
import c from "./creative.module.css";

export type TextGuideControls = { guides: boolean; onGuides: (show: boolean) => void; onSeek: (time: number) => void };
export function TextLayoutPanel({ timeline, selectedId, onTimeline, onSelect, onError, guides, onGuides, onSeek }: TextGuideControls & { timeline: Timeline; selectedId?: string; onTimeline: (timeline: Timeline) => unknown; onSelect: (id: string) => void; onError: (message: string) => void }) {
  const uiT = useEditorTranslator();

  const [report, setReport] = useState<TextLayoutReport>(), [proposal, setProposal] = useState<Awaited<ReturnType<typeof proposeTextFit>>>(), [busy, setBusy] = useState(false);
  const [sceneProposal, setSceneProposal] = useState<Awaited<ReturnType<typeof proposeSceneLayout>>>();
  const profile = resolveSafeArea(timeline), safeArea = profile.safeArea, minimum = profile.minFontSize;
  const saveProfile = (binding: SafeAreaProfileBinding | null) => {
    try { onTimeline(applyEditorOperations(timeline, [{ type: "set_safe_area_profile", profile: binding }])); }
    catch (error) { onError(error instanceof Error ? error.message : String(error)); }
  };
  const custom = (changes: Partial<Extract<SafeAreaProfileBinding, { id: "custom" }>> = {}) => saveProfile(safeAreaProfileSchema.parse({ id: "custom", version: 1, name: profile.id === "custom" ? profile.name : "My destination", destination: profile.destination, reference: profile.reference, safeArea, minFontSize: minimum, ...changes }));
  const generation = useRef(0), abort = useRef<AbortController>(), current = useRef(timeline); current.current = timeline;
  useEffect(() => { generation.current++; abort.current?.abort(); setReport(undefined); setProposal(undefined); setSceneProposal(undefined); setBusy(false); }, [timeline]);
  useEffect(() => { generation.current++; abort.current?.abort(); setProposal(undefined); setSceneProposal(undefined); setBusy(false); }, [selectedId]);
  useEffect(() => () => { generation.current++; abort.current?.abort(); }, []);
  const run = async (mode: "inspect" | "text" | "scene" = "inspect") => {
    const serial = ++generation.current; abort.current?.abort(); const controller = new AbortController(); abort.current = controller; setBusy(true); setProposal(undefined); setSceneProposal(undefined);
    try {
      if (mode === "scene" && selectedId) { const next = await proposeSceneLayout(timeline, selectedId, controller.signal); if (serial === generation.current) { setSceneProposal(next); setReport(next.report); } }
      else if (mode === "text" && selectedId) { const next = await proposeTextFit(timeline, selectedId, {}, controller.signal); if (serial === generation.current) setProposal(next); }
      else { const next = await inspectTextLayout(timeline, {}, controller.signal); if (serial === generation.current) setReport(next); }
    } catch (error) { if (serial === generation.current) onError(error instanceof Error ? error.message : String(error)); }
    finally { if (serial === generation.current) setBusy(false); }
  };
  const selected = timeline.clips.find(clip => clip.id === selectedId);
  return <section className={c.section} aria-label={uiT("Text layout review")}>
    <h3><EditorMessage text={"Text & safe areas"} /></h3>
    <p className={s.mutedHint}><EditorMessage text={"Measure titles, captions and scene text with their actual fonts. Review text inside footage on the rendered frames."} /></p>
    <label className={s.checkField}><input type="checkbox" checked={guides} onChange={e => onGuides(e.target.checked)} /><EditorMessage text={"Show safe-area guides"} /></label>
    <label className={s.field}><span><EditorMessage text={"Safe-area profile"} /></span><select aria-label={uiT("Safe-area profile")} value={timeline.safeAreaProfile?.id || "legacy"} onChange={e => {
      if (e.target.value === "legacy") saveProfile(null);
      else if (e.target.value === "custom") custom({ reference: { width: timeline.width, height: timeline.height } });
      else saveProfile(safeAreaProfileSchema.parse({ id: e.target.value, version: 1 }));
    }}><option value="legacy">{uiT("Default editorial margins")}</option>{SAFE_AREA_PROFILES.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="custom">{uiT("Custom destination")}</option></select></label>
    <p className={s.mutedHint}>{profile.destination} · {profile.reference.width} × {profile.reference.height}{" "}<EditorMessage text={"· guide v"} />{profile.version}<EditorMessage text={". Saved with the project; guide changes do not move clips."} /></p>
    {!profile.aspectMatches ? <p role="alert"><EditorMessage text={"This guide uses a different aspect ratio. Select a matching profile or define a custom destination."} /></p> : null}
    {profile.id === "custom" ? <div key={`${profile.name}:${profile.destination}:${profile.reference.width}:${profile.reference.height}`}>
      <label className={s.field}><span><EditorMessage text={"Guide name"} /></span><input defaultValue={profile.name} maxLength={100} onBlur={e => { if (e.target.value.trim() && e.target.value.trim() !== profile.name) custom({ name: e.target.value.trim() }); }} /></label>
      <label className={s.field}><span><EditorMessage text={"Destination"} /></span><input defaultValue={profile.destination} maxLength={100} onBlur={e => { if (e.target.value.trim() && e.target.value.trim() !== profile.destination) custom({ destination: e.target.value.trim() }); }} /></label>
      <div className={c.marginFields}>{(["width", "height"] as const).map(axis => <label className={s.field} key={axis}><span><EditorMessage text={"Reference"} />{" "}{axis}</span><input type="number" min={128} max={7680} defaultValue={profile.reference[axis]} onBlur={e => { const n = e.target.valueAsNumber; if (Number.isInteger(n) && n >= 128 && n <= 7680 && n !== profile.reference[axis]) custom({ reference: { ...profile.reference, [axis]: n } }); }} /></label>)}</div>
    </div> : null}
    <details><summary><EditorMessage text={"Editorial margins & minimum size"} /></summary>
      <p className={s.mutedHint}><EditorMessage text={"These are editable guides. Adjust them for the overlays at your destination."} /></p>
      <div className={c.marginFields}>{(["left", "right", "top", "bottom"] as const).map(edge => <label className={s.field} key={edge}><span>{edge[0].toUpperCase() + edge.slice(1)}{" "}<EditorMessage text={"margin %"} /></span><input type="number" min={0} max={45} step={1} value={Math.round(safeArea[edge] * 10000) / 100} onChange={e => { const value = e.target.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 45) custom({ safeArea: { ...safeArea, [edge]: value / 100 } }); }} /></label>)}</div>
      <label className={s.field}><span><EditorMessage text={"Minimum size at 1080 short edge"} /></span><input type="number" min={12} max={120} value={minimum} onChange={e => { const n = e.target.valueAsNumber; if (n >= 12 && n <= 120) custom({ minFontSize: n }); }} /></label>
    </details>
    <button className={s.primaryButton} disabled={busy} onClick={() => void run()}>{busy ? uiT("Measuring…") : uiT("Measure text layout")}</button>
    {report ? <><p role="status" className={s.mutedHint}>{report.coverage.sampledFrames}{" "}<EditorMessage text={"sampled frames ·"} />{" "}{report.clips.length}{" "}<EditorMessage text={"clips"} />{report.coverage.limited ? uiT(" · sample limit reached") : ""}. {report.needsReview ? uiT("Review the findings below.") : uiT("No issues found in measured text.")}</p><ul className={c.issues}>{report.issues.map((issue, i) => <li key={i}><strong>{issue.severity}</strong><span>{issue.message}{issue.value !== undefined ? ` (${issue.value.toFixed(2)})` : ""}</span>{issue.clipId ? <button onClick={() => { onSelect(issue.clipId!); if (issue.time !== undefined) onSeek(issue.time); }}><EditorMessage text={"View"} />{" "}{issue.time !== undefined ? `${issue.time.toFixed(2)}s` : uiT("clip")}</button> : null}</li>)}</ul><details><summary><EditorMessage text={"Measurement scope"} /></summary>{report.limitations.map(limit => <p className={s.mutedHint} key={limit}>{limit}</p>)}</details></> : null}
    {selected?.kind === "text" ? <><button className={s.secondaryButton} disabled={busy || timeline.tracks.find(t => t.id === selected.trackId)?.locked} onClick={() => void run("text")}><EditorMessage text={"Propose text fit"} /></button><p className={s.mutedHint}><EditorMessage text={"Reviews a smaller font for the selected static text. Words and timing stay editable."} /></p></> : null}
    {selected?.motion ? <><button className={s.secondaryButton} disabled={busy || timeline.tracks.find(t => t.id === selected.trackId)?.locked} onClick={() => void run("scene")}><EditorMessage text={"Propose scene layout"} /></button><p className={s.mutedHint}><EditorMessage text={"Reflow scene content inside the saved guide and set a readable minimum. Words, media and timing stay intact."} /></p></> : null}
    {sceneProposal ? <div role="status"><p>{!sceneProposal.applicable ? uiT("The scene still has clipping or readability problems. Review the findings and adjust its content or geometry before applying.") : sceneProposal.changed ? uiT("The proposed content area passes the sampled geometry checks. Apply it, then review the actual scene and the complete timeline.") : uiT("This scene already uses the proposed content area.")}</p>{sceneProposal.applicable && sceneProposal.changed ? <button className={s.primaryButton} onClick={() => {
      if (current.current !== timeline) { onError("The timeline changed. Request a fresh proposal."); return; }
      try { onTimeline(applyEditorOperations(timeline, sceneProposal.operations)); } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
    }}><EditorMessage text={"Apply scene layout"} /></button> : null}</div> : null}
    {selected?.motion?.layout ? <button className={s.secondaryButton} disabled={busy || timeline.tracks.find(t => t.id === selected.trackId)?.locked} onClick={() => {
      try { onTimeline(applyEditorOperations(timeline, [{ type: "set_scene_layout", clipId: selected.id, layout: null }])); } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
    }}><EditorMessage text={"Restore original scene layout"} /></button> : null}
    {proposal ? <div role="status"><p>{proposal.changed ? uiT("{p0} → {p1} px. Review and apply this size as one undoable edit.", {p0: String(proposal.originalSize.toFixed(1)), p1: String(proposal.proposedSize.toFixed(1))}) : uiT("The selected text already fits.")}</p>{proposal.changed ? <button className={s.primaryButton} onClick={() => {
      if (current.current !== timeline) { onError("The timeline changed. Request a fresh proposal."); return; }
      try { onTimeline(applyEditorOperations(timeline, proposal.operations)); } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
    }}><EditorMessage text={"Apply proposed size"} /></button> : null}</div> : null}
  </section>;
}
