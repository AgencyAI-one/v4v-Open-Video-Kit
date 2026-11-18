"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useMemo, useRef, useState } from "react";
import { PRODUCT_HOOKS } from "../core/product-hooks.js";
import { planHookVariants, type HookVariantsInput } from "../core/hook-variants.js";
import type { RecipeCopyKey } from "../core/product-recipe.js";
import type { EditorMedia, Timeline } from "../core/schema.js";
import { useEditorHost } from "./host.js";
import s from "./hook-variants.module.css";

type Batch = { id: string; sourceProjectId: string; sourceRevision: number; openingSeconds: number; audio: string; variants: { hookId: string; title: string; projectId: string; revision: number }[] };
type Job = { export_id: string; project_id: string; status: string; stage: string; variants?: { hookId: string; downloadUrl: string; playbackUrl: string; posterUrl?: string }[]; error?: { message: string }; warning?: string };
const labels: Record<RecipeCopyKey, string> = { product: "Product name", audience: "Who it helps", problem: "The problem", action: "The action to show", benefit: "The benefit", proof: "Exact verified evidence", cta: "Call to action", before: "Before", after: "After", price: "Exact verified price" };

export function HookVariantsPanel({ timeline, media, projectId, revision, prepare }: {
  timeline: Timeline; media: EditorMedia[]; projectId: string | null; revision: number; prepare: () => Promise<{ id: string; revision: number }>;
}) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), [language, setLanguage] = useState<"en" | "uk">("en");
  const [ids, setIds] = useState(["pain-still", "demo-no-intro", "curiosity-detail"]), [values, setValues] = useState<Partial<Record<RecipeCopyKey, string>>>({});
  const [sources, setSources] = useState({ proof: "", price: "" }), [verified, setVerified] = useState({ proof: false, price: false });
  const [mediaId, setMediaId] = useState(""), [seconds, setSeconds] = useState("1.5"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(true);
  const [preview, setPreview] = useState<ReturnType<typeof planHookVariants> | null>(null), [batch, setBatch] = useState<Batch | null>(null), [job, setJob] = useState<Job | null>(null);
  const request = useRef<{ key: string; id: string }>(), alive = useRef(true);
  const key = projectId ? `v4v:hook-batch:${host.draftNamespace}:${projectId}` : "";
  const hooks = ids.map(id => PRODUCT_HOOKS.find(h => h.id === id)!);
  const keys = useMemo(() => [...new Set(hooks.flatMap(h => [...h.formula[language].matchAll(/\{\{([a-z]+)\}\}/g)].map(m => m[1] as RecipeCopyKey)))], [ids.join(","), language]);
  const input = (): HookVariantsInput => ({ language, openingSeconds: Number(seconds), values,
    facts: (["proof", "price"] as const).filter(k => keys.includes(k) && verified[k]).map(k => ({ key: k, value: values[k] || "", source: sources[k], verified: true })),
    variants: ids.map(hookId => ({ hookId, ...(mediaId ? { mediaAssetId: mediaId } : {}) })) });
  const invalidate = () => { setPreview(null); setError(""); request.current = undefined; };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    setPreview(null);
  }, [timeline, media]);
  useEffect(() => {
    if (!key) return;
    let active = true;
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null") as { batchId?: string; exportId?: string } | null;
      if (saved?.batchId) void host.request<Batch>(`/api/video-editor/${projectId}/hooks/${encodeURIComponent(saved.batchId)}`).then(value => { if (active) { setBatch(value); setEditing(false); } }).catch(() => undefined);
      if (saved?.exportId) void host.request<Job>(`/api/video-editor/${projectId}/render?exportId=${encodeURIComponent(saved.exportId)}`).then(value => { if (active) setJob(value); }).catch(() => undefined);
    } catch { /* Optional recovery does not block creating new variants. */ }
    return () => { active = false; };
  }, [key]);
  useEffect(() => {
    if (!job || !["queued", "rendering"].includes(job.status)) return;
    let active = true;
    const timer = setInterval(() => { void host.request<Job>(`/api/video-editor/${job.project_id}/render?exportId=${encodeURIComponent(job.export_id)}`).then(value => { if (active) setJob(value); }).catch(e => { if (active) setError(`${e.message} Reconnecting to the same export…`); }); }, 1500);
    return () => { active = false; clearInterval(timer); };
  }, [job?.export_id, job?.status]);
  const remember = (saved: Batch, exported?: Job) => { try { localStorage.setItem(`v4v:hook-batch:${host.draftNamespace}:${saved.sourceProjectId}`, JSON.stringify({ batchId: saved.id, exportId: exported?.export_id })); } catch { /* The server retains the batch and job. */ } };
  async function create() {
    setBusy(true); setError("");
    try {
      const saved = await prepare(), payload = input(), signature = JSON.stringify({ saved, payload });
      if (request.current?.key !== signature) request.current = { key: signature, id: crypto.randomUUID() };
      const result = await host.request<Batch>(`/api/video-editor/${saved.id}/hooks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: saved.revision, batchId: request.current.id, input: payload, dryRun: false }) });
      remember(result); if (alive.current) { setBatch(result); setJob(null); setEditing(false); }
    } catch (e) { if (alive.current) setError((e as Error).message); }
    finally { if (alive.current) setBusy(false); }
  }
  async function render() {
    if (!batch) return; setBusy(true); setError("");
    try {
      const result = await host.request<Job>(`/api/video-editor/${batch.sourceProjectId}/hooks/${batch.id}/export`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ retryFailed: Boolean(job && ["failed", "cancelled"].includes(job.status)) }) });
      remember(batch, result); if (alive.current) setJob(result);
    } catch (e) { if (alive.current) setError((e as Error).message); }
    finally { if (alive.current) setBusy(false); }
  }
  const running = job && ["queued", "rendering"].includes(job.status);
  return <section className={s.panel} aria-label={uiT("Three hook variants")}>
    <p><EditorMessage text={"Try three on-screen openings with the same body and audio. Each becomes an editable project. Rendering uses no credits."} /></p>
    {batch ? <button type="button" onClick={() => setEditing(!editing)}>{editing ? uiT("Show comparison") : uiT("Choose three more hooks")}</button> : null}
    {editing ? <fieldset disabled={busy || Boolean(running)}>
      <div className={s.fields}>
        <label><EditorMessage text={"Hook language"} /><select aria-label={uiT("Hook language")} value={language} onChange={e => { setLanguage(e.target.value as "en" | "uk"); invalidate(); }}><option value="en">{uiT("English")}</option><option value="uk"><EditorMessage text={"Українська"} /></option></select></label>
        <label><EditorMessage text={"Opening seconds"} /><input type="number" min=".5" max="3" step=".1" value={seconds} onChange={e => { setSeconds(e.target.value); invalidate(); }} /></label>
      </div>
      {ids.map((id, index) => <label key={index}><EditorMessage text={"Hook"} />{" "}{index + 1}<select aria-label={uiT("Hook {p0}", {p0: String(index + 1)})} value={id} onChange={e => { setIds(ids.map((v, i) => i === index ? e.target.value : v)); invalidate(); }}>{PRODUCT_HOOKS.map(h => <option key={h.id} value={h.id}>{h.name[language]}</option>)}</select></label>)}
      <label><EditorMessage text={"Product image or video"} /><select aria-label={uiT("Product image or video")} value={mediaId} onChange={e => { setMediaId(e.target.value); invalidate(); }}><option value="">{uiT("Choose your media")}</option>{media.filter(m => m.kind !== "audio").map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <div className={s.fields}>{keys.map(k => <label key={k}>{labels[k]}<input maxLength={300} value={values[k] || ""} onChange={e => { setValues({ ...values, [k]: e.target.value }); if (k === "proof" || k === "price") setVerified({ ...verified, [k]: false }); invalidate(); }} /></label>)}</div>
      {(["proof", "price"] as const).filter(k => keys.includes(k)).map(k => <div key={k}><label><EditorMessage text={"Source for"} />{" "}{k}<input value={sources[k]} onChange={e => { setSources({ ...sources, [k]: e.target.value }); setVerified({ ...verified, [k]: false }); invalidate(); }} /></label><label className={s.check}><input type="checkbox" checked={verified[k]} onChange={e => { setVerified({ ...verified, [k]: e.target.checked }); invalidate(); }} /><EditorMessage text={"I checked this exact"} />{" "}{k}{" "}<EditorMessage text={"against the source."} /></label></div>)}
      <button type="button" onClick={() => { try { setPreview(planHookVariants(timeline, input(), media)); setError(""); } catch (e) { setError((e as Error).message); } }}><EditorMessage text={"Review three openings"} /></button>
      {preview ? <div className={s.preview}><ol>{preview.variants.map(v => <li key={v.hookId}>{v.title}</li>)}</ol><p>{preview.audio}</p><button type="button" onClick={() => void create()}><EditorMessage text={"Create three editable versions"} /></button></div> : null}
    </fieldset> : null}
    {batch ? <div className={s.results}>
      <p><EditorMessage text={"Saved from revision"} />{" "}{batch.sourceRevision} · {batch.openingSeconds}<EditorMessage text={"s openings. Later edits to these projects are exported separately."} /></p>
      {batch.sourceRevision !== revision ? <p><EditorMessage text={"The source project now has a different revision. This batch keeps its saved version."} /></p> : null}
      <div className={s.comparison}>{batch.variants.map(v => { const rendered = job?.status === "completed" ? job.variants?.find(item => item.hookId === v.hookId) : undefined; return <article key={v.projectId}><h3>{v.title}</h3>{rendered ? <video src={rendered.playbackUrl} poster={rendered.posterUrl} controls preload="metadata" playsInline aria-label={uiT("Preview {p0}", {p0: String(v.title)})} /> : null}<a href={host.projectUrl(v.projectId)}><EditorMessage text={"Open editable version"} /></a>{rendered ? <a href={rendered.downloadUrl} download><EditorMessage text={"Download MP4"} /></a> : null}</article>; })}</div>
      {running ? <p role="status"><EditorMessage text={"Rendering three versions… You can close this dialog and return to the same job."} /></p> : <button type="button" disabled={busy} onClick={() => void render()}>{job?.status === "failed" ? uiT("Retry export") : job?.status === "completed" ? uiT("Recover exports") : uiT("Render all three · free")}</button>}
    </div> : null}
    {busy ? <p role="status"><EditorMessage text={"Saving…"} /></p> : null}
    {error || job?.error ? <p role="alert">{uiT(error || job?.error?.message)}</p> : null}
    {job?.warning ? <p role="status">{job.warning}</p> : null}
  </section>;
}
