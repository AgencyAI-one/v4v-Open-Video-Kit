"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useState } from "react";
import { useEditorHost } from "./host.js";
import type { EditorMedia } from "../core/schema.js";
import s from "./editor.module.css";
type Run = { id: string; model?: string; status: string; error?: { message: string }; result?: { duration: number; warnings: string[] } };
export function VoicePanel({ onUse }: { onUse: (media: EditorMedia) => void }) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), [text, setText] = useState(""), [run, setRun] = useState<Run>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const voices = host.localSpeech?.voices ?? (host.localSpeech?.voice ? [{ model: "piper-lada-uk", name: "Lada · Ukrainian · compact", language: "uk" as const }] : []);
  const [model, setModel] = useState(voices.find(v => v.model === "piper-tetiana-uk")?.model || voices[0]?.model || "");
  const selected = voices.find(v => v.model === model) || voices[0];
  const key = `speech:${host.draftNamespace}`, active = Boolean(run && ["queued", "running"].includes(run.status));
  useEffect(() => { const id = localStorage.getItem(key); if (id) void host.request<Run>(`/api/kit/speech/${encodeURIComponent(id)}`).then(setRun).catch(() => localStorage.removeItem(key)); }, [key, host.request]);
  useEffect(() => {
    if (!run || !active) return;
    let ended = false;
    const timer = setInterval(() => { void host.request<Run>(`/api/kit/speech/${encodeURIComponent(run.id)}`).then(value => { if (!ended) setRun(value); }).catch(e => { if (!ended) { if (e.status === 404) setRun({ id: run.id, status: "failed", error: { message: "The server has no saved operation. You can start a new take." } }); else setError(`${e.message} The saved job can be recovered after reconnecting.`); } }); }, 5000);
    return () => { ended = true; clearInterval(timer); };
  }, [run?.id, active, host.request]);
  return <details className={s.capturePanel}><summary><EditorMessage text={"Local voiceover"} /></summary>
    <p className={s.mutedHint}><EditorMessage text={"Choose a voice, listen, then add it to your timeline. Review pronunciation, names and numbers."} /></p>
    {!host.localSpeech?.voice || !selected ? <p className={s.mutedHint}><EditorMessage text={"The optional voice model is not ready. Use"} />{" "}<code>v4v speech guide</code>{" "}<EditorMessage text={"for installation, or upload your own recording."} /></p> : <>
      <label className={s.field}><span><EditorMessage text={"Voice"} /></span><select aria-label={uiT("Voice")} value={selected.model} disabled={busy || active} onChange={e => setModel(e.target.value)}>{voices.map(voice => <option key={voice.model} value={voice.model}>{voice.name}</option>)}</select></label>
      <label className={s.field}><span><EditorMessage text={"Voiceover script ·"} />{" "}{selected.language === "uk" ? uiT("Ukrainian") : uiT("English")}</span><textarea rows={5} maxLength={3000} value={text} onChange={e => setText(e.target.value)} disabled={busy || active} /></label>
      <button type="button" className={s.uploadButton} disabled={busy || active || !text.trim()} onClick={() => {
        setBusy(true); setError(""); const id = crypto.randomUUID(); localStorage.setItem(key, id);
        void host.request<Run>("/api/kit/speech", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation_id: id, language: selected.language, model: selected.model, text }) }).then(setRun).catch(e => { setRun({ id, status: "queued" }); setError(`${e.message} Checking the saved operation before another synthesis.`); }).finally(() => setBusy(false));
      }}>{active ? uiT("Creating voice…") : uiT("Create voice · local")}</button>
    </>}
    {active ? <button type="button" onClick={() => { void host.request<Run>(`/api/kit/speech/${run!.id}`, { method: "DELETE" }).then(setRun).catch(e => setError(e.message)); }}><EditorMessage text={"Cancel voice"} /></button> : null}
    {run?.status === "completed" ? <><audio controls preload="metadata" src={`/api/kit/speech/${run.id}/audio`} style={{ width: "100%" }} /><p className={s.mutedHint}>{voices.find(v => v.model === run.model)?.name || "Saved voice"} · {run.result?.duration.toFixed(1)}{" "}<EditorMessage text={"seconds."} />{" "}{run.result?.warnings.length ? uiT("The voice adapter reported pronunciation limitations. Listen before using this take.") : uiT("Listen before using this take.")}</p><button type="button" className={s.uploadButton} disabled={busy} onClick={() => { setBusy(true); void host.request<{ media: EditorMedia }>(`/api/kit/speech/${run.id}/import`, { method: "POST" }).then(value => onUse(value.media)).catch(e => setError(e.message)).finally(() => setBusy(false)); }}><EditorMessage text={"Add voice to timeline"} /></button></> : null}
    {run?.status === "failed" || run?.status === "cancelled" ? <p role="status" className={s.mutedHint}>{run.error?.message || "Voice cancelled."}{" "}<EditorMessage text={"You can start a new take."} /></p> : null}
    {error ? <p role="alert" className={s.mutedHint}>{<EditorMessage text={error} />}</p> : null}
  </details>;
}
