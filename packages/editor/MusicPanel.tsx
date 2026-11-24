"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useRef, useState } from "react";
import { MUSIC_TRACKS } from "../core/music.js";
import type { EditorProject, Timeline } from "../core/schema.js";
import { useEditorHost } from "./host.js";
import s from "./editor.module.css";

export function MusicPanel({ timeline, readOnly, onSave, onProject, onError }: {
  timeline: Timeline; readOnly: boolean; onSave: () => Promise<{ id: string; revision: number }>;
  onProject: (project: EditorProject, saved: { id: string; revision: number }) => Promise<void>; onError: (message: string) => void;
}) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), [musicId, setMusicId] = useState(MUSIC_TRACKS[0].id), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const current = useRef(timeline); current.current = timeline;
  const music = MUSIC_TRACKS.find(m => m.id === musicId)!, track = timeline.tracks.find(t => t.id === "music" && t.kind === "audio" && !t.locked && !t.hidden && !t.muted);
  if (!host.musicLibrary) return null;
  async function add() {
    setBusy(true); setMessage(""); const before = current.current;
    try {
      const saved = await onSave();
      if (before !== current.current) throw new Error("The montage changed. Review it before adding music.");
      const result = await host.request<{ project: EditorProject }>(`/api/video-editor/${encodeURIComponent(saved.id)}/music`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: saved.revision, musicId, dryRun: false }) });
      await onProject(result.project, saved); setMessage("Music added. Choose the voice and music below to measure their balance.");
    } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  return <section aria-label={uiT("Included music")}>
    <h3><EditorMessage text={"Included music"} /></h3>
    <p className={s.mutedHint}><EditorMessage text={"Original instrumental tracks. Free to use under Apache-2.0."} /></p>
    <label className={s.field}><span><EditorMessage text={"Track"} /></span><select aria-label={uiT("Included music track")} value={musicId} disabled={busy} onChange={e => { setMusicId(e.target.value as typeof musicId); setMessage(""); }}>{MUSIC_TRACKS.map(m => <option key={m.id} value={m.id}>{m.name.en} · {m.bpm}{uiT("BPM")}</option>)}</select></label>
    <audio aria-label={uiT("Music preview")} key={music.id} controls preload="metadata" src={host.creativeAssetUrl(music.file)} style={{ width: "100%" }} />
    <p className={s.mutedHint}>{music.energy} · {Math.floor(music.duration)}{" "}<EditorMessage text={"seconds. Added from the start at 25% volume, up to the end of the film or track."} /></p>
    <button className={s.secondaryButton} disabled={readOnly || busy || !track} onClick={() => void add()}>{busy ? uiT("Adding music…") : uiT("Add music · Free")}</button>
    {!track ? <p className={s.mutedHint}><EditorMessage text={"Unlock and unmute the Music layer first."} /></p> : null}
    {message ? <p role="status">{uiT(message)}</p> : null}
    <p className={s.mutedHint}><a href={host.creativeAssetUrl(`music/${music.id}/LICENSE.txt`)} target="_blank" rel="noreferrer"><EditorMessage text={"Track license"} /></a></p>
  </section>;
}
