"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useState } from "react";
import { useEditorHost } from "./host.js";
import type { EditorMedia } from "../core/schema.js";
import { Icon } from "./EditorIcon.js";
import s from "./editor.module.css";
type LibraryAsset = {
  id: string;
  assetKind: string;
  displayName: string;
  playbackUrl?: string;
  thumbnailPlaybackUrl?: string;
  thumbnailUrl?: string;
  url: string;
};
export function EditorLibrary({
  authenticated,
  media,
  onUse,
  onUpload,
  onError,
}: {
  authenticated: boolean;
  media: EditorMedia[];
  onUse: (id: string) => void;
  onUpload: () => void;
  onError: (message: string) => void;
}) {
  const uiT = useEditorTranslator();

  const { request: editorRequest } = useEditorHost();
  const [tab, setTab] = useState<"project" | "library">("project");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [items, setItems] = useState<LibraryAsset[]>([]);
  const [cursor, setCursor] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = async (next = "", signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const result = await editorRequest<{
        items: LibraryAsset[];
        nextCursor: string;
      }>(
        `/api/workspace/assets?limit=30&kind=${kind}&q=${encodeURIComponent(query)}&cursor=${next}`,
        { signal },
      );
      if (signal?.aborted) return;
      setItems((current) =>
        next ? [...current, ...result.items] : result.items,
      );
      setCursor(result.nextCursor);
    } catch (e) {
      if (!signal?.aborted)
        setError(e instanceof Error ? e.message : "Cannot load Library.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };
  useEffect(() => {
    if (tab !== "library" || !authenticated) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      void load("", controller.signal);
    }, 250);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [tab, query, kind, authenticated]);
  const shown =
    tab === "project"
      ? media
          .filter(
            (m) =>
              (kind === "all" || m.kind === kind) &&
              m.name.toLowerCase().includes(query.toLowerCase()),
          )
          .map((m) => ({
            id: m.id,
            assetKind: m.kind,
            displayName: m.name,
            url: m.url,
            thumbnailUrl: m.thumbnailUrl,
          }))
      : items;
  return (
    <>
      <div className={s.panelHeading}>
        <h2><EditorMessage text={"Your media"} /></h2>
        <span>
          {media.length ? uiT("{p0} in project", {p0: String(media.length)}) : uiT("Make it yours")}
        </span>
      </div>
      <button className={s.uploadButton} onClick={onUpload}>
        <Icon name="upload" /><EditorMessage text={"Upload files"} /></button>
      <p className={s.mutedHint}><EditorMessage text={"Or drop files anywhere · ⌘ / Ctrl V to paste"} /></p>
      <div className={s.tabs}>
        <button
          className={tab === "project" ? s.activeTab : ""}
          onClick={() => setTab("project")}
        ><EditorMessage text={"This project"} /></button>
        <button
          className={tab === "library" ? s.activeTab : ""}
          onClick={() => setTab("library")}
        ><EditorMessage text={"Library"} /></button>
      </div>
      <label className={s.search}>
        <Icon name="search" size={16} />
        <input
          placeholder={uiT("Search media")}
          aria-label={uiT("Search media")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className={s.filters}>
        {["all", "video", "image", "audio"].map((value) => (
          <button
            key={value}
            onClick={() => setKind(value)}
            className={kind === value ? s.activeFilter : ""}
          >
            {value === "all"
              ? uiT("All")
              : value === "image"
                ? uiT("Images")
                : value === "video"
                  ? uiT("Video")
                  : uiT("Audio")}
          </button>
        ))}
      </div>
      {tab === "library" && !authenticated ? (
        <p className={s.panelMessage}>
          <a href="/login?next=/video-editor"><EditorMessage text={"Sign in"} /></a><EditorMessage text={"to add media from your Library."} /></p>
      ) : null}
      {error ? (
        <div className={s.panelMessage} role="alert">
          {<EditorMessage text={error} />}
          <button onClick={() => void load()}><EditorMessage text={"Try again"} /></button>
        </div>
      ) : null}
      <div className={s.mediaGrid}>
        {shown.map((item) => (
          <button
            key={item.id}
            className={s.mediaItem}
            onClick={() => onUse(item.id)}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("v4v-media", item.id);
              e.dataTransfer.effectAllowed = "copy";
            }}
            title={uiT("Add {p0} to timeline", {p0: String(item.displayName)})}
          >
            <div className={s.mediaThumb}>
              {item.assetKind === "image" ||
              item.thumbnailUrl ||
              ("thumbnailPlaybackUrl" in item && item.thumbnailPlaybackUrl) ? (
                <img
                  src={
                    ("thumbnailPlaybackUrl" in item
                      ? item.thumbnailPlaybackUrl
                      : "") ||
                    item.thumbnailUrl ||
                    ("playbackUrl" in item ? item.playbackUrl : "") ||
                    item.url
                  }
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.visibility = "hidden";
                  }}
                />
              ) : (
                <Icon
                  name={item.assetKind === "audio" ? "music" : "video"}
                  size={28}
                />
              )}
              <span className={s.addMedia}>
                <Icon name="plus" size={13} />
              </span>
              <span className={s.mediaKind}>{item.assetKind}</span>
            </div>
            <span className={s.mediaName}>{item.displayName}</span>
          </button>
        ))}
      </div>
      {loading ? (
        <p className={s.panelMessage} role="status"><EditorMessage text={"Loading Library…"} /></p>
      ) : !shown.length && !error ? (
        <div className={s.mediaEmpty}>
          <Icon name="media" size={34} />
          <strong>
            {query ? uiT("No matching media") : uiT("A home for every take")}
          </strong>
          <p>
            {query
              ? uiT("Try another search or media type.")
              : uiT("Upload a clip, choose from Library, or create with AI.")}
          </p>
        </div>
      ) : null}
      {tab === "library" && cursor ? (
        <button
          className={s.secondaryButton}
          disabled={loading}
          onClick={() => void load(cursor).catch((e) => onError(String(e)))}
        ><EditorMessage text={"Load more"} /></button>
      ) : null}
    </>
  );
}
