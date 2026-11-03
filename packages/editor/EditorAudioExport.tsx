"use client";
import { useEffect, useState } from "react";
import { useEditorHost } from "./host.js";
import type { AudioExportFormat } from "../core/audio-settings.js";
import s from "./editor.module.css";

type ExportJob = {
  export_id: string; project_id: string; revision: number; status: "queued" | "rendering" | "completed" | "failed" | "cancelled"; stage: string;
  assetId?: string; savedToLibrary?: boolean; warning?: string; downloadUrl?: string; playbackUrl?: string; filename?: string; sizeBytes?: number; error?: { message: string };
};
export function EditorAudioExport({ format, projectId, revision, allowed, hasCover, prepare }: {
  format: AudioExportFormat; projectId: string | null; revision: number; allowed: boolean; hasCover: boolean;
  prepare: () => Promise<{ projectId: string; revision: number }>;
}) {
  const { request: editorRequest } = useEditorHost();
  const [job, setJob] = useState<ExportJob | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const key = projectId ? `v4v:editor-export:${projectId}:${format}` : "";
  useEffect(() => {
    if (!key || !allowed) return;
    let active = true;
    let id: string | null = null;
    try { id = localStorage.getItem(key); } catch { return; }
    if (id) void editorRequest<ExportJob>(`/api/video-editor/${projectId}/render?exportId=${encodeURIComponent(id)}`).then(result => { if (active) setJob(current => current || result); }).catch(() => { /* An old/deleted job does not block another export. */ });
    return () => { active = false; };
  }, [key, allowed]);
  useEffect(() => {
    if (!job || !["queued", "rendering"].includes(job.status)) return;
    let active = true;
    const timer = setInterval(() => {
      void editorRequest<ExportJob>(`/api/video-editor/${job.project_id}/render?exportId=${job.export_id}`).then(result => { if (active) { setJob(result); setError(""); } }).catch(error => { if (active) setError(`${error.message} Reconnecting to the same export…`); });
    }, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [job?.export_id, job?.status]);
  async function start(retryFailed = false) {
    setSubmitting(true); setError("");
    try {
      const saved = await prepare();
      const result = await editorRequest<ExportJob>(`/api/video-editor/${saved.projectId}/render`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: saved.revision, format, retryFailed }),
      });
      setJob(result);
      try { localStorage.setItem(`v4v:editor-export:${saved.projectId}:${format}`, result.export_id); } catch { /* Export still runs without local storage. */ }
    } catch (error) { setError((error as Error).message); }
    finally { setSubmitting(false); }
  }
  const running = job && ["queued", "rendering"].includes(job.status);
  const stale = job && job.revision !== revision;
  const progress = job?.stage.startsWith("mixing_audio:") ? Number(job.stage.split(":")[1]) : null;
  return <div className={s.audioExport}>
    <p className={s.mutedHint}>{format === "mp3" ? "Mix all audible layers into one MP3 with your audio tags and optional album cover." : "Mix all audible layers into an MP4 with the album cover displayed throughout. Visual clips and captions are not included in this format."} Trims, speed, volume, fades and mute are respected.</p>
    {!allowed ? <p className={s.panelMessage}>Sign in as the project owner to export MP3 or MP4 with cover.</p> : null}
    {format === "mp4-cover" && !hasCover ? <p className={s.panelMessage}>Choose an album cover in Audio & audiobook first.</p> : null}
    {running ? <div className={s.exportProgress} role="status">
      <progress max="100" {...(progress !== null ? { value: progress } : {})} />
      <span>{progress !== null ? `Mixing audio · ${progress}%` : ({ queued: "Queued", loading_media: "Preparing audio", encoding: "Encoding and adding tags", saving: "Saving to Library" } as Record<string, string>)[job.stage] || "Processing audio"}</span>
      <p>You can close this dialog. Your export continues in the background; reopen it to check progress.</p>
    </div> : null}
    {job?.status === "completed" && (job.assetId || job.downloadUrl) ? <>
      {format === "mp3" ? <audio controls src={job.playbackUrl} className={s.audioPlayer} /> : <video controls src={job.playbackUrl} className={s.exportPreview} />}
      <p>{job.filename || "Export ready"}{job.sizeBytes ? ` · ${(job.sizeBytes / 1024 / 1024).toFixed(1)} MB` : ""}</p>
      {stale ? <p className={s.mutedHint}>This file is from an earlier revision. Export again to include your latest edits.</p> : <p className={s.mutedHint}>{job.savedToLibrary === false ? "Export ready. Download the file to keep a copy." : "Saved in Library."}</p>}
      <a className={s.primaryButton} href={job.downloadUrl} download={job.filename || (format === "mp3" ? "audiobook.mp3" : "audiobook.mp4")}>Download {format === "mp3" ? "MP3" : "MP4"}</a>
      <a className={s.textButton} href="/assets">Open Library</a>
    </> : null}
    {job?.warning ? <p className={s.panelMessage}>{job.warning}</p> : null}
    {job?.status === "failed" ? <p className={s.panelMessage} role="alert">{job.error?.message || "Export failed. Your project is saved."}</p> : null}
    {job?.status === "cancelled" ? <p className={s.panelMessage}>Export cancelled. Your project is saved.</p> : null}
    {error ? <p className={s.panelMessage} role="alert">{error}</p> : null}
    {!running && (job?.status !== "completed" || stale) ? <button className={s.primaryButton} disabled={!allowed || submitting || (format === "mp4-cover" && !hasCover)} onClick={() => void start(job?.status === "failed" || job?.status === "cancelled")}>
      {submitting ? "Saving project…" : job?.status === "failed" || job?.status === "cancelled" ? "Retry export" : `Export ${format === "mp3" ? "MP3" : "MP4 with cover"}`}
    </button> : null}
  </div>;
}
