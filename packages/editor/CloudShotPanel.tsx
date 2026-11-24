"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import { useEditorHost } from "./host.js";
import { CloudFields, cloudDefaults, type CloudModel } from "./cloud-fields.js";
import type { EditorProject, Timeline } from "../core/schema.js";
import type { GenerationRequest, ShotSubmission } from "../cloud/schema.js";
import { cloudCredits, cloudOperationId, shotSubmissionSchema } from "../cloud/schema.js";
import s from "./editor.module.css";

export type SavedCloudProject = { id: string; revision: number };
type Budget = { budget_id: string; name: string; max_credits: number; credits_available: number; credits_committed: number; credits_used: number; closed: boolean };
type Quote = { credits_estimated: number; budget_supported: boolean; quote_token?: string; expires_at?: string };
type Receipt = { operationId: string; clipId: string; status: string; taskId?: string; error?: { message: string }; creditsUsed?: number; maxCredits: number; approvedModel?: string; approvedPrompt?: string; results?: Array<{ fileId: string; type: string }>; resolved?: { assetId: string } };
type Props = {
  projectId: string | null; timeline: Timeline;
  onCreate: () => Promise<string>;
  onSave: () => Promise<SavedCloudProject>;
  onSaveShot: (clipId: string, prompt: string, model: string, failedTaskId?: string) => Promise<SavedCloudProject>;
  onUpdated: (project: EditorProject, base: SavedCloudProject) => Promise<void>;
};
export function CloudShotPanel({ projectId, timeline, onCreate, onSave, onSaveShot, onUpdated }: Props) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), baseUrl = host.cloudGeneration!.apiBase;
  const [models, setModels] = useState<CloudModel[]>([]), [modelId, setModelId] = useState("");
  const [clipId, setClipId] = useState(""), [prompt, setPrompt] = useState("");
  const [input, setInput] = useState<Record<string, unknown>>({}), [parameters, setParameters] = useState<Record<string, unknown>>({});
  const [quote, setQuote] = useState<{ value: Quote; request: GenerationRequest; clipId: string }>();
  const [budget, setBudget] = useState<Budget>(), [budgetId, setBudgetId] = useState(""), [limit, setLimit] = useState("20");
  const [budgetIntent, setBudgetIntent] = useState<{ name: string; max_credits: number; operation_id: string }>();
  const [intent, setIntent] = useState<ShotSubmission>(), [receipts, setReceipts] = useState<Receipt[]>([]);
  const [balance, setBalance] = useState<number>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null), mounted = useRef(true);
  const key = `cloud:${host.draftNamespace}:${projectId || "new"}`;
  const shots = timeline.clips.filter(clip => clip.kind === "shot" && clip.shot), shot = shots.find(clip => clip.id === clipId);
  const receipt = receipts.find(value => value.clipId === clipId), active = receipt && ["submitting", "queued", "processing"].includes(receipt.status);
  const model = models.find(value => value.id === modelId);
  const request = <T,>(route: string, body?: unknown) => host.request<T>(`${baseUrl}/${route}`, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const remember = (name: string, value: unknown) => { if (value === undefined) localStorage.removeItem(`${key}:${name}`); else localStorage.setItem(`${key}:${name}`, JSON.stringify(value)); };
  const updateReceipt = (value: Receipt) => setReceipts(old => [...old.filter(item => item.clipId !== value.clipId), value]);
  const run = (action: () => Promise<void>) => { setBusy(true); setError(""); void action().catch(e => { if (mounted.current) setError(e instanceof Error ? e.message : String(e)); }).finally(() => { if (mounted.current) setBusy(false); }); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let ended = false;
    void Promise.all([request<{ models: CloudModel[] }>("models"), request<{ credits: number }>("balance")]).then(([catalog, funds]) => {
      if (ended) return;
      setModels(catalog.models.filter(item => item.enabled && ["image", "video"].includes(item.type) && item.input_schema?.prompt)); setBalance(funds.credits);
    }).catch(e => { if (!ended) setError(e.message); });
    try {
      const storedBudget = localStorage.getItem(`${key}:budget`), pendingBudget = localStorage.getItem(`${key}:budget-intent`), pending = localStorage.getItem(`${key}:submission`);
      if (storedBudget) { const id = JSON.parse(storedBudget); setBudgetId(id); void request<Budget>(`budgets/${encodeURIComponent(id)}`).then(value => { if (!ended) setBudget(value); }).catch(e => { if (!ended) setError(e.message); }); }
      if (pendingBudget) { const value = JSON.parse(pendingBudget); if (typeof value.name !== "string" || !value.name.trim()) throw new Error("Invalid budget name"); cloudCredits.parse(value.max_credits); cloudOperationId.parse(value.operation_id); setBudgetIntent(value); setLimit(String(value.max_credits)); }
      if (pending) { const value = shotSubmissionSchema.parse(JSON.parse(pending)); if (value.project_id !== projectId) throw new Error("Wrong project"); setIntent(value); }
    } catch { setError("Saved Cloud recovery details could not be read. Inspect the recorded shot receipt before starting another take."); }
    if (projectId) void request<{ attempts: Receipt[] }>(`shots?project=${encodeURIComponent(projectId)}`).then(value => { if (!ended) setReceipts(value.attempts); }).catch(e => { if (!ended) setError(e.message); });
    return () => { ended = true; };
  }, [key]);
  useEffect(() => { if (!shots.some(clip => clip.id === clipId)) setClipId(shots[0]?.id || ""); }, [timeline.clips, clipId]);
  useEffect(() => { setPrompt(shot?.shot?.prompt || ""); setModelId(shot?.shot?.model || ""); setQuote(undefined); }, [shot?.id, shot?.shot?.prompt, shot?.shot?.model]);
  useEffect(() => { setInput(model ? cloudDefaults(model.input_schema) : {}); setParameters(model ? cloudDefaults(model.parameters_schema) : {}); setQuote(undefined); }, [model?.id]);
  useEffect(() => {
    if (!receipt || !["queued", "processing"].includes(receipt.status)) return;
    let ended = false;
    const timer = setTimeout(() => { void request<Receipt>(`shots/${receipt.operationId}?refresh=1`).then(value => { if (!ended) updateReceipt(value); }).catch(e => { if (!ended) setError(`${e.message} The saved attempt is preserved.`); }); }, 5000);
    return () => { ended = true; clearTimeout(timer); };
  }, [receipt]);
  useEffect(() => {
    if (!receipt || receipt.status === "submitting") return;
    let ended = false;
    void Promise.all([request<{ credits: number }>("balance"), budget ? request<Budget>(`budgets/${budget.budget_id}`) : undefined]).then(([funds, ceiling]) => {
      if (ended) return;
      setBalance(funds.credits); if (ceiling) setBudget(ceiling);
    }).catch(e => { if (!ended) setError(`The take is recorded; its latest balance could not be read: ${e.message}`); });
    return () => { ended = true; };
  }, [receipt?.operationId, receipt?.status, budget?.budget_id, budget?.closed]);
  const refreshProject = async (saved: SavedCloudProject) => onUpdated(await host.request<EditorProject>(`/api/video-editor/${saved.id}`), saved);
  const submit = async (submission: ShotSubmission, recover: boolean) => {
    const saved = await onSave();
    try { const value = recover && receipt ? await request<Receipt>(`shots/${submission.operation_id}/retry`, {}) : await request<Receipt>("shots", submission); updateReceipt(value); await refreshProject(saved); }
    catch (e) {
      try { updateReceipt(await request<Receipt>(`shots/${submission.operation_id}`)); } catch { /* Keep the exact original intent even if no receipt is readable yet. */ }
      throw e;
    }
  };
  const loadBudget = async (id: string) => { const value = await request<Budget>(`budgets/${encodeURIComponent(id)}`); remember("budget", value.budget_id); setBudget(value); setBudgetId(value.budget_id); };
  const quoteValid = quote && quote.clipId === clipId && quote.value.budget_supported && quote.value.quote_token && Date.parse(quote.value.expires_at || "") > Date.now();
  const unresolvedIntent = intent?.clip_id === clipId && (!receipt || receipt.status === "submitting");
  const attemptLimit = quote ? Math.max(.01, quote.value.credits_estimated) : 0;
  return <section>
    <div className={s.panelHeading}><h2><EditorMessage text={"Create a Cloud shot"} /></h2></div>
    <p className={s.panelIntro}><EditorMessage text={"Save your scene, review its price and choose a credit ceiling. Existing media remains editable offline."} /></p>
    {balance !== undefined ? <p className={s.mutedHint}><EditorMessage text={"Account balance:"} />{" "}{balance}{" "}<EditorMessage text={"credits"} /></p> : null}
    <button className={s.secondaryButton} disabled={busy} onClick={() => run(async () => { setClipId(await onCreate()); })}><EditorMessage text={"Add a planned shot"} /></button>
    {shots.length ? <label className={s.field}><span><EditorMessage text={"Planned scene"} /></span><select aria-label={uiT("Planned scene")} value={clipId} disabled={busy} onChange={e => setClipId(e.target.value)}>{shots.map(clip => <option key={clip.id} value={clip.id}>{clip.name || clip.id} · {clip.shot!.status}</option>)}</select></label> : <p className={s.mutedHint}><EditorMessage text={"Add a shot to describe the image or footage you need."} /></p>}
    {shot ? <form ref={form} onInvalidCapture={event => {
      let parent = (event.target as HTMLElement).parentElement;
      while (parent && parent !== form.current) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement; }
    }} onSubmit={event => {
      event.preventDefault(); if (!model || active || unresolvedIntent) return;
      run(async () => {
        await onSaveShot(clipId, prompt, model.id, receipt && ["failed", "cancelled"].includes(receipt.status) ? receipt.taskId : undefined);
        const exact: GenerationRequest = { source: "lab", model: model.id, input: { ...input, prompt }, parameters };
        const value = await request<Quote>("quote", exact); setQuote({ value, request: exact, clipId });
      });
    }}>
      <label className={s.field}><span><EditorMessage text={"Scene prompt"} /></span><textarea aria-label={uiT("Scene prompt")} rows={4} required maxLength={10000} value={prompt} disabled={busy || Boolean(active) || Boolean(unresolvedIntent) || shot.shot?.status === "completed"} onChange={e => { setPrompt(e.target.value); setQuote(undefined); }} /></label>
      <label className={s.field}><span><EditorMessage text={"Cloud model"} /></span><select aria-label={uiT("Cloud model")} required value={modelId} disabled={busy || Boolean(active) || Boolean(unresolvedIntent)} onChange={e => setModelId(e.target.value)}><option value="">{uiT("Choose an enabled model")}</option>{models.map(value => <option key={value.id} value={value.id}>{value.name || value.id} · {value.type}</option>)}</select></label>
      {model ? <details><summary><EditorMessage text={"Model settings and references"} /></summary><CloudFields key={`${model.id}-input`} fields={model.input_schema} values={input} allValues={{ ...input, ...parameters }} disabled={busy || Boolean(active) || Boolean(unresolvedIntent)} onChange={(key, value) => { setInput(old => ({ ...old, [key]: value })); setQuote(undefined); }} /><CloudFields key={`${model.id}-parameters`} fields={model.parameters_schema} values={parameters} allValues={{ ...input, ...parameters }} disabled={busy || Boolean(active) || Boolean(unresolvedIntent)} onChange={(key, value) => { setParameters(old => ({ ...old, [key]: value })); setQuote(undefined); }} /></details> : null}
      <button type="submit" className={s.secondaryButton} disabled={busy || !model || Boolean(active) || Boolean(unresolvedIntent) || shot.shot?.status === "completed"}><EditorMessage text={"Save scene and estimate · no charge"} /></button>
    </form> : null}
    {quote ? <p role="status" className={s.mutedHint}>{quote.value.budget_supported ? uiT("Estimated {p0} credits. This take's charge ceiling is {p1} credits.", {p0: String(quote.value.credits_estimated), p1: String(attemptLimit)}) : uiT("This model does not support a hard credit ceiling. Choose another model.")}</p> : null}
    <details className={s.capturePanel} open={Boolean(quote) && !budget}>
      <summary><EditorMessage text={"Generation budget"} /></summary>
      {budget ? <><p className={s.mutedHint}>{budget.name}: {budget.credits_used}{" "}<EditorMessage text={"used,"} />{" "}{budget.credits_committed}{" "}<EditorMessage text={"committed,"} />{" "}{budget.credits_available}{" "}<EditorMessage text={"available of"} />{" "}{budget.max_credits}{" "}<EditorMessage text={"credits."} />{" "}{budget.closed ? uiT("Closed.") : uiT("Open.")}</p><button disabled={busy} onClick={() => run(() => loadBudget(budget.budget_id))}><EditorMessage text={"Refresh budget"} /></button>{!budget.closed ? <button disabled={busy} onClick={() => run(async () => { setBudget(await request<Budget>(`budgets/${budget.budget_id}/close`, {})); })}><EditorMessage text={"Close to new charges"} /></button> : null}</> : null}
      <label className={s.field}><span><EditorMessage text={"Total credit ceiling"} /></span><input aria-label={uiT("Total credit ceiling")} type="number" min="0.01" max="1000000" step="0.01" value={limit} disabled={busy || Boolean(budgetIntent)} onChange={e => setLimit(e.target.value)} /></label>
      <button disabled={busy || !projectId || Boolean(budget && !budget.closed)} onClick={() => run(async () => {
        await onSave(); const exact = budgetIntent || { name: timeline.title, max_credits: cloudCredits.parse(Number(limit)), operation_id: crypto.randomUUID() };
        remember("budget-intent", exact); setBudgetIntent(exact);
        const value = await request<Budget>("budgets", exact); remember("budget", value.budget_id); setBudget(value); setBudgetId(value.budget_id); remember("budget-intent", undefined); setBudgetIntent(undefined);
      })}>{budgetIntent ? uiT("Recover this budget") : uiT("Set credit ceiling · no charge")}</button>
      {!projectId ? <p className={s.mutedHint}><EditorMessage text={"Save a planned scene before setting its budget."} /></p> : null}
      <label className={s.field}><span><EditorMessage text={"Use an existing budget ID"} /></span><input aria-label={uiT("Use an existing budget ID")} value={budgetId} disabled={busy} onChange={e => setBudgetId(e.target.value)} /></label><button disabled={busy || !budgetId} onClick={() => run(() => loadBudget(budgetId))}><EditorMessage text={"Load budget"} /></button>
    </details>
    {quoteValid && !active && !unresolvedIntent && shot?.shot?.status !== "completed" ? <button className={s.uploadButton} disabled={busy || !budget || budget.closed || budget.credits_available < attemptLimit} onClick={() => run(async () => {
      if (!form.current?.reportValidity() || !quote || !budget) return;
      if (Date.parse(quote.value.expires_at || "") <= Date.now()) { setQuote(undefined); throw new Error("The estimate expired. Request a fresh estimate before generating."); }
      const saved = await onSave();
      const exact: ShotSubmission = { project_id: saved.id, revision: saved.revision, clip_id: clipId, operation_id: crypto.randomUUID(), request: quote.request, budget_id: budget.budget_id, max_credits: attemptLimit, quote_token: quote.value.quote_token! };
      remember("submission", exact); setIntent(exact); await submit(exact, false); setQuote(undefined);
    })}><EditorMessage text={"Generate · up to"} />{" "}{attemptLimit}{" "}<EditorMessage text={"credits"} /></button> : null}
    {quote && !quoteValid && quote.value.budget_supported ? <p className={s.mutedHint}><EditorMessage text={"Request a fresh estimate before generating."} /></p> : null}
    {receipt ? <p role="status" className={s.mutedHint}><EditorMessage text={"Take:"} />{" "}{receipt.status}{receipt.creditsUsed !== undefined ? uiT(" · {p0} credits used", {p0: String(receipt.creditsUsed)}) : ""}. {receipt.error?.message}</p> : null}
    {unresolvedIntent || receipt?.status === "submitting" ? <><p className={s.mutedHint}><EditorMessage text={"Recover the original saved scene:"} />{" "}{receipt?.approvedPrompt || String(intent?.request.input.prompt || "")}<EditorMessage text={". A previously unconfirmed charge may complete within its original ceiling."} /></p><button disabled={busy} onClick={() => run(async () => {
      if (intent?.clip_id === clipId) await submit(intent, true);
      else if (receipt) { const saved = await onSave(); updateReceipt(await request<Receipt>(`shots/${receipt.operationId}/retry`, {})); await refreshProject(saved); }
    })}><EditorMessage text={"Recover take · ceiling"} />{" "}{receipt?.maxCredits ?? intent?.max_credits}{" "}<EditorMessage text={"credits"} /></button></> : null}
    {receipt && ["queued", "processing"].includes(receipt.status) ? <button disabled={busy} onClick={() => run(async () => updateReceipt(await request<Receipt>(`shots/${receipt.operationId}?refresh=1`)))}><EditorMessage text={"Refresh recorded take"} /></button> : null}
    {receipt?.status === "completed" ? <>{receipt.resolved ? <p className={s.mutedHint}><EditorMessage text={"This take is attached to the saved scene."} /></p> : receipt.results?.filter(result => result.type !== "audio").map((result, index) => <button key={result.fileId} className={s.uploadButton} disabled={busy} onClick={() => run(async () => {
      const saved = await onSave(), resolved = await request<{ attempt: Receipt; project: EditorProject }>(`shots/${receipt.operationId}/resolve`, { revision: saved.revision, file_id: result.fileId });
      updateReceipt(resolved.attempt); await onUpdated(resolved.project, saved);
    })}><EditorMessage text={"Use"} />{" "}{result.type} {index + 1}{" "}<EditorMessage text={"in this scene"} /></button>)}</> : null}
    {error ? <p role="alert" className={s.mutedHint}>{<EditorMessage text={error} />}</p> : null}
  </section>;
}
