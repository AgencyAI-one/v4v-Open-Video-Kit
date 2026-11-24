"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorHostProvider, useEditorHost, type EditorHost } from "./host.js";
import { VoicePanel } from "./VoicePanel.js";
import { CloudShotPanel, type SavedCloudProject } from "./CloudShotPanel.js";

import {
  addCaptions,
  addMediaClip,
  appendAudioClips,
  clipSchema,
  emptyTimeline,
  newId,
  parseCaptionImport,
  splitClip,
  timelineDuration,
  timelineMediaIds,
  timelineSchema,
  toSrt,
  trackSchema,
  type EditorClip,
  type EditorMedia,
  type EditorProject,
  type EditorTrack,
  type Timeline,
} from "../core/schema.js";
import {
  downloadBlob,
  probeLocalMedia,
} from "./client.js";
import {
  loadDraft,
  loadLocalFile,
  saveDraft,
  saveLocalFile,
} from "./local-draft.js";

import { TextStylePicker } from "./TextStylePicker.js";
import { textPreset, type TextPresetId } from "../core/text-style.js";

import { Icon } from "./EditorIcon.js";
import { EditorPreview } from "./EditorPreview.js";
import { EditorTimeline, formatTime } from "./EditorTimeline.js";
import { EditorInspector } from "./EditorInspector.js";
import { EditorSharing } from "./EditorSharing.js";
import { EditorLibrary } from "./EditorLibrary.js";
import { EditorAudioPanel } from "./EditorAudioPanel.js";
import { SilencePanel } from "./SilencePanel.js";
import { MusicPanel } from "./MusicPanel.js";
import { AudioDuckingPanel } from "./AudioDuckingPanel.js";
import { HookVariantsPanel } from "./HookVariantsPanel.js";
import { EditorAudioExport } from "./EditorAudioExport.js";
import { ScreenPreparationPanel } from "./ScreenPreparationPanel.js";
import { CreativePanel } from "./CreativePanel.js";
import type { CreativeAgentChoice } from "./LibraryPanel.js";
import { creativeAgentPrompt } from "../core/reviewed-libraries.js";
import { resolveSafeArea } from "../core/safe-area.js";
import { CapturePanel } from "./CapturePanel.js";
import { applyEditorOperations } from "../core/operations.js";
import { audioSettingsSchema } from "../core/audio-settings.js";
import s from "./editor.module.css";

type Panel = "media" | "generate" | "text" | "captions" | "audio" | "creative";
type ExportState = {
  blob: Blob;
  url: string;
  filename: string;
  timelineSnapshot: string;
  assetId?: string;
  shareUrl?: string;
};
export default function VideoEditor({ userId, host }: { userId: string | null; host?: Partial<EditorHost> }) {
  return <EditorHostProvider value={host}><EditorWorkspace userId={userId} /></EditorHostProvider>;
}
function EditorWorkspace({ userId }: { userId: string | null }) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), editorRequest = host.request;
  const buildLabHref = host.generationHref, DEFAULT_LAB_MODULE_ID = host.defaultGenerationModule;
  const initialProjectId = useRef(host.initialProjectId || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("project") : null));
  const [timeline, setTimeline] = useState<Timeline>(() => ({ ...emptyTimeline(), title: uiT("Untitled film") }));
  const [media, setMedia] = useState<EditorMedia[]>([]);
  const [projectId, setProjectId] = useState<string | null>(
    initialProjectId.current,
  );
  const [revision, setRevision] = useState(0);
  const [access, setAccess] = useState<"owner" | "read" | "write">("owner");
  const readOnly = access === "read";
  const [sharing, setSharing] = useState(false);
  const [productionOpen, setProductionOpen] = useState(false);
  const [projectScope, setProjectScope] = useState<"owned" | "shared">("owned");
  const [selection, setSelection] = useState<string[]>([]);
  const selectedIds = selection.filter((id) =>
    timeline.clips.some((c) => c.id === id),
  );
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = (id: string | null) => setSelection(id ? [id] : []);
  const [mobileView, setMobileView] = useState<
    "media" | "preview" | "properties"
  >("preview");
  const [panel, setPanel] = useState<Panel>("media");
  const [time, setTime] = useState(0);
  const safeArea = useMemo(() => resolveSafeArea(timeline).safeArea, [timeline]);
  const [safeGuides, setSafeGuides] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [seekVersion, setSeekVersion] = useState(0);
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState("Opening…");
  const [notice, setNotice] = useState("");
  const [captionFeedback, setCaptionFeedback] = useState<{ kind: "progress" | "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [conflict, setConflict] = useState(false);
  const [generation, setGeneration] = useState<string | null>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [openProjects, setOpenProjects] = useState(false);
  const [projects, setProjects] = useState<
    Array<{
      id: string;
      title: string;
      updatedAt: string;
      access: "owner" | "read" | "write";
    }>
  >([]);
  const [projectCursor, setProjectCursor] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [hookOpen, setHookOpen] = useState(false);
  const [format, setFormat] = useState<"mp4" | "webm" | "mp3" | "mp4-cover">("mp4");
  const [audioTrack, setAudioTrack] = useState("voice");
  const [appendAudio, setAppendAudio] = useState(true);
  useEffect(() => {
    if (!timeline.tracks.some(track => track.id === audioTrack && track.kind === "audio" && !track.locked)) {
      setAudioTrack(timeline.tracks.find(track => track.kind === "audio" && !track.locked)?.id || "");
    }
  }, [timeline.tracks, audioTrack]);
  const [progress, setProgress] = useState<number | null>(null);
  const [exported, setExported] = useState<ExportState | null>(null);
  const [srt, setSrt] = useState("");
  const [captionStyle, setCaptionStyle] = useState<TextPresetId>("word-pop");
  const [language, setLanguage] = useState(host.localSpeech ? "uk" : "auto");
  const [transcription, setTranscription] = useState<{
    runId: string;
    clipId: string;
    fingerprint: string;
    stylePreset: TextPresetId;
  } | null>(null);
  const [captionPrice, setCaptionPrice] = useState<number | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const undoStack = useRef<Timeline[]>([]),
    redoStack = useRef<Timeline[]>([]);
  const current = useRef({
    access,
    timeline,
    media,
    projectId,
    revision,
    ready,
    conflict,
    replaceId,
    time,
  });
  current.current = {
    access,
    timeline,
    media,
    projectId,
    revision,
    ready,
    conflict,
    replaceId,
    time,
  };
  const dirty = useRef(false);
  const editVersion = useRef(0);
  const saving = useRef<Promise<void> | null>(null);
  const session = useRef(0);
  const uploads = useRef<Promise<void>>(Promise.resolve());
  const fileInput = useRef<HTMLInputElement>(null),
    srtInput = useRef<HTMLInputElement>(null),
    projectInput = useRef<HTMLInputElement>(null),
    bundleInput = useRef<HTMLInputElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const modal = useRef<HTMLDivElement>(null);
  const transcriptionRequest = useRef<{
    signature: string;
    key: string;
  } | null>(null);
  const exportAbort = useRef<AbortController | null>(null);
  const objectUrls = useRef<string[]>([]);
  const selected = timeline.clips.find((c) => c.id === selectedId);
  const draftKey = `draft:${host.draftNamespace}:${userId || "guest"}`;
  const showError = useCallback((message: string) => setNotice(message), []);

  function commit(next: Timeline | ((t: Timeline) => Timeline)) {
    if (current.current.access === "read") return false;
    try {
      const parsed = timelineSchema.parse(
        typeof next === "function" ? next(current.current.timeline) : next,
      );
      if (JSON.stringify(parsed) === JSON.stringify(current.current.timeline))
        return;
      undoStack.current = [
        ...undoStack.current.slice(-79),
        current.current.timeline,
      ];
      redoStack.current = [];
      current.current.timeline = parsed;
      setTimeline(parsed);
      setPlaying(false);
      dirty.current = true;
      editVersion.current++;
      setHistoryVersion((v) => v + 1);
      setSaveState("Saving…");
      setExported((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Cannot apply this edit.");
      return false;
    }
    return true;
  }
  function history(direction: "undo" | "redo") {
    if (current.current.access === "read") return;
    const from = direction === "undo" ? undoStack : redoStack,
      to = direction === "undo" ? redoStack : undoStack;
    const next = from.current.pop();
    if (!next) return;
    to.current.push(current.current.timeline);
    current.current.timeline = next;
    setTimeline(next);
    dirty.current = true;
    editVersion.current++;
    setPlaying(false);
    setHistoryVersion((v) => v + 1);
    setExported(null);
  }
  function updateClip(id: string, changes: Partial<EditorClip>) {
    const target = current.current.timeline.clips.find((c) => c.id === id);
    if (
      current.current.timeline.tracks.find((t) => t.id === target?.trackId)
        ?.locked
    )
      return;
    commit((t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === id ? { ...c, ...changes } : c)),
    }));
  }
  function seek(next: number) {
    setTime(
      Math.min(timelineDuration(current.current.timeline), Math.max(0, next)),
    );
    setPlaying(false);
    setSeekVersion((v) => v + 1);
  }
  function select(ids: string[]) {
    setSelection(ids);
    const clip = current.current.timeline.clips.find(
      (c) => c.id === ids.at(-1),
    );
    if (clip && (time < clip.start || time >= clip.start + clip.duration))
      seek(clip.start);
  }
  function moveClips(
    moves: Array<{ id: string; start: number; trackId: string }>,
  ) {
    const t = current.current.timeline;
    if (
      moves.some((move) => {
        const clip = t.clips.find((c) => c.id === move.id);
        return (
          !clip ||
          t.tracks.find((track) => track.id === clip.trackId)?.locked ||
          t.tracks.find((track) => track.id === move.trackId)?.locked
        );
      })
    )
      return;
    const changes = new Map(moves.map(({ id, ...change }) => [id, change]));
    commit((t) => ({
      ...t,
      clips: t.clips.map((c) =>
        changes.has(c.id) ? { ...c, ...changes.get(c.id) } : c,
      ),
    }));
  }
  function removeSelected() {
    const t = current.current.timeline;
    const clips = t.clips.filter((c) => selectedIds.includes(c.id));
    if (
      !clips.length ||
      clips.some(
        (c) => t.tracks.find((track) => track.id === c.trackId)?.locked,
      )
    )
      return;
    commit((t) => ({
      ...t,
      clips: t.clips.filter((c) => !selectedIds.includes(c.id)),
    }));
    setSelection([]);
  }
  function duplicate() {
    if (selected)
      commit((t) => ({
        ...t,
        clips: [
          ...t.clips,
          {
            ...selected,
            id: newId(),
            start: selected.start + selected.duration,
          },
        ],
      }));
  }
  function split() {
    if (selectedId) {
      try {
        commit(
          splitClip(current.current.timeline, selectedId, current.current.time),
        );
      } catch (e) {
        showError((e as Error).message);
      }
    }
  }
  function addTrack(kind: EditorTrack["kind"]) {
    commit((t) => ({
      ...t,
      tracks: [
        ...t.tracks,
        trackSchema.parse({
          id: newId(),
          kind,
          name: `${kind === "visual" ? "Visual" : kind === "audio" ? "Audio" : "Text"} ${t.tracks.filter((t) => t.kind === kind).length + 1}`,
        }),
      ],
    }));
  }
  function addTitle(text: string, subtitle = false) {
    const track = timeline.tracks.find((t) => t.kind === "text" && !t.locked);
    if (!track) {
      showError("Add an unlocked text layer first.");
      return;
    }
    const clip = clipSchema.parse({
      id: newId(),
      kind: "text",
      trackId: track.id,
      name: subtitle ? "Subtitle" : "Title",
      text,
      start: time,
      duration: 3,
      x: 0.07,
      y: subtitle ? 0.62 : 0.35,
      width: 0.86,
      height: subtitle ? 0.24 : 0.2,
      fontSize: subtitle ? 100 : 80,
      ...textPreset(subtitle ? "word-pop" : "title-clean", timeline),
    });
    commit((t) => ({ ...t, clips: [...t.clips, clip] }));
    setSelectedId(clip.id);
  }
  function useMedia(item: EditorMedia, at?: number, track?: string) {
    setMobileView("preview");
    setMedia((old) => {
      const next = [...old.filter((m) => m.id !== item.id), item];
      current.current.media = next;
      return next;
    });
    const replacing =
      current.current.replaceId &&
      current.current.timeline.clips.find(
        (c) => c.id === current.current.replaceId,
      );
    if (replacing) {
      if (item.kind !== replacing.kind) {
        showError(`Choose ${replacing.kind} media to replace this clip.`);
        return;
      }
      const duration =
        item.kind === "image"
          ? replacing.duration
          : Math.min(replacing.duration, item.duration / replacing.speed);
      updateClip(replacing.id, {
        assetId: item.id,
        name: item.name,
        trimStart: 0,
        duration,
        sourceDuration: item.duration || undefined,
        fadeIn: Math.min(replacing.fadeIn, duration / 2),
        fadeOut: Math.min(replacing.fadeOut, duration / 2),
        review: "unreviewed",
      });
      setReplaceId(null);
      current.current.replaceId = null;
    } else {
      const base = current.current.timeline;
      const targetTrack =
        track ||
        (item.kind === "audio"
          ? base.mode === "audiobook" ? audioTrack : generation?.includes("text-to-voice")
            ? "voice"
            : "music"
          : "visual");
      const position =
        at ??
        (item.kind === "audio"
          ? current.current.time
          : Math.max(
              0,
              ...base.clips
                .filter((c) => c.trackId === targetTrack)
                .map((c) => c.start + c.duration),
            ));
      try {
        const next = item.kind === "audio" && base.mode === "audiobook" && appendAudio && at === undefined
          ? appendAudioClips(base, [item], base.tracks.find(track => track.id === targetTrack && track.kind === "audio" && !track.locked)?.id || base.tracks.find(track => track.kind === "audio" && !track.locked)?.id || "")
          : addMediaClip(base, item, position, targetTrack);
        commit(next);
        const clip = next.clips[next.clips.length - 1];
        setSelectedId(clip.id);
        seek(clip.start);
      } catch (e) {
        showError((e as Error).message);
      }
    }
  }
  async function fetchMedia(id: string, at?: number, track?: string) {
    if (current.current.access === "read") return;
    const existing = current.current.media.find((m) => m.id === id);
    if (existing && (existing.kind === "image" || existing.duration > 0)) {
      useMedia(existing, at, track);
      return;
    }
    setBusy("Loading media…");
    try {
      const { media: item } = await editorRequest<{ media: EditorMedia }>(
        `/api/video-editor/media?id=${encodeURIComponent(id)}`,
      );
      useMedia(item, at, track);
    } catch (e) {
      showError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  function uploadFiles(files: File[]) {
    if (current.current.access === "read") return;
    const selectedFiles = files.filter((f) =>
      /^(image|video|audio)\//.test(f.type),
    );
    if (!selectedFiles.length) {
      showError("Choose image, video, or audio files.");
      return;
    }
    uploads.current = uploads.current
      .then(async () => {
        const epoch = session.current;
        for (const file of selectedFiles) {
          if (!host.importMedia && file.size > 100 * 1024 * 1024) {
            showError(`${file.name} exceeds the 100 MB file limit.`);
            continue;
          }
          setBusy(`Adding ${file.name}…`);
          try {
            let item: EditorMedia;
            if (host.importMedia) {
              item = await host.importMedia(file);
            } else if (userId) {
              const body = new FormData();
              body.set("file", file);
              item = (
                await editorRequest<{ media: EditorMedia }>(
                  "/api/video-editor/media",
                  { method: "POST", body },
                )
              ).media;
            } else {
              const kind = file.type.split("/")[0] as EditorMedia["kind"];
              const metadata = await probeLocalMedia(file, kind);
              const id = `local:${newId()}`;
              await saveLocalFile(id, file);
              const url = URL.createObjectURL(file);
              objectUrls.current.push(url);
              item = { id, kind, name: file.name, url, ...metadata };
            }
            if (epoch === session.current) useMedia(item);
          } catch (e) {
            showError((e as Error).message);
          }
        }
        setBusy("");
      })
      .catch((e) => {
        setBusy("");
        showError(String(e));
      });
  }
  function rememberCover(item: EditorMedia) {
    if (item.kind !== "image") throw new Error("Choose an image for the album cover.");
    const next = [...current.current.media.filter(media => media.id !== item.id), item];
    current.current.media = next;
    setMedia(next);
    commit(t => ({ ...t, audioSettings: { ...audioSettingsSchema.parse(t.audioSettings || {}), coverAssetId: item.id } }));
  }
  async function chooseCover(id: string) {
    const epoch = session.current;
    const existing = current.current.media.find(media => media.id === id);
    const item = existing || (await editorRequest<{ media: EditorMedia }>(`/api/video-editor/media?id=${encodeURIComponent(id)}`)).media;
    if (epoch === session.current) rememberCover(item);
  }
  async function uploadCover(file: File) {
    const epoch = session.current;
    if (file.size > 20 * 1024 * 1024 || !file.type.startsWith("image/")) throw new Error("Choose a cover image under 20 MB.");
    setBusy("Adding album cover…");
    try {
      if (host.importMedia) {
        const item = await host.importMedia(file);
        if (epoch === session.current) rememberCover(item);
      } else if (userId) {
        const body = new FormData(); body.set("file", file);
        const item = (await editorRequest<{ media: EditorMedia }>("/api/video-editor/media", { method: "POST", body })).media;
        if (epoch === session.current) rememberCover(item);
      } else {
        const id = `local:${newId()}`;
        const dimensions = await probeLocalMedia(file, "image");
        await saveLocalFile(id, file);
        const url = URL.createObjectURL(file); objectUrls.current.push(url);
        if (epoch === session.current) rememberCover({ id, kind: "image", name: file.name, url, ...dimensions });
      }
    } finally { setBusy(""); }
  }
  async function saveFlattenedScreen(source: EditorMedia, image: Blob) {
    const epoch = session.current;
    if (current.current.access === "read") throw new Error("This project is read-only.");
    if ((current.current.timeline.derivedUi || []).length >= 100) throw new Error("This project already has 100 derived UI images.");
    const file = new File([image], `${source.name.replace(/\.[^.]+$/, "").slice(0, 180)} · flattened.png`, { type: "image/png" });
    let item: EditorMedia;
    if (host.importMedia) item = await host.importMedia(file);
    else if (userId) {
      const body = new FormData();
      body.set("file", file);
      item = (await editorRequest<{ media: EditorMedia }>("/api/video-editor/media", { method: "POST", body })).media;
    } else {
      const id = `local:${newId()}`, dimensions = await probeLocalMedia(file, "image");
      await saveLocalFile(id, file);
      const url = URL.createObjectURL(file);
      objectUrls.current.push(url);
      item = { id, kind: "image", name: file.name, url, ...dimensions };
    }
    if (epoch !== session.current) throw new Error("Project changed. The flattened image remains in the library.");
    const next = [...current.current.media.filter(value => value.id !== item.id), item];
    current.current.media = next;
    setMedia(next);
    if (!commit(timeline => ({
      ...timeline, version: 2,
      derivedUi: [...(timeline.derivedUi || []).filter(value => value.assetId !== item.id), { assetId: item.id, sourceAssetId: source.id }],
    }))) throw new Error("Could not link the flattened image to the project.");
  }
  async function requestCreativeAgent(choice: CreativeAgentChoice): Promise<string|undefined> {
    if (current.current.access === "read") throw new Error("This project is read-only. Ask its owner for editing access.");
    if (!current.current.projectId) dirty.current = true;
    await saveCurrent();
    const snapshot = current.current;
    if (!snapshot.projectId || dirty.current || snapshot.conflict) throw new Error("Save this project successfully before preparing the assistant request. Local originals are not uploaded automatically.");
    const prompt = creativeAgentPrompt(choice.kind, choice.id);
    if (host.requestCreativeAgent) { await host.requestCreativeAgent({ ...choice, projectId: snapshot.projectId, revision: snapshot.revision }); return; }
    return `${prompt}\nProject context (data): ${JSON.stringify({ project_id: snapshot.projectId, revision: snapshot.revision, selected_ids: selectedIds, time })}`;
  }
  async function saveCurrent() {
    if (current.current.access === "read") return;
    if (saving.current) return saving.current;
    if (!current.current.ready || !dirty.current || current.current.conflict)
      return;
    const run = async () => {
      const snapshot = current.current;
      const version = editVersion.current,
        epoch = session.current;
      setSaveState("Saving…");
      let savedLocally = false;
      try {
        await saveDraft(draftKey, { ...snapshot, dirty: true });
        savedLocally = true;
        if (userId) {
          if (
            !host.allowLocalProjectSave && snapshot.media.some(
              (m) =>
                m.id.startsWith("local:") &&
                timelineMediaIds(snapshot.timeline).includes(m.id),
            )
          )
            throw new Error(
              "Upload local files to Library before saving online.",
            );
          const saved = await editorRequest<EditorProject>(
            snapshot.projectId
              ? `/api/video-editor/${snapshot.projectId}`
              : "/api/video-editor",
            {
              method: snapshot.projectId ? "PUT" : "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                timeline: snapshot.timeline,
                ...(snapshot.projectId ? { revision: snapshot.revision } : {}),
              }),
            },
          );
          if (epoch !== session.current) return;
          setProjectId(saved.id);
          setRevision(saved.revision);
          current.current.projectId = saved.id;
          current.current.revision = saved.revision;
          window.history.replaceState(
            null,
            "",
            host.projectUrl(saved.id),
          );
          await saveDraft(draftKey, {
            ...current.current,
            dirty: version !== editVersion.current,
          });
        }
        if (epoch !== session.current) return;
        if (version === editVersion.current) dirty.current = false;
        setSaveState(userId ? "All changes saved" : "Saved in this browser");
      } catch (e) {
        if ([403, 404].includes((e as { status?: number }).status || 0)) {
          setAccess("read");
          current.current.access = "read";
        }
        if ((e as { status?: number }).status === 409) {
          setConflict(true);
          current.current.conflict = true;
        }
        setSaveState(
          savedLocally
            ? "Saved locally · sync needed"
            : "Save failed · download timeline",
        );
        showError((e as Error).message);
      }
    };
    saving.current = run().finally(() => {
      saving.current = null;
    });
    return saving.current;
  }
  async function applyProject(project: EditorProject) {
    session.current++;
    setExported(null);
    setTimeline(timelineSchema.parse(project.timeline));
    setProjectId(project.id);
    setRevision(project.revision);
    setAccess(project.access || "owner");
    setMedia(project.media);
    setSelectedId(null);
    setTime(0);
    setPlaying(false);
    setConflict(false);
    setTranscription(null);
    setCaptionFeedback(null);
    dirty.current = false;
    undoStack.current = [];
    redoStack.current = [];
    setHistoryVersion((v) => v + 1);
    setSaveState(
      project.access === "read"
        ? "Read-only access"
        : project.access === "write"
          ? "Shared · write access"
          : "All changes saved",
    );
    current.current = {
      ...current.current,
      access: project.access || "owner",
      timeline: project.timeline,
      projectId: project.id,
      revision: project.revision,
      media: project.media,
      conflict: false,
    };
    window.history.replaceState(
      null,
      "",
      host.projectUrl(project.id),
    );
  }
  async function loadProject(id: string) {
    try {
      setBusy("Opening project…");
      await applyProject(
        await editorRequest<EditorProject>(`/api/video-editor/${id}`),
      );
      setOpenProjects(false);
    } catch (e) {
      showError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function saveForAudioAnalysis() {
    if (current.current.access === "read") throw new Error("This project is read-only.");
    await saveCurrent(); if (dirty.current && !current.current.conflict) await saveCurrent();
    if (dirty.current || current.current.conflict || !current.current.projectId) throw new Error("Save the current project and resolve any editing conflict first.");
    return { id: current.current.projectId, revision: current.current.revision };
  }
  async function saveForCloud(): Promise<SavedCloudProject> {
    if (host.cloudGeneration?.ownerOnly && current.current.access !== "owner") throw new Error("Only the project owner can generate and attach Cloud shots.");
    if (current.current.access === "read") throw new Error("This project is read-only.");
    await saveCurrent(); if (dirty.current && !current.current.conflict) await saveCurrent();
    if (dirty.current || current.current.conflict || !current.current.projectId) throw new Error("Save the current project and resolve any editing conflict first.");
    return { id: current.current.projectId, revision: current.current.revision };
  }
  async function createCloudShot() {
    if (host.cloudGeneration?.ownerOnly && current.current.access !== "owner") throw new Error("Only the project owner can generate and attach Cloud shots.");
    if (current.current.access === "read") throw new Error("This project is read-only.");
    const timeline = current.current.timeline, track = timeline.tracks.find(track => track.kind === "visual" && !track.locked && !track.hidden);
    if (!track || timeline.mode === "audiobook") throw new Error("Choose an unlocked visual track in a video project.");
    const id = newId();
    if (!commit({ ...timeline, version: 2, clips: [...timeline.clips, clipSchema.parse({ id, trackId: track.id, kind: "shot", name: "Planned Cloud shot", start: timelineDuration(timeline), duration: 5, shot: { prompt: "Describe the scene you want to create." } })] })) throw new Error("The shot could not be added.");
    setSelectedId(id); await saveForCloud(); return id;
  }
  async function saveCloudShot(id: string, prompt: string, model: string, failedTaskId?: string) {
    if (host.cloudGeneration?.ownerOnly && current.current.access !== "owner") throw new Error("Only the project owner can generate and attach Cloud shots.");
    const timeline = current.current.timeline, clip = timeline.clips.find(clip => clip.id === id);
    if (current.current.access === "read" || !clip?.shot || clip.kind !== "shot" || timeline.tracks.find(track => track.id === clip.trackId)?.locked) throw new Error("Choose an unlocked planned shot.");
    const failedTake = Boolean(failedTaskId && failedTaskId === clip.shot.taskId && clip.shot.status !== "completed" && !clip.shot.resultAssetId);
    if (!["planned", "failed"].includes(clip.shot.status) && !failedTake) throw new Error("This shot already has a take. Recover it or add a new planned shot.");
    if (clip.shot.prompt !== prompt || clip.shot.model !== model || failedTake) {
      if (!commit({ ...timeline, clips: timeline.clips.map(item => item.id === id ? { ...item, shot: { ...clip.shot!, prompt, model, ...(failedTake ? { status: "failed" as const, taskId: undefined } : {}) } } : item) })) throw new Error("The scene could not be saved.");
    }
    return saveForCloud();
  }
  async function acceptCloudProject(project: EditorProject, saved: SavedCloudProject) {
    if (current.current.projectId !== saved.id || current.current.revision !== saved.revision || dirty.current) throw new Error("The Cloud result is saved. Your montage changed while the request ran; review the saved revision before replacing your current edits.");
    await applyProject(project); await saveDraft(draftKey, { ...current.current, dirty: false });
  }
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const draft = await loadDraft(draftKey) ?? (host.legacyDraftKey ? await loadDraft(host.legacyDraftKey(userId)) : undefined);
        if (cancelled) return;
        const savedProject =
          userId && (initialProjectId.current || draft?.projectId)
            ? await editorRequest<EditorProject>(
                `/api/video-editor/${initialProjectId.current || draft!.projectId}`,
              )
            : null;
        if (savedProject) {
          setAccess(savedProject.access || "owner");
          current.current.access = savedProject.access || "owner";
        }
        if (
          savedProject?.access !== "read" &&
          draft &&
          // A reload can interrupt the client's draft acknowledgement after the
          // server has saved it. Prefer that identical saved revision over a stale dirty draft.
          (!savedProject || JSON.stringify(timelineSchema.parse(draft.timeline)) !== JSON.stringify(savedProject.timeline)) &&
          (!initialProjectId.current ||
            draft.projectId === initialProjectId.current) &&
          (draft.dirty || !draft.projectId || !userId)
        ) {
          const restored = await Promise.all(
            draft.media.map(async (m) => {
              if (!m.id.startsWith("local:"))
                return userId
                  ? (
                      await editorRequest<{ media: EditorMedia }>(
                        `/api/video-editor/media?id=${m.id}${draft.projectId && savedProject && timelineMediaIds(savedProject.timeline).includes(m.id) ? `&project=${draft.projectId}` : ""}`,
                      )
                    ).media
                  : m;
              const file = await loadLocalFile(m.id);
              if (!file)
                throw new Error(
                  `Missing local file: ${m.name}. Re-upload it to replace the clip.`,
                );
              const url = URL.createObjectURL(file);
              objectUrls.current.push(url);
              return { ...m, url };
            }),
          );
          if (cancelled) return;
          const restoredTimeline = timelineSchema.parse(draft.timeline);
          setTimeline(restoredTimeline);
          setProjectId(draft.projectId);
          setRevision(draft.revision);
          setMedia(restored);
          dirty.current = draft.dirty;
          current.current = {
            ...current.current,
            timeline: restoredTimeline,
            projectId: draft.projectId,
            revision: draft.revision,
            media: restored,
          };
          setSaveState("Recovered browser draft");
        } else if (initialProjectId.current || (draft?.projectId && userId))
          await applyProject(
            savedProject ||
              (await editorRequest<EditorProject>(
                `/api/video-editor/${initialProjectId.current || draft!.projectId!}`,
              )),
          );
        else setSaveState(userId ? "Ready to create" : "Saved in this browser");
      } catch (e) {
        showError((e as Error).message);
      } finally {
        if (!cancelled) {
          setReady(true);
          current.current.ready = true;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!ready || readOnly) return;
    const timeout = setTimeout(() => {
      void saveDraft(draftKey, {
        ...current.current,
        dirty: dirty.current,
      }).catch((e) =>
        showError(`Browser draft could not be saved: ${e.message}`),
      );
      const pending = saving.current;
      if (pending)
        void pending.then(() => {
          if (dirty.current) void saveCurrent();
        });
      else void saveCurrent();
    }, 1400);
    return () => clearTimeout(timeout);
  }, [timeline, media, ready, readOnly]);
  useEffect(() => {
    if (!ready) return;
    // Poll only the metadata when clean; a dirty draft is never overwritten by an agent.
    const timer = setInterval(() => {
      const state = current.current;
      if (
        !state.projectId ||
        !userId ||
        dirty.current ||
        saving.current ||
        playing ||
        busy ||
        generation ||
        exportOpen
      )
        return;
      void editorRequest<EditorProject>(`/api/video-editor/${state.projectId}`)
        .then((result) => {
          if (
            !dirty.current &&
            current.current.projectId === result.id &&
            (result.revision > current.current.revision ||
              result.access !== current.current.access)
          ) {
            void applyProject(result);
            setNotice("Project updated by another tab or agent.");
          }
        })
        .catch((e) => {
          if (current.current.projectId !== state.projectId) return;
          if (e.status === 403 || e.status === 404) {
            setAccess("read");
            current.current.access = "read";
            setSaveState("Access removed");
            setNotice("Your access changed. Open another project to continue.");
          }
        });
    }, 12000);
    return () => clearInterval(timer);
  }, [ready, userId, playing, busy, generation, exportOpen, productionOpen]);
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (dirty.current || progress !== null) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [progress]);
  useEffect(
    () => () => {
      objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
      exportAbort.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== iframe.current?.contentWindow ||
        event.data?.type !== "v4v:editor:asset" ||
        typeof event.data.assetId !== "string"
      )
        return;
      void fetchMedia(event.data.assetId);
      setGeneration(null);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [generation]);
  useEffect(() => {
    const handler = (event: ClipboardEvent) => {
      if (
        generation ||
        productionOpen ||
        exportOpen ||
        openProjects ||
        sharing ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input,textarea,[contenteditable=true]"))
      )
        return;
      const files = Array.from(event.clipboardData?.files || []);
      if (files.length) {
        event.preventDefault();
        uploadFiles(files);
      }
    };
    document.addEventListener("paste", handler);
    return () => document.removeEventListener("paste", handler);
  }, [generation, exportOpen, openProjects, sharing, productionOpen]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (progress === null) {
          setGeneration(null);
          setExportOpen(false);
          setOpenProjects(false);
        }
        return;
      }
      if (
        generation ||
        productionOpen ||
        exportOpen ||
        openProjects ||
        sharing ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveCurrent();
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "z"
      ) {
        event.preventDefault();
        history(event.shiftKey ? "redo" : "undo");
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "a"
      ) {
        event.preventDefault();
        setSelection(timeline.clips.map((c) => c.id));
      } else if (event.code === "Space") {
        event.preventDefault();
        if (timelineDuration(timeline)) {
          if (time >= timelineDuration(timeline)) setTime(0);
          setPlaying((p) => !p);
        }
      } else if (event.key.toLowerCase() === "s") split();
      else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        removeSelected();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        seek(time + 1 / timeline.fps);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        seek(time - 1 / timeline.fps);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    timeline,
    selection,
    time,
    generation,
    exportOpen,
    productionOpen,
    openProjects,
    sharing,
    progress,
  ]);
  useEffect(() => {
    if (!(generation || exportOpen || openProjects)) return;
    const previous = document.activeElement as HTMLElement | null;
    const focus = setTimeout(
      () => modal.current?.querySelector<HTMLElement>("button,input")?.focus(),
      50,
    );
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !modal.current) return;
      const elements = [
        ...modal.current.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input,select,textarea,a[href],iframe",
        ),
      ].filter((e) => e.offsetParent !== null);
      const first = elements[0],
        last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      clearTimeout(focus);
      document.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [generation, exportOpen, openProjects, sharing, productionOpen]);
  function openGenerator(moduleId: string) {
    if (!host.capabilities.generation) { showError("Connect a generation provider to create new media."); return; }
    if (current.current.access === "read") return;
    setPlaying(false);
    if (host.cloudGeneration) { setPanel("generate"); setReplaceId(null); return; }
    setGeneration(`${buildLabHref(moduleId)}&embed=editor`);
  }
  async function listProjects(offset = 0, scope = projectScope) {
    try {
      const result = await editorRequest<{
        projects: typeof projects;
        nextOffset: number | null;
      }>(`/api/video-editor?offset=${offset}&scope=${scope}`);
      setProjects((old) =>
        offset ? [...old, ...result.projects] : result.projects,
      );
      setProjectCursor(result.nextOffset);
    } catch (e) {
      showError((e as Error).message);
    }
  }
  async function newProject() {
    await saveCurrent();
    if (userId && dirty.current) {
      showError(
        "Save or download your current project before starting a new one.",
      );
      return;
    }
    if (!userId && timeline.clips.length)
      downloadBlob(
        new Blob([JSON.stringify(timeline, null, 2)], {
          type: "application/json",
        }),
        "timeline-backup.json",
      );
    session.current++;
    const next = { ...emptyTimeline(), title: uiT("Untitled film") };
    setExported(null);
    setTimeline(next);
    setMedia([]);
    setProjectId(null);
    setRevision(0);
    setAccess("owner");
    setSelectedId(null);
    setTime(0);
    setPlaying(false);
    setConflict(false);
    setOpenProjects(false);
    setTranscription(null);
    setCaptionFeedback(null);
    undoStack.current = [];
    redoStack.current = [];
    dirty.current = true;
    editVersion.current++;
    current.current = {
      ...current.current,
      access: "owner",
      timeline: next,
      media: [],
      projectId: null,
      revision: 0,
      conflict: false,
    };
    window.history.replaceState(null, "", host.projectUrl());
  }
  async function renderVideo() {
    if (format !== "mp4" && format !== "webm") return;
    setNotice("");
    setProgress(0);
    setPlaying(false);
    exportAbort.current = new AbortController();
    try {
      await saveCurrent();
      // An autosave may have been in flight for an earlier edit. Flush the latest
      // edit once it finishes; conflicts still stop background export explicitly.
      if (dirty.current && !current.current.conflict) await saveCurrent();
      const snapshot = current.current;
      const timelineSnapshot = JSON.stringify(snapshot.timeline);
      const { exportEditorVideo } = await import(
        "../renderer/render.js"
      );
      const backgroundExport = host.exportVideo && (!host.backgroundExportOwnerOnly || snapshot.access === "owner");
      if (backgroundExport && (dirty.current || !snapshot.projectId)) throw new Error("Save the current project before rendering.");
      const render = backgroundExport ? host.exportVideo!.bind(null, snapshot.projectId!, snapshot.revision) : exportEditorVideo;
      const result = await render(snapshot.timeline, snapshot.media, {
        format,
        onProgress: setProgress,
        resolver: host.mediaResolver,
        signal: exportAbort.current.signal,
      });
      const blob = result instanceof Blob ? result : result.blob;
      const url = URL.createObjectURL(blob);
      objectUrls.current.push(url);
      setExported({
        blob,
        url,
        timelineSnapshot,
        assetId: result instanceof Blob ? undefined : result.assetId,
        filename: (!(result instanceof Blob) && result.filename) || `${snapshot.timeline.title.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 80) || "video"}.${format}`,
      });
    } catch (e) {
      showError(
        (e as Error).name === "AbortError"
          ? "Export cancelled. Your timeline is saved."
          : (e as Error).message,
      );
    } finally {
      setProgress(null);
    }
  }
  async function saveResult(share = false) {
    if (!exported) return;
    setBusy(share ? "Preparing share link…" : "Saving to Library…");
    try {
      await saveCurrent();
      if (
        exported.timelineSnapshot !== JSON.stringify(current.current.timeline)
      )
        throw new Error(
          "The timeline changed. Export the current edit before saving or sharing.",
        );
      if (!current.current.projectId || dirty.current)
        throw new Error(
          "Save the project online before saving its video to Library.",
        );
      let assetId = exported.assetId;
      if (!assetId) {
        const body = new FormData();
        body.set("file", exported.blob, exported.filename);
        body.set("revision", String(current.current.revision));
        assetId = (
          await editorRequest<{ assetId: string }>(
            `/api/video-editor/${current.current.projectId}/export`,
            { method: "POST", body },
          )
        ).assetId;
        setExported((e) => (e ? { ...e, assetId } : e));
      }
      if (share) {
        const result = await editorRequest<{ shareUrl: string }>(
          "/api/social-share",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sourceScope: "lab",
              assetId,
              title: timeline.title,
            }),
          },
        );
        setExported((e) =>
          e ? { ...e, assetId, shareUrl: result.shareUrl } : e,
        );
      } else setNotice("Your finished video is saved in Library.");
    } catch (e) {
      showError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const captionSource =
    selected && ["audio", "video"].includes(selected.kind)
      ? selected
      : undefined;
  useEffect(() => {
    setCaptionPrice(null);
    if (
      panel !== "captions" ||
      !host.capabilities.transcription ||
      !captionSource?.assetId ||
      !userId ||
      captionSource.assetId.startsWith("local:")
    )
      return;
    let active = true;
    void editorRequest<{ credits: number }>(
      `/api/video-editor/captions?assetId=${captionSource.assetId}`,
    )
      .then((data) => {
        if (active) setCaptionPrice(data.credits);
      })
      .catch((e) => {
        if (active) { showError(e.message); setCaptionFeedback({ kind: "error", text: e.message }); }
      });
    return () => {
      active = false;
    };
  }, [panel, captionSource?.assetId, userId, host.capabilities.transcription]);
  async function transcribe() {
    if (!captionSource || !captionSource.assetId) return;
    setBusy("Starting transcription…");
    setCaptionFeedback({ kind: "progress", text: "Starting transcription…" });
    try {
      const signature = JSON.stringify([captionSource.assetId, language]);
      if (transcriptionRequest.current?.signature !== signature)
        transcriptionRequest.current = { signature, key: newId() };
      const result = await editorRequest<{ runId: string }>(
        "/api/video-editor/captions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assetId: captionSource.assetId,
            language,
            idempotencyKey: transcriptionRequest.current.key,
          }),
        },
      );
      setCaptionFeedback({ kind: "progress", text: "Transcribing speech. Captions will appear on a new timeline layer when ready." });
      setTranscription({
        runId: result.runId,
        clipId: captionSource.id,
        stylePreset: captionStyle,
        fingerprint: JSON.stringify([
          captionSource.assetId,
          captionSource.trimStart,
          captionSource.start,
          captionSource.speed,
          captionSource.duration,
        ]),
      });
    } catch (e) {
      showError((e as Error).message);
      setCaptionFeedback({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    if (!transcription) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await editorRequest<{
          status: string;
          error?: string;
          cues?: Array<{ start: number; end: number; text: string; words?: Array<{ text: string; start: number; end: number }> }>;
        }>(`/api/video-editor/captions?runId=${transcription.runId}`);
        if (cancelled) return;
        if (result.status === "failed") {
          transcriptionRequest.current = null;
          setTranscription(null);
          const message = result.error || "Transcription failed. Check the source and try again.";
          setCaptionFeedback({ kind: "error", text: message });
          showError(message);
          return;
        }
        if (result.status === "succeeded") {
          transcriptionRequest.current = null;
          setTranscription(null);
          if (!result.cues?.length) {
            const message = "Transcription finished without speech captions. Try a clip with clear speech.";
            setCaptionFeedback({ kind: "error", text: message });
            showError(message);
            return;
          }
          const clip = current.current.timeline.clips.find(c => c.id === transcription.clipId);
          try {
            if (!clip || JSON.stringify([clip.assetId, clip.trimStart, clip.start, clip.speed, clip.duration]) !== transcription.fingerprint) {
              throw new Error("The source clip changed. Select the intended source and import the captions below.");
            }
            const next = addCaptions(current.current.timeline, result.cues, clip.id, transcription.stylePreset);
            const added = next.clips.filter(c => !current.current.timeline.clips.some(old => old.id === c.id));
            if (!commit(next)) throw new Error("Captions could not be added. Check project access and timeline limits, then import them below.");
            seek(added[0].start + Math.min(0.15, added[0].duration / 2));
            setCaptionFeedback({ kind: "success", text: `Added ${added.length} captions to the Captions layer. Play the clip to review them, or select a caption to edit its text and style.` });
          } catch (error) {
            setSrt(JSON.stringify({ version: 1, time_unit: "seconds", cues: result.cues }, null, 2));
            const message = `${(error as Error).message} The transcript is saved in Paste SRT or JSON below; no new generation is needed.`;
            setCaptionFeedback({ kind: "error", text: message });
            showError(message);
          }
          return;
        }
        timer = setTimeout(() => void poll(), 6000);
      } catch (e) {
        if (!cancelled) {
          setCaptionFeedback({ kind: "error", text: `Could not check transcription: ${(e as Error).message} Retrying the status check; no new generation will be started.` });
          timer = setTimeout(() => void poll(), 10000);
        }
      }
    };
    timer = setTimeout(() => void poll(), 5000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [transcription]);

  return (
    <main
      className={s.editor}
      data-mobile-view={mobileView}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          uploadFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept="image/*,video/*,audio/*"
        onChange={(e) => {
          uploadFiles(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <input
        ref={srtInput}
        type="file"
        hidden
        accept=".srt,.json,text/plain,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void file.text().then(setSrt);
          e.target.value = "";
        }}
      />
      <input
        ref={projectInput}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file)
            void file
              .text()
              .then(async (text) => {
                const next = timelineSchema.parse(JSON.parse(text));
                const ids = timelineMediaIds(next);
                const resolved = await Promise.all(
                  ids.map(async (id) => {
                    const existing = current.current.media.find(
                      (m) => m.id === id,
                    );
                    if (existing) return existing;
                    if (id.startsWith("local:")) {
                      const blob = await loadLocalFile(id);
                      if (!blob)
                        throw new Error(
                          "This backup needs local files from its original browser. Upload them and replace the missing media.",
                        );
                      const url = URL.createObjectURL(blob);
                      objectUrls.current.push(url);
                      const kind = blob.type.split(
                        "/",
                      )[0] as EditorMedia["kind"];
                      return {
                        id,
                        kind,
                        url,
                        name: "Restored media",
                        ...(await probeLocalMedia(blob, kind)),
                      };
                    }
                    return (
                      await editorRequest<{ media: EditorMedia }>(
                        `/api/video-editor/media?id=${id}`,
                      )
                    ).media;
                  }),
                );
                setMedia(resolved);
                setSelection([]);
                commit(next);
              })
              .catch((e) => showError(e.message));
          e.target.value = "";
        }}
      />
      <header className={s.header}>
        {host.brand}
        <span className={s.headerDivider} />
        <div className={s.projectTitle}>
          <input
            aria-label={uiT("Project title")}
            readOnly={readOnly}
            value={timeline.title}
            maxLength={160}
            onChange={(e) => {
              if (e.target.value.trim())
                commit((t) => ({ ...t, title: e.target.value }));
            }}
          />
          <span>
            <i className={conflict ? s.warningDot : s.savedDot} />
            {<EditorMessage text={saveState} />}
          </span>
        </div>
        <div className={s.headerActions}>
          <button
            className={s.iconButton}
            title={uiT("Undo (Ctrl/⌘ Z)")}
            aria-label={uiT("Undo")}
            disabled={readOnly || !undoStack.current.length}
            onClick={() => history("undo")}
          >
            <Icon name="undo" />
          </button>
          <button
            className={s.iconButton}
            title={uiT("Redo")}
            aria-label={uiT("Redo")}
            disabled={readOnly || !redoStack.current.length}
            onClick={() => history("redo")}
          >
            <Icon name="redo" />
          </button>
          <span className={s.headerDivider} />
          <button
            className={s.secondaryButton}
            onClick={() => {
              setOpenProjects(true);
              if (userId) void listProjects();
            }}
          >
            <Icon name="folder" size={16} />
            <span><EditorMessage text={"Projects"} /></span>
          </button>
          {host.productionTools && userId && access === "owner" && timeline.mode !== "audiobook" ? (
            <button type="button" className={s.secondaryButton} aria-label={uiT("Production tools")} title={uiT("Production tools")}
              disabled={!ready || Boolean(busy)} onClick={() => { setPlaying(false); setProductionOpen(true); }}>
              <Icon name="settings" size={16} /><span><EditorMessage text={"Production tools"} /></span>
            </button>
          ) : null}
          {host.capabilities.sharing && userId && access === "owner" ? (
            <button
              className={s.secondaryButton}
              aria-label={uiT("Share project")}
              title={uiT("Share project")}
              disabled={!ready || Boolean(busy)}
              onClick={async () => {
                await saveCurrent();
                if (!current.current.projectId) {
                  dirty.current = true;
                  await saveCurrent();
                }
                if (current.current.projectId && !dirty.current)
                  setSharing(true);
              }}
            >
              <Icon name="share" size={16} />
              <span><EditorMessage text={"Share project"} /></span>
            </button>
          ) : null}
          {host.hookVariants && timeline.mode !== "audiobook" ? <button className={s.secondaryButton} disabled={readOnly || !timeline.clips.length || !ready || Boolean(busy)} onClick={() => { setPlaying(false); setHookOpen(true); setExportOpen(true); }}><EditorMessage text={"3 more hooks"} /></button> : null}
          <button
            className={s.primaryButton}
            disabled={readOnly || !timeline.clips.length || !ready}
            onClick={() => {
              setPlaying(false); setHookOpen(false);
              if (timeline.mode === "audiobook" && (format === "mp4" || format === "webm")) setFormat("mp3");
              setExportOpen(true);
            }}
          >
            <Icon name="download" size={16} />
            {timeline.mode === "audiobook" ? uiT("Export audio") : uiT("Export video")}
          </button>
        </div>
      </header>
      {notice ? (
        <div className={s.notice} role="status">
          <span>{<EditorMessage text={notice} />}</span>
          {conflict && projectId ? (
            <>
              <button
                onClick={() =>
                  downloadBlob(
                    new Blob([JSON.stringify(timeline, null, 2)], {
                      type: "application/json",
                    }),
                    "local-timeline.json",
                  )
                }
              ><EditorMessage text={"Download my edits"} /></button>
              <button onClick={() => void loadProject(projectId)}><EditorMessage text={"Reload saved project"} /></button>
            </>
          ) : null}
          <button aria-label={uiT("Dismiss message")} onClick={() => setNotice("")}>
            <Icon name="close" size={15} />
          </button>
        </div>
      ) : null}
      {busy ? (
        <div className={s.busy} role="status">
          <span className={s.spinner} />
          {<EditorMessage text={busy} />}
        </div>
      ) : null}
      <nav className={s.mobileTabs} aria-label={uiT("Editor panels")}>
        {(["media", "preview", "properties"] as const).map((view) => (
          <button
            key={view}
            className={mobileView === view ? s.activeTab : ""}
            onClick={() => setMobileView(view)}
          >
            {view === "media"
              ? uiT("Media & tools")
              : view === "preview"
                ? uiT("Preview")
                : uiT("Properties")}
          </button>
        ))}
      </nav>
      <div className={s.workspace}>
        <nav className={s.toolRail} aria-label={uiT("Editor tools")}>
          {(
            [
              { id: "media", icon: "media", name: "Media" },
              { id: "creative", icon: "layers", name: "Design" },
              { id: "generate", icon: "sparkle", name: "Generate" },
              { id: "text", icon: "text", name: "Text" },
              { id: "captions", icon: "captions", name: "Captions" },
              { id: "audio", icon: "music", name: "Audio" },
            ] as const
          ).filter(tool => (tool.id !== "generate" || host.capabilities.generation) && (tool.id !== "creative" || host.capabilities.creative)).map((tool) => (
            <button
              key={tool.id}
              disabled={readOnly}
              className={panel === tool.id ? s.activeTool : ""}
              onClick={() => {
                setPanel(tool.id);
                setMobileView("media");
              }}
            >
              <Icon name={tool.icon} size={21} />
              <span>{<EditorMessage text={tool.name} />}</span>
            </button>
          ))}
          <a href={host.agentUrl} className={s.agentLink} title={uiT("Build with an AI agent")}>
            <Icon name="help" size={21} />
            <span><EditorMessage text={"MCP"} /></span>
          </a>
        </nav>
        <aside className={s.mediaPanel}>
          {readOnly ? (
            <p className={s.panelMessage}><EditorMessage text={"Read-only project. You can play the preview, select clips and inspect the timeline."} /></p>
          ) : null}
          <fieldset className={s.readOnlyFields} disabled={readOnly}>
            {replaceId ? (
              <div className={s.replacing}><EditorMessage text={"Choose a replacement for the selected clip."} /><button
                  onClick={() => {
                    setReplaceId(null);
                    current.current.replaceId = null;
                  }}
                ><EditorMessage text={"Cancel"} /></button>
              </div>
            ) : null}
            {panel === "media" ? (
              <>
              {timeline.mode === "audiobook" ? <div className={s.audioPlacement}>
                <label className={s.field}><span><EditorMessage text={"Audio destination"} /></span><select aria-label={uiT("Audio destination")} value={audioTrack} onChange={event => setAudioTrack(event.target.value)}>
                  {timeline.tracks.filter(track => track.kind === "audio" && !track.locked).map(track => <option key={track.id} value={track.id}>{track.name}</option>)}
                </select></label>
                <label className={s.checkField}><input type="checkbox" checked={appendAudio} onChange={event => setAppendAudio(event.target.checked)} /><EditorMessage text={"Append audio in sequence"} /></label>
                <p className={s.mutedHint}>{appendAudio ? uiT("Files are added in selection order at the end of this layer.") : uiT("Audio is inserted at the playhead. Drag clips to overlap voices.")}</p>
              </div> : null}
              {host.capture && userId && timeline.mode !== "audiobook" ? <CapturePanel key={projectId || "draft"} onBrandFont={customFont => { commit(t => applyEditorOperations(t, [{ type: "set_brand", brand: { ...t.brand, customFont } }])); }} onCapture={result => {
                if (current.current.access === "read") throw new Error("This project is read-only. Captured files remain in Library.");
                const screen = result.media.find(item => item.id === result.screen.assetId);
                if (!screen) throw new Error("Captured screen was not returned.");
                const base = current.current.timeline, track = base.tracks.find(t => t.kind === "visual" && !t.locked);
                if (!track) throw new Error("Add an unlocked visual layer. Captured files remain in Library.");
                const next = addMediaClip(base, screen, current.current.time, track.id), clip = next.clips[next.clips.length - 1];
                next.version = 2; clip.kind = "capture"; clip.capture = result.screen.capture;
                const media = [...current.current.media.filter(item => !result.media.some(value => value.id === item.id)), ...result.media];
                current.current.media = media; setMedia(media);
                if (commit(next)) { setSelectedId(clip.id); setReplaceId(null); current.current.replaceId = null; setMobileView("preview"); }
              }} /> : null}
              {access !== "read" && timeline.mode !== "audiobook" ? <ScreenPreparationPanel media={media} onSave={saveFlattenedScreen} /> : null}
              <EditorLibrary
                authenticated={Boolean(userId)}
                media={media}
                onUse={(id) => void fetchMedia(id)}
                onUpload={() => fileInput.current?.click()}
                onError={showError}
              />
              </>
            ) : null}
            {panel === "creative" ? <CreativePanel onAgent={requestCreativeAgent} timeline={timeline} selectedIds={selectedIds} media={media} time={time} onTimeline={commit} onSelect={setSelectedId} onError={showError} guides={safeGuides} onGuides={setSafeGuides} onSeek={seek} /> : null}
            {panel === "audio" ? <>{host.silenceAnalysis ? <SilencePanel timeline={timeline} selectedId={selectedId || undefined} readOnly={access === "read"} onSave={saveForAudioAnalysis} onTimeline={commit} onSeek={seek} onError={showError} /> : null}<MusicPanel timeline={timeline} readOnly={access === "read"} onSave={saveForAudioAnalysis} onProject={acceptCloudProject} onError={showError} />{host.duckingAnalysis ? <AudioDuckingPanel timeline={timeline} readOnly={access === "read"} onSave={saveForAudioAnalysis} onTimeline={commit} onSeek={seek} onError={showError} /> : null}{host.localSpeech ? <VoicePanel onUse={item => useMedia(item, undefined, "voice")} /> : null}<EditorAudioPanel timeline={timeline} media={media} authenticated={Boolean(userId)} onTimeline={changes => {
              if (commit(t => ({ ...t, ...changes })) && changes.mode === "audiobook") setFormat("mp3");
            }} onCover={chooseCover} onUploadCover={uploadCover} onError={showError} /></> : null}
            {panel === "generate" ? host.cloudGeneration ? host.cloudGeneration.ownerOnly && access !== "owner" ? <section><h2><EditorMessage text={"Cloud shots"} /></h2><p><EditorMessage text={"Only the project owner can generate and attach Cloud shots."} /></p></section> : <CloudShotPanel key={projectId || "new"} projectId={projectId} timeline={timeline} onCreate={createCloudShot} onSave={saveForCloud} onSaveShot={saveCloudShot} onUpdated={acceptCloudProject} /> : (
              <>
                <div className={s.panelHeading}>
                  <h2><EditorMessage text={"Make something new"} /></h2>
                </div>
                <p className={s.panelIntro}><EditorMessage text={"From an idea to the next scene. Create with the models in your Lab."} /></p>
                <div className={s.generationList}>
                  {[
                    {
                      module: DEFAULT_LAB_MODULE_ID,
                      icon: "video",
                      title: "Video clip",
                      text: "Give your next scene a beginning.",
                    },
                    {
                      module: "image.text_to_image",
                      icon: "media",
                      title: "Image",
                      text: "A new world, product shot, or background.",
                    },
                    {
                      module: "ai.music",
                      icon: "music",
                      title: "Music & sound",
                      text: "Find the feeling of your film.",
                    },
                    {
                      module: "ai.gemini_3_8_flash_tts",
                      icon: "voice",
                      title: "Voiceover",
                      text: "Give your story a voice.",
                    },
                  ].map((g) => (
                    <button
                      key={g.module}
                      onClick={() => openGenerator(g.module)}
                    >
                      <span className={s.generateIcon}>
                        <Icon name={g.icon} size={22} />
                      </span>
                      <span>
                        <strong>{<EditorMessage text={g.title} />}</strong>
                        <small>{<EditorMessage text={g.text} />}</small>
                      </span>
                      <Icon name="arrow" size={17} />
                    </button>
                  ))}
                </div>
                <p className={s.mutedHint}><EditorMessage text={"Uses your existing models and credits. Review the cost in Lab before generating, then add the result to your timeline."} /></p>
              </>
            ) : null}
            {panel === "text" ? (
              <>
                <div className={s.panelHeading}>
                  <h2><EditorMessage text={"Say it your way"} /></h2>
                </div>
                <p className={s.panelIntro}><EditorMessage text={"Add a title, a call to action, or a caption. Edit the words and style on the right."} /></p>
                <button
                  className={s.titlePreset}
                  onClick={() => addTitle("Your story.\nYour way.")}
                >
                  <b><EditorMessage text={"Your story."} /><br /><EditorMessage text={"Your way."} /></b>
                  <span><EditorMessage text={"Add a title"} /><Icon name="plus" size={16} />
                  </span>
                </button>
                <button
                  className={s.subtitlePreset}
                  onClick={() =>
                    addTitle("A little context goes a long way.", true)
                  }
                ><EditorMessage text={"A little context goes a long way."} /><span><EditorMessage text={"Add a subtitle"} /></span>
                </button>
                <button
                  className={s.secondaryButton}
                  onClick={() => {
                    setPanel("media");
                    fileInput.current?.click();
                  }}
                >
                  <Icon name="upload" size={16} /><EditorMessage text={"Add your logo"} /></button>
                <p className={s.mutedHint}><EditorMessage text={"Upload a transparent PNG, move it to an overlay layer, and adjust its size in Clip properties."} /></p>
              </>
            ) : null}
            {panel === "captions" ? (
              <>
                <div className={s.panelHeading}>
                  <h2><EditorMessage text={"Every word, on screen"} /></h2>
                </div>
                <p className={s.panelIntro}>
                  {host.transcriptionDescription || "Turn a voiceover or a clip’s speech into editable captions with Gemini 3.5 Transcribe."}
                </p>
                <div className={s.captionSource}>
                  <Icon name="voice" />
                  <span>
                    {captionSource?.name || "Select an audio or video clip"}
                  </span>
                </div>
                <TextStylePicker captionsOnly value={captionStyle} onChange={setCaptionStyle} />
                <label className={s.field}>
                  <span><EditorMessage text={"Language"} /></span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    {!host.localSpeech ? <option value="auto">{uiT("Detect automatically")}</option> : null}
                    <option value="uk">{uiT("Ukrainian")}</option>
                    <option value="en">{uiT("English")}</option>
                    {!host.localSpeech ? <><option value="es">{uiT("Spanish")}</option>
                    <option value="de">{uiT("German")}</option>
                    <option value="fr">{uiT("French")}</option>
                    <option value="pl">{uiT("Polish")}</option></> : null}
                  </select>
                </label>
                <button
                  className={s.primaryButton}
                  disabled={
                    !host.capabilities.transcription ||
                    !userId ||
                    !captionSource ||
                    captionPrice === null ||
                    Boolean(transcription) ||
                    Boolean(busy)
                  }
                  onClick={() => void transcribe()}
                >
                  <Icon name="sparkle" size={16} />
                  {transcription
                    ? uiT("Transcribing…")
                    : uiT("Generate captions{p0}", {p0: String(captionPrice !== null ? ` · ${captionPrice} credits` : "")})}
                </button>
                {captionFeedback ? (
                  <div className={s.captionFeedback} data-kind={captionFeedback.kind} role={captionFeedback.kind === "error" ? "alert" : "status"}>
                    <strong>{captionFeedback.kind === "success" ? uiT("Captions added") : captionFeedback.kind === "error" ? uiT("Caption generation needs attention") : uiT("Generating captions")}</strong>
                    <p>{captionFeedback.text}</p>
                  </div>
                ) : null}
                {!host.capabilities.transcription ? <p className={s.mutedHint}><EditorMessage text={"Import a transcript with real word timings, or an SRT file. Local speech providers can be configured separately."} /></p> : !userId ? (
                  <p className={s.mutedHint}><EditorMessage text={"Sign in to generate captions. You can import SRT below."} /></p>
                ) : (
                  <p className={s.mutedHint}><EditorMessage text={"Transcribes the original source; captions follow this clip’s trim and speed."} /></p>
                )}
                <div className={s.fieldDivider}><EditorMessage text={"Or import your captions"} /></div>
                <p className={s.mutedHint}><EditorMessage text={"JSON from Lab preserves word timings. New captions use large text and up to 3 words per phrase; SRT keeps its original lines."} /></p>
                <button
                  className={s.secondaryButton}
                  onClick={() => srtInput.current?.click()}
                >
                  <Icon name="upload" size={16} /><EditorMessage text={"Import SRT or JSON"} /></button>
                <label className={s.field}>
                  <span><EditorMessage text={"Paste SRT or JSON"} /></span>
                  <textarea
                    value={srt}
                    onChange={(e) => setSrt(e.target.value)}
                    rows={6}
                    placeholder={
                      uiT("1\n00:00:00,000 --> 00:00:02,000\nYour first line")
                    }
                  />
                </label>
                <button
                  className={s.secondaryButton}
                  disabled={!srt.trim()}
                  onClick={() => {
                    try {
                      const next = addCaptions(timeline, parseCaptionImport(srt), captionSource?.id, captionStyle);
                      const added = next.clips.filter(clip => !timeline.clips.some(old => old.id === clip.id));
                      if (commit(next)) {
                        setSrt("");
                        seek(added[0].start + Math.min(0.15, added[0].duration / 2));
                        setCaptionFeedback({ kind: "success", text: `Added ${added.length} captions. Play to review the spoken-word effects, or select a caption to edit its words and style.` });
                      }
                    } catch (e) {
                      showError((e as Error).message);
                    }
                  }}
                ><EditorMessage text={"Add captions to timeline"} /></button>
                <button
                  className={s.textButton}
                  onClick={() =>
                    downloadBlob(
                      new Blob([toSrt(timeline)], { type: "text/plain" }),
                      `${timeline.title}.srt`,
                    )
                  }
                ><EditorMessage text={"Download captions as SRT"} /></button>
              </>
            ) : null}
          </fieldset>
        </aside>
        <section className={s.previewColumn}>
          <div className={s.previewHeader}>
            <span>
              <i /><EditorMessage text={"Preview"} /></span>
            <div className={s.previewActions}>
              <button
                type="button"
                className={s.playButton}
                aria-label={playing ? uiT("Pause") : uiT("Play")}
                disabled={!timeline.clips.length}
                onClick={() => {
                  if (!playing && time >= timelineDuration(timeline)) seek(0);
                  setPlaying(!playing);
                }}
              >
                <Icon name={playing ? "pause" : "play"} size={16} />
                {playing ? <EditorMessage text={"Pause"} /> : <EditorMessage text={"Play"} />}
              </button>
              <button onClick={() => setSelectedId(null)}>
                {timeline.width === timeline.height
                  ? "1:1"
                  : timeline.width > timeline.height
                    ? "16:9"
                    : "9:16"}
                <Icon name="settings" size={14} />
              </button>
            </div>
          </div>
          <EditorPreview
            safeArea={safeGuides ? safeArea : undefined}
            timeline={timeline}
            media={media}
            time={time}
            playing={playing}
            seekVersion={seekVersion}
            selected={readOnly ? undefined : selected}
            onTime={setTime}
            onPlaying={setPlaying}
            onError={showError}
            onTransform={(changes) =>
              selectedId && updateClip(selectedId, changes)
            }
          />
          <div className={s.transport}>
            <button
              className={s.iconButton}
              aria-label={uiT("Go to start")}
              onClick={() => seek(0)}
            >
              <Icon name="skip" size={17} />
            </button>
            <span className={s.timecode}>
              {formatTime(time)}
              <span> / {formatTime(timelineDuration(timeline))}</span>
            </span>
            <input
              aria-label={uiT("Seek video")}
              type="range"
              min="0"
              max={timelineDuration(timeline) || 1}
              step={1 / timeline.fps}
              value={time}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <span className={s.previewHint}><EditorMessage text={"Fit"} /></span>
          </div>
        </section>
        <fieldset className={s.readOnlyFields} disabled={readOnly}>
          <EditorInspector
            key={selectedId || "project"}
            timeline={timeline}
            media={media}
            clip={selected}
            onChange={(changes) =>
              selectedId && updateClip(selectedId, changes)
            }
            onTimeline={(changes) => commit((t) => ({ ...t, ...changes }))}
            onReplace={() => {
              setReplaceId(selectedId);
              current.current.replaceId = selectedId;
              setPanel("media");
            }}
            onGenerate={() => {
              setReplaceId(selectedId);
              current.current.replaceId = selectedId;
              openGenerator(
                selected?.kind === "image"
                  ? "image.text_to_image"
                  : selected?.kind === "audio"
                    ? "ai.music"
                    : DEFAULT_LAB_MODULE_ID,
              );
            }}
            onCaptions={() => setPanel("captions")}
          />
        </fieldset>
      </div>
      <EditorTimeline
        readOnly={readOnly}
        timeline={timeline}
        media={media}
        time={time}
        selectedIds={selectedIds}
        onSelect={select}
        onMoveClips={moveClips}
        onSeek={seek}
        onClip={updateClip}
        onTrack={(id, changes) =>
          commit((t) => ({
            ...t,
            tracks: t.tracks.map((track) =>
              track.id === id ? { ...track, ...changes } : track,
            ),
          }))
        }
        onMoveLayer={(id, direction) =>
          commit((t) => {
            const tracks = [...t.tracks],
              index = tracks.findIndex((t) => t.id === id),
              target = Math.max(
                0,
                Math.min(tracks.length - 1, index + direction),
              );
            [tracks[index], tracks[target]] = [tracks[target], tracks[index]];
            return { ...t, tracks };
          })
        }
        onAddTrack={addTrack}
        onDropMedia={(id, at, track) => void fetchMedia(id, at, track)}
        onSplit={split}
        onDelete={removeSelected}
        onDuplicate={duplicate}
      />
      {generation ? (
        <div className={s.modalBackdrop}>
          <div
            className={s.generationModal}
            role="dialog"
            aria-modal="true"
            aria-label={uiT("Generate media in Lab")}
            ref={modal}
          >
            <div className={s.modalHeader}>
              <div>
                <Icon name="sparkle" />
                <strong><EditorMessage text={"Create in Lab"} /></strong>
                <span><EditorMessage text={"Generate, then add your favorite take to the timeline."} /></span>
              </div>
              <button
                aria-label={uiT("Close generation")}
                onClick={() => setGeneration(null)}
              >
                <Icon name="close" />
              </button>
            </div>
            <iframe ref={iframe} src={generation} title={uiT("Lab generation form")} />
          </div>
        </div>
      ) : null}
      {sharing && projectId ? (
        <EditorSharing
          projectId={projectId}
          onClose={() => setSharing(false)}
          onChanged={async () => {
            await applyProject(
              await editorRequest<EditorProject>(
                `/api/video-editor/${projectId}`,
              ),
            );
          }}
          onTransferred={() => {
            setSharing(false);
            setAccess("read");
            current.current.access = "read";
            setSaveState("Ownership transferred");
            setNotice(
              "Ownership transferred. You no longer have access to this project.",
            );
            setOpenProjects(true);
            void listProjects(0, "owned");
            setProjectScope("owned");
          }}
        />
      ) : null}
      {openProjects ? (
        <div className={s.modalBackdrop}>
          <div
            className={s.dialog}
            role="dialog"
            aria-modal="true"
            aria-label={uiT("Editor projects")}
            ref={modal}
          >
            <div className={s.modalHeader}>
              <h2><EditorMessage text={"Your editor projects"} /></h2>
              <button
                aria-label={uiT("Close projects")}
                onClick={() => setOpenProjects(false)}
              >
                <Icon name="close" />
              </button>
            </div>
            <div className={s.dialogBody}>
              <button
                className={s.primaryButton}
                disabled={Boolean(busy)}
                onClick={() => void newProject()}
              >
                <Icon name="plus" size={16} /><EditorMessage text={"New project"} /></button>
              {userId ? (
                <>
                  <div className={s.sharingForm}>
                    <label className={s.field}>
                      <span><EditorMessage text={"Projects"} /></span>
                      <select
                        aria-label={uiT("Project list")}
                        value={projectScope}
                        onChange={(e) => {
                          const scope = e.target.value as "owned" | "shared";
                          setProjectScope(scope);
                          void listProjects(0, scope);
                        }}
                      >
                        <option value="owned">{uiT("My projects")}</option>
                        <option value="shared">{uiT("Shared with me")}</option>
                      </select>
                    </label>
                    <a href="/shared"><EditorMessage text={"Open Shared section"} /></a>
                  </div>
                  <div className={s.projectList}>
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        onClick={async () => {
                          await saveCurrent();
                          if (!dirty.current) void loadProject(p.id);
                          else
                            showError(
                              "Save or download current edits before switching projects.",
                            );
                        }}
                      >
                        <Icon name="video" />
                        <span>
                          <strong>{p.title}</strong>
                          <small>
                            {new Date(p.updatedAt).toLocaleDateString()}
                            {p.access !== "owner"
                              ? ` · ${p.access === "read" ? "Read only" : "Write access"}`
                              : ""}
                          </small>
                        </span>
                        <Icon name="arrow" size={16} />
                      </button>
                    ))}
                    {projectCursor !== null ? (
                      <button onClick={() => void listProjects(projectCursor)}><EditorMessage text={"Load more projects"} /></button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className={s.panelMessage}>
                  <a href="/login?next=/video-editor"><EditorMessage text={"Sign in"} /></a><EditorMessage text={"to save projects online and collaborate with an AI agent. Your current draft stays in this browser."} /></p>
              )}
              <div className={s.fieldDivider}><EditorMessage text={"Project file"} /></div>
              {host.portableBundles && userId ? <>
                <input ref={bundleInput} type="file" accept=".zip,application/zip" hidden onChange={event => {
                  const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
                  if (!file) return;
                  void (async () => {
                    setBusy("Importing project…");
                    try {
                      await saveCurrent();
                      if (dirty.current) throw new Error("Save your current edits before opening another project.");
                      await applyProject(await host.portableBundles!.import(file)); setOpenProjects(false);
                    } catch (error) { showError((error as Error).message); } finally { setBusy(""); }
                  })();
                }} />
                <button className={s.secondaryButton} disabled={Boolean(busy) || !projectId || conflict} onClick={() => {
                  void (async () => {
                    setBusy("Preparing project ZIP…");
                    try {
                      await saveCurrent();
                      if (dirty.current || !current.current.projectId) throw new Error("Save the project before downloading its media bundle.");
                      downloadBlob(await host.portableBundles!.export(current.current.projectId, current.current.revision), `${timeline.title.replace(/[/\\]/g, "-")}.v4v.zip`);
                    } catch (error) { showError((error as Error).message); } finally { setBusy(""); }
                  })();
                }}><EditorMessage text={"Download project with media"} /></button>
                <button className={s.secondaryButton} disabled={Boolean(busy)} onClick={() => bundleInput.current?.click()}><EditorMessage text={"Open project ZIP"} /></button>
                <p className={s.mutedHint}><EditorMessage text={"Move an editable project and its original media between V4V and local Studio. Up to 100 MiB per ZIP."} /></p>
              </> : null}
              <button
                className={s.secondaryButton}
                onClick={() =>
                  downloadBlob(
                    new Blob([JSON.stringify(timeline, null, 2)], {
                      type: "application/json",
                    }),
                    `${timeline.title}.json`,
                  )
                }
              ><EditorMessage text={"Download timeline JSON"} /></button>
              <button
                className={s.secondaryButton}
                disabled={readOnly}
                onClick={() => {
                  projectInput.current?.click();
                  setOpenProjects(false);
                }}
              ><EditorMessage text={"Import timeline JSON"} /></button>
              <p className={s.mutedHint}><EditorMessage text={"Project files reference media in your Library or this browser. They do not include the original media files."} /></p>
            </div>
          </div>
        </div>
      ) : null}
      {productionOpen && userId && access === "owner" && host.productionTools?.({
        timeline, media, prepare: saveForAudioAnalysis, updateProject: applyProject,
        addMedia: items => setMedia(previous => [...new Map([...previous, ...items].map(item => [item.id, item])).values()]),
        close: () => setProductionOpen(false),
      })}
      {exportOpen ? (
        <div className={s.modalBackdrop}>
          <div
            className={`${s.dialog} ${hookOpen ? s.hookDialog : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label={uiT("Export video or audio")}
            ref={modal}
          >
            <div className={s.modalHeader}>
              <h2>
                {hookOpen ? uiT("Three openings, one film") : exported ? uiT("Ready for the world") : uiT("Give your story a home")}
              </h2>
              <button
                aria-label={uiT("Close export")}
                disabled={progress !== null || Boolean(busy)}
                onClick={() => setExportOpen(false)}
              >
                <Icon name="close" />
              </button>
            </div>
            <div className={s.dialogBody}>
              {hookOpen ? <HookVariantsPanel timeline={timeline} media={media} projectId={projectId} revision={revision} prepare={saveForAudioAnalysis} /> : <>
              {exported ? (
                <>
                  <video
                    className={s.exportPreview}
                    src={exported.url}
                    controls
                  />
                  <p className={s.panelIntro}>
                    {exported.filename} ·{" "}
                    {(exported.blob.size / 1024 / 1024).toFixed(1)}<EditorMessage text={"MB"} /></p>
                  <button
                    className={s.primaryButton}
                    onClick={() =>
                      downloadBlob(exported.blob, exported.filename)
                    }
                  >
                    <Icon name="download" size={17} /><EditorMessage text={"Download video"} /></button>
                  <div className={s.exportActions}>
                    <button
                      className={s.secondaryButton}
                      disabled={
                        !userId || Boolean(busy) || Boolean(exported.assetId)
                      }
                      onClick={() => void saveResult()}
                    >
                      <Icon name="save" size={16} />
                      {exported.assetId
                        ? uiT("Saved in Library")
                        : uiT("Save to Library")}
                    </button>
                    {host.capabilities.sharing ? <button
                      className={s.secondaryButton}
                      disabled={!userId || Boolean(busy)}
                      onClick={() => void saveResult(true)}
                    >
                      <Icon name="share" size={16} /><EditorMessage text={"Create share link"} /></button> : null}
                  </div>
                  {!userId ? (
                    <p className={s.mutedHint}><EditorMessage text={"Sign in to save to Library or create a share link."} /></p>
                  ) : null}
                  {exported.shareUrl ? (
                    <label className={s.field}>
                      <span><EditorMessage text={"Your share link"} /></span>
                      <input
                        readOnly
                        value={exported.shareUrl}
                        onFocus={(e) => e.target.select()}
                      />
                      <button
                        className={s.textButton}
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(exported.shareUrl!)
                            .then(() => setNotice("Share link copied."))
                            .catch(() =>
                              setNotice("Select and copy the link above."),
                            )
                        }
                      ><EditorMessage text={"Copy link"} /></button>
                    </label>
                  ) : null}
                </>
              ) : (
                <>
                  <p className={s.panelIntro}><EditorMessage text={"Choose a finished video, an audio mix, or an audiobook with its cover."} /></p>
                  <div className={s.exportSummary}>
                    <strong>{timeline.title}</strong>
                    <span>
                      {timeline.width} × {timeline.height} · {timeline.fps}<EditorMessage text={"fps ·"} />{formatTime(timelineDuration(timeline))}
                    </span>
                  </div>
                  <label className={s.field}>
                    <span><EditorMessage text={"File format"} /></span>
                    <select
                      aria-label={uiT("File format")}
                      disabled={progress !== null}
                      value={format}
                      onChange={(e) =>
                        setFormat(e.target.value as typeof format)
                      }
                    >
                      <option value="mp4">{uiT("MP4 · H.264 + AAC")}</option>
                      <option value="webm">{uiT("WebM · VP9 + Opus")}</option>
                      <option value="mp3">{uiT("MP3 · audio with tags & album cover")}</option>
                      <option value="mp4-cover">{uiT("MP4 with cover · audiobook video")}</option>
                    </select>
                  </label>
                  {format === "mp3" || format === "mp4-cover" ? <>
                    <button className={s.textButton} onClick={() => { setExportOpen(false); setPanel("audio"); setMobileView("media"); }}><EditorMessage text={"Edit audio tags & album cover"} /></button>
                    <EditorAudioExport key={format} format={format} projectId={projectId} revision={revision} allowed={host.capabilities.audioExport && Boolean(userId) && access === "owner"} hasCover={Boolean(timeline.audioSettings?.coverAssetId)} prepare={async () => {
                      await saveCurrent();
                      if (!current.current.projectId || dirty.current || current.current.conflict) throw new Error("Save the project online before exporting audio.");
                      return { projectId: current.current.projectId, revision: current.current.revision };
                    }} />
                  </> : <>
                  <p className={s.mutedHint}>
                    {host.exportVideo && (!host.backgroundExportOwnerOnly || access === "owner") ? (host.backgroundExportDescription || "Your computer renders this video in the background. Use Export again to recover the same saved job after reconnecting.") : uiT("Rendered in your browser. Keep this tab open until export finishes. If MP4 is unavailable on your device, use WebM.")}
                  </p>
                  {progress !== null ? (
                    <div className={s.exportProgress} role="status">
                      <progress max="1" value={progress} />
                      <span><EditorMessage text={"Rendering ·"} />{" "}{Math.round(progress * 100)}%</span>
                      <button
                        className={s.textButton}
                        onClick={() => exportAbort.current?.abort()}
                      ><EditorMessage text={"Cancel export"} /></button>
                    </div>
                  ) : (
                    <button
                      className={s.primaryButton}
                      onClick={() => void renderVideo()}
                    >
                      <Icon name="download" size={17} /><EditorMessage text={"Export"} />{format.toUpperCase()}
                    </button>
                  )}
                  </>}
                </>
              )}
              {notice ? (
                <p className={s.modalNotice} role="status">
                  {<EditorMessage text={notice} />}
                </p>
              ) : null}
              </>}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
