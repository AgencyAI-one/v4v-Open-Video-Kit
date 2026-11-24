"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import { audioSettingsSchema, type AudioMetadata, type AudioSettings } from "../core/audio-settings.js";
import type { EditorMedia, Timeline } from "../core/schema.js";
import { useEditorHost } from "./host.js";
import s from "./editor.module.css";

const fields: Array<[keyof AudioMetadata, string]> = [
  ["title", "Title / chapter"], ["artist", "Artist / narrator"], ["album", "Album / book"],
  ["albumArtist", "Album artist"], ["composer", "Author / composer"], ["year", "Year"],
  ["track", "Track number"], ["genre", "Genre"], ["copyright", "Copyright"], ["comment", "Comment"],
];
type Cover = { id: string; displayName: string; playbackUrl?: string; thumbnailPlaybackUrl?: string; url: string };
export function EditorAudioPanel({ timeline, media, authenticated, onTimeline, onCover, onUploadCover, onError }: {
  timeline: Timeline; media: EditorMedia[]; authenticated: boolean;
  onTimeline: (changes: Partial<Timeline>) => void;
  onCover: (id: string) => Promise<void>; onUploadCover: (file: File) => Promise<void>; onError: (error: string) => void;
}) {
  const uiT = useEditorTranslator();

  const { request: editorRequest } = useEditorHost();
  const settings = audioSettingsSchema.parse(timeline.audioSettings || {});
  const [draft, setDraft] = useState(settings.metadata);
  const [covers, setCovers] = useState<Cover[]>([]);
  const [cursor, setCursor] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  useEffect(() => setDraft(settings.metadata), [JSON.stringify(settings.metadata)]);
  const cover = media.find(item => item.id === settings.coverAssetId);
  function update(changes: Partial<AudioSettings>) {
    const parsed = audioSettingsSchema.safeParse({ ...settings, ...changes });
    if (!parsed.success) { setError(parsed.error.issues.map(issue => issue.message).join(" ")); return; }
    setError(""); onTimeline({ audioSettings: parsed.data });
  }
  async function load(next = "", signal?: AbortSignal) {
    setLoading(true);
    try {
      const result = await editorRequest<{ items: Cover[]; nextCursor: string }>(`/api/workspace/assets?kind=image&limit=30&q=${encodeURIComponent(query)}&cursor=${encodeURIComponent(next)}`, { signal });
      if (!signal?.aborted) { setCovers(old => next ? [...old, ...result.items] : result.items); setCursor(result.nextCursor); }
    } catch (error) { if (!signal?.aborted) onError((error as Error).message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => {
    if (!authenticated || !libraryOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(() => void load("", controller.signal), 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [authenticated, libraryOpen, query]);
  async function upload(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) { onError("Choose a cover image under 20 MB."); return; }
    try { await onUploadCover(file); } catch (error) { onError((error as Error).message); }
  }
  return <>
    <div className={s.panelHeading}><h2><EditorMessage text={"Audio & audiobook"} /></h2></div>
    <p className={s.panelIntro}><EditorMessage text={"Assemble voices, narration and music on separate layers. Export one MP3, or an MP4 that shows the cover throughout."} /></p>
    <label className={s.field}><span><EditorMessage text={"Project mode"} /></span><select aria-label={uiT("Project mode")} value={timeline.mode || "video"} onChange={event => onTimeline({ mode: event.target.value as "video" | "audiobook" })}>
      <option value="video">{uiT("Video · up to 1 hour")}</option><option value="audiobook">{uiT("Audiobook · up to 2 hours")}</option>
    </select></label>
    <p className={s.mutedHint}><EditorMessage text={"In Audiobook mode, uploaded audio and Library selections append to your chosen audio layer. Add a layer for each voice, or arrange all parts in sequence on one layer."} /></p>
    <h3 className={s.audioSectionTitle}><EditorMessage text={"Album cover"} /></h3>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => { void upload(event.target.files?.[0]); event.currentTarget.value = ""; }} />
    <button type="button" className={s.coverUpload} onClick={() => input.current?.click()} onDragOver={event => { event.preventDefault(); event.stopPropagation(); }} onDrop={event => { event.preventDefault(); event.stopPropagation(); void upload(event.dataTransfer.files[0]); }}>
      {cover ? <img src={cover.url} alt={uiT("Album cover")} /> : <span><EditorMessage text={"Drop an image or click to upload"} /></span>}
    </button>
    <p className={s.mutedHint}><EditorMessage text={"Embedded in MP3 tags. MP4 with cover displays this image for the full audio duration, fitted to the canvas."} /></p>
    <label className={s.field}><span><EditorMessage text={"Image from this project"} /></span><select aria-label={uiT("Image from this project")} value={settings.coverAssetId || ""} onChange={event => event.target.value ? void onCover(event.target.value).catch(error => onError(error.message)) : update({ coverAssetId: undefined })}>
      <option value="">{uiT("No cover")}</option>{media.filter(item => item.kind === "image").map(item => <option key={item.id} value={item.id}>{uiT(item.name)}</option>)}
    </select></label>
    {authenticated ? <details className={s.inspectorSection} open={libraryOpen} onToggle={event => setLibraryOpen(event.currentTarget.open)}>
      <summary><EditorMessage text={"Choose cover from Library"} /></summary><div className={s.inspectorSectionBody}>
        <input aria-label={uiT("Search cover images")} placeholder={uiT("Search images")} value={query} onChange={event => setQuery(event.target.value)} />
        <div className={s.mediaGrid}>{covers.map(item => <button key={item.id} type="button" className={s.mediaItem} onClick={() => void onCover(item.id).then(() => setLibraryOpen(false)).catch(error => onError(error.message))}>
          <div className={s.mediaThumb}><img src={item.thumbnailPlaybackUrl || item.playbackUrl || item.url} alt="" loading="lazy" /></div><span className={s.mediaName}>{item.displayName}</span>
        </button>)}</div>
        {loading ? <p role="status"><EditorMessage text={"Loading images…"} /></p> : !covers.length ? <p><EditorMessage text={"No matching images."} /></p> : null}
        {cursor ? <button type="button" className={s.secondaryButton} disabled={loading} onClick={() => void load(cursor)}><EditorMessage text={"Load more images"} /></button> : null}
      </div>
    </details> : <p className={s.mutedHint}><EditorMessage text={"Sign in to choose a cover from Library and export audio."} /></p>}
    <h3 className={s.audioSectionTitle}><EditorMessage text={"Audio tags"} /></h3>
    <p className={s.mutedHint}><EditorMessage text={"These fields are saved with the project and written into your MP3. Use Artist / narrator for the voices and Author / composer for the book's author."} /></p>
    {fields.map(([key, label]) => <label className={s.field} key={key}><span>{<EditorMessage text={label} />}</span>
      <input value={draft[key]} placeholder={key === "title" ? timeline.title : key === "track" ? uiT("1 or 1/12") : undefined} maxLength={key === "comment" ? 2000 : key === "year" ? 4 : 300}
        onChange={event => setDraft(old => ({ ...old, [key]: event.target.value }))}
        onBlur={() => update({ metadata: { ...settings.metadata, [key]: draft[key] } })} />
    </label>)}
    {error ? <p className={s.panelMessage} role="alert">{<EditorMessage text={error} />}</p> : null}
    <label className={s.field}><span><EditorMessage text={"Audio quality"} /></span><select aria-label={uiT("Audio quality")} value={settings.bitrateKbps} onChange={event => update({ bitrateKbps: Number(event.target.value) as AudioSettings["bitrateKbps"] })}>
      {[96, 128, 192, 256, 320].map(rate => <option key={rate} value={rate}>{rate}{uiT("kbps")}{rate === 128 ? uiT(" · recommended for narration") : ""}</option>)}
    </select></label>
    <p className={s.mutedHint}><EditorMessage text={"MP3 and cover-video exports run in the background and save to Library. Up to 1,000 clips in Audiobook mode; export files up to 300 MB. Split longer books into parts."} /></p>
  </>;
}
