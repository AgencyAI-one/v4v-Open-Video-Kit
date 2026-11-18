"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import type { EditorCaptureResult } from "./capture.js";
import { loadBrandFont, type BrandFont } from "../core/brand-font.js";
import { useEditorHost } from "./host.js";
import { downloadBlob } from "./client.js";
import s from "./editor.module.css";

export function CapturePanel({ onCapture, onBrandFont }: { onCapture: (result: EditorCaptureResult) => void; onBrandFont?: (font: BrandFont) => void }) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), [url, setUrl] = useState(""), [viewport, setViewport] = useState("1280x800");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [result, setResult] = useState<EditorCaptureResult>();
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);
  return <details className={s.capturePanel}><summary><EditorMessage text={"Capture a product page"} /></summary>
    <p className={s.mutedHint}><EditorMessage text={"Add a public page as a real screen, with its source and date. Captured images stay in your Library."} /></p>
    <form onSubmit={event => { event.preventDefault(); if (busy || !host.capture) return;
      const abort = new AbortController(); controller.current = abort; setBusy(true); setError("");
      const [width, height] = viewport.split("x").map(Number);
      void host.capture(url, { width, height }, abort.signal).then(value => { if (!abort.signal.aborted) { onCapture(value); setResult(value); } }).catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : String(e)); }).finally(() => { if (controller.current === abort) { controller.current = undefined; setBusy(false); } });
    }}>
      <label className={s.field}><span><EditorMessage text={"Public page URL"} /></span><input type="url" required maxLength={8192} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/product" disabled={busy} /></label>
      <label className={s.field}><span><EditorMessage text={"Screen size"} /></span><select value={viewport} onChange={e => setViewport(e.target.value)} disabled={busy}><option value="1280x800">{uiT("Desktop · 1280 × 800")}</option><option value="390x844">{uiT("Mobile · 390 × 844")}</option><option value="1920x1080">{uiT("Wide · 1920 × 1080")}</option></select></label>
      <button type="submit" className={s.uploadButton} disabled={busy}>{busy ? uiT("Capturing…") : uiT("Capture and add screen")}</button>
      {busy ? <button type="button" onClick={() => controller.current?.abort()}><EditorMessage text={"Cancel capture"} /></button> : null}
    </form>
    {error ? <p role="alert" className={s.mutedHint}>{<EditorMessage text={error} />}</p> : null}
    {result ? <div role="status"><p className={s.mutedHint}><EditorMessage text={"Captured"} />{" "}{result.capture.title || result.capture.url}. {result.capture.facts.length}{" "}<EditorMessage text={"claim candidates need verification before use in a script."} /></p><button type="button" onClick={() => downloadBlob(new Blob([JSON.stringify(result.capture, null, 2)], { type: "application/json" }), "capture-report.json")}><EditorMessage text={"Download source report"} /></button></div> : null}
    {onBrandFont && result?.capture.brandFonts?.map(font => <button key={font.family} type="button" onClick={async () => {
      try { await loadBrandFont(font); onBrandFont(font); } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    }}><EditorMessage text={"Use captured font:"} />{" "}{font.family}</button>)}
  </details>;
}
