"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState } from "react";
import { snapTimelinePosition } from "../core/snapping.js";
import { sliceAudioEnvelope } from "../core/audio-envelope.js";
import {
  editorMaxSeconds,
  emptyTimeline,
  roundTime,
  timelineDuration,
  type EditorClip,
  type EditorMedia,
  type EditorTrack,
  type Timeline,
} from "../core/schema.js";
import { Icon } from "./EditorIcon.js";
import s from "./editor.module.css";
const defaultTrackNames = Object.fromEntries(emptyTimeline().tracks.map(track => [track.id, track.name]));
export const formatTime = (seconds: number) =>
  `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}:` : ""}${(Math.floor(seconds / 60) % (seconds >= 3600 ? 60 : Infinity))
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toFixed(2).padStart(5, "0")}`;
export function EditorTimeline({
  readOnly = false,
  timeline,
  media,
  time,
  selectedIds,
  onSelect,
  onSeek,
  onClip,
  onMoveClips,
  onTrack,
  onMoveLayer,
  onAddTrack,
  onDropMedia,
  onSplit,
  onDelete,
  onDuplicate,
}: {
  readOnly?: boolean;
  timeline: Timeline;
  media: EditorMedia[];
  time: number;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onMoveClips: (
    moves: Array<{ id: string; start: number; trackId: string }>,
  ) => void;
  onSeek: (time: number) => void;
  onClip: (id: string, changes: Partial<EditorClip>) => void;
  onTrack: (id: string, changes: Partial<EditorTrack>) => void;
  onMoveLayer: (id: string, direction: number) => void;
  onAddTrack: (kind: EditorTrack["kind"]) => void;
  onDropMedia: (id: string, time: number, track: string) => void;
  onSplit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const uiT = useEditorTranslator();

  const [zoom, setZoom] = useState(40);
  const [renamingLayer, setRenamingLayer] = useState<string | null>(null);
  type GhostClip = {
    id: string;
    start: number;
    duration: number;
    trimStart: number;
    trackId?: string;
    offsetY?: number;
  };
  const [ghost, setGhost] = useState<
    | (GhostClip & {
        members?: GhostClip[];
        guide?: number | null;
        valid?: boolean;
      })
    | null
  >(null);
  const scroll = useRef<HTMLDivElement>(null);
  const cleanupGesture = useRef<(() => void) | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => () => cleanupGesture.current?.(), []);
  const length = Math.max(
    20,
    timelineDuration(timeline) + 5,
    ...(ghost?.members || (ghost ? [ghost] : [])).map(
      (c) => c.start + c.duration + 5,
    ),
  );
  const width = Math.max(600, length * zoom);
  const step = zoom < 0.5 ? 300 : zoom < 1 ? 120 : zoom < 3 ? 60 : zoom < 8 ? 15 : zoom < 30 ? 5 : zoom > 65 ? 1 : 2;
  const snap = (value: number, ignoreId?: string) => {
    return snapTimelinePosition(value, timeline, {
      zoom,
      playhead: time,
      excludeClipId: ignoreId,
    }).time;
  };
  const selected = timeline.clips.filter((c) => selectedIds.includes(c.id));
  const isLocked = selected.some(
    (c) => timeline.tracks.find((t) => t.id === c.trackId)?.locked,
  );
  function selectionFor(
    id: string,
    event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean },
  ) {
    if (event.metaKey || event.ctrlKey)
      return selectedIds.includes(id)
        ? selectedIds.filter((selected) => selected !== id)
        : [...selectedIds, id];
    if (event.shiftKey)
      return selectedIds.includes(id) ? selectedIds : [...selectedIds, id];
    return [id];
  }
  function moveClip(
    event: React.PointerEvent<HTMLDivElement>,
    clip: EditorClip,
  ) {
    if (event.button !== 0 || !scroll.current) return;
    event.preventDefault();
    event.stopPropagation();
    cleanupGesture.current?.();
    // Select on pointer down so a newly added member can be dragged immediately.
    // A plain click collapses the selection on release, after ruling out a group drag.
    const modified = event.metaKey || event.ctrlKey || event.shiftKey;
    const ids = modified
      ? selectionFor(clip.id, event)
      : selectedIds.includes(clip.id)
        ? selectedIds
        : [clip.id];
    onSelect(ids);
    suppressClick.current = true;
    const members = timeline.clips.filter((c) => ids.includes(c.id));
    if (!ids.includes(clip.id)) return;
    const canMove = !members.some(
      (c) => timeline.tracks.find((t) => t.id === c.trackId)?.locked,
    );
    const groupStart = Math.min(...members.map((c) => c.start));
    const groupEnd = Math.max(...members.map((c) => c.start + c.duration));
    const originTrackIndex = timeline.tracks.findIndex(
      (t) => t.id === clip.trackId,
    );
    const element = event.currentTarget;
    const container = scroll.current;
    const originRow = element.parentElement!;
    const originX = event.clientX,
      originY = event.clientY;
    // Retain the grabbed point, even when the viewport scrolls during the gesture.
    const offset =
      (originX - originRow.getBoundingClientRect().left) / zoom - clip.start;
    let pointer = { x: originX, y: originY, shift: event.shiftKey };
    let moved = false,
      valid = true,
      frame = 0;
    let next = members.map((c) => ({
      id: c.id,
      start: c.start,
      trackId: c.trackId,
    }));
    const update = () => {
      if (!moved || !canMove) return;
      const viewport = container.getBoundingClientRect();
      const destination = [
        ...container.querySelectorAll<HTMLElement>("[data-editor-track]"),
      ].find((row) => {
        const rect = row.getBoundingClientRect();
        return pointer.y >= rect.top && pointer.y < rect.bottom;
      });
      const track = timeline.tracks.find(
        (t) => t.id === destination?.dataset.editorTrack,
      );
      const trackDelta =
        timeline.tracks.findIndex((t) => t.id === track?.id) - originTrackIndex;
      const destinations = members.map(
        (c) =>
          timeline.tracks[
            timeline.tracks.findIndex((t) => t.id === c.trackId) + trackDelta
          ],
      );
      valid = Boolean(
        pointer.y >= viewport.top + 28 &&
          pointer.y < viewport.bottom &&
          destination &&
          track &&
          destinations.every(
            (target, i) =>
              target &&
              !target.locked &&
              target.kind ===
                (members[i].kind === "audio"
                  ? "audio"
                  : members[i].kind === "text"
                    ? "text"
                    : "visual"),
          ),
      );
      if (!valid || !destination || !track) {
        setGhost((old) => (old ? { ...old, valid: false, guide: null } : old));
        return;
      }
      const rect = destination.getBoundingClientRect();
      const snapped = snapTimelinePosition(
        (pointer.x - rect.left) / zoom - offset - (clip.start - groupStart),
        timeline,
        {
          zoom,
          playhead: time,
          excludeClipIds: ids,
          edges: members.flatMap((c) => [
            c.start - groupStart,
            c.start + c.duration - groupStart,
          ]),
          trackId: track.id,
          max: editorMaxSeconds(timeline) - (groupEnd - groupStart),
          disabled: pointer.shift,
        },
      );
      next = members.map((c, i) => ({
        id: c.id,
        start: c.start + (snapped.time - groupStart),
        trackId: destinations[i].id,
      }));
      const previews = members.map((c, i) => {
        const row = container.querySelector<HTMLElement>(
          `[data-editor-track="${c.trackId}"]`,
        )!;
        const target = container.querySelector<HTMLElement>(
          `[data-editor-track="${destinations[i].id}"]`,
        )!;
        return {
          ...next[i],
          duration: c.duration,
          trimStart: c.trimStart,
          offsetY:
            target.getBoundingClientRect().top -
            row.getBoundingClientRect().top,
        };
      });
      setGhost({
        ...previews.find((c) => c.id === clip.id)!,
        members: previews,
        guide: snapped.guide,
        valid: true,
      });
    };
    const autoScroll = () => {
      if (moved) {
        const bounds = container.getBoundingClientRect();
        const left = bounds.left + 170 + 28,
          right = bounds.right - 28;
        const dx =
          pointer.x < left
            ? -Math.min(16, (left - pointer.x) / 3)
            : pointer.x > right
              ? Math.min(16, (pointer.x - right) / 3)
              : 0;
        const top = bounds.top + 28,
          bottom = bounds.bottom - 20;
        const dy = pointer.y < top ? -6 : pointer.y > bottom ? 6 : 0;
        const x = container.scrollLeft,
          y = container.scrollTop;
        container.scrollBy(dx, dy);
        if (x !== container.scrollLeft || y !== container.scrollTop) update();
      }
      frame = requestAnimationFrame(autoScroll);
    };
    const cleanup = () => {
      cancelAnimationFrame(frame);
      element.onpointermove =
        element.onpointerup =
        element.onpointercancel =
        element.onlostpointercapture =
          null;
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      cleanupGesture.current = null;
    };
    const finish = (commit: boolean) => {
      cleanup();
      setGhost(null);
      suppressClick.current = true;
      if (commit && moved && valid && canMove) onMoveClips(next);
      if (commit && !moved && !modified) onSelect([clip.id]);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      } else if (e.key === "Shift") {
        pointer.shift = e.type === "keydown";
        update();
      }
    };
    element.setPointerCapture(event.pointerId);
    element.onpointermove = (e) => {
      pointer = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
      moved ||= Math.hypot(pointer.x - originX, pointer.y - originY) >= 3;
      update();
    };
    element.onpointerup = (e) => {
      pointer = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
      update();
      finish(true);
    };
    element.onpointercancel = element.onlostpointercapture = () =>
      finish(false);
    cleanupGesture.current = cleanup;
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    frame = requestAnimationFrame(autoScroll);
  }
  function trim(
    event: React.PointerEvent,
    clip: EditorClip,
    edge: "left" | "right",
  ) {
    event.preventDefault();
    event.stopPropagation();
    if (timeline.tracks.find((t) => t.id === clip.trackId)?.locked) return;
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture(event.pointerId);
    const initialX = event.clientX;
    let next = {
      id: clip.id,
      start: clip.start,
      duration: clip.duration,
      trimStart: clip.trimStart,
    };
    element.onpointermove = (move) => {
      const delta = roundTime((move.clientX - initialX) / zoom, timeline.fps);
      if (edge === "left") {
        const minDelta = Math.max(
          -clip.start,
          ["audio", "video", "shot"].includes(clip.kind)
            ? -clip.trimStart / clip.speed
            : -clip.start,
          clip.audioEnvelope ? -clip.audioEnvelope.timeOffset : -Infinity,
        );
        const shift = Math.max(minDelta, Math.min(clip.duration - 0.1, delta));
        next = {
          id: clip.id,
          start: clip.start + shift,
          duration: clip.duration - shift,
          trimStart:
            clip.trimStart +
            (["audio", "video", "shot"].includes(clip.kind) ? shift * clip.speed : 0),
        };
      } else {
        const max = Math.min(
          editorMaxSeconds(timeline) - clip.start,
          clip.audioEnvelope ? clip.audioEnvelope.sourceDuration - clip.audioEnvelope.timeOffset : Infinity,
          clip.sourceDuration
            ? (clip.sourceDuration - clip.trimStart) / clip.speed
            : editorMaxSeconds(timeline),
        );
        next = {
          ...next,
          duration: Math.max(
            0.1,
            Math.min(
              max,
              snap(clip.start + clip.duration + delta, clip.id) - clip.start,
            ),
          ),
        };
      }
      setGhost(next);
    };
    element.onpointerup = () => {
      element.onpointermove = null;
      element.onpointerup = null;
      setGhost(null);
      onClip(clip.id, {
        start: next.start,
        duration: next.duration,
        trimStart: next.trimStart,
        ...(clip.audioEnvelope ? { audioEnvelope: sliceAudioEnvelope(clip.audioEnvelope, next.start - clip.start) } : {}),
        fadeIn: Math.min(clip.fadeIn, next.duration / 2),
        fadeOut: Math.min(clip.fadeOut, next.duration / 2),
      });
    };
    element.onpointercancel = () => {
      element.onpointermove = null;
      setGhost(null);
    };
  }
  return (
    <section className={s.timeline} aria-label={uiT("Multitrack timeline")}>
      <div className={s.timelineToolbar}>
        <div className={s.toolbarGroup}>
          <span className={s.sectionLabel}><EditorMessage text={"TIMELINE"} /></span>
          <span className={s.divider} />
          <button
            title={uiT("Split at playhead (S)")}
            aria-label={uiT("Split at playhead")}
            disabled={readOnly || selected.length !== 1 || isLocked}
            onClick={onSplit}
          >
            <Icon name="cut" />
          </button>
          <button
            title={uiT("Duplicate clip")}
            aria-label={uiT("Duplicate clip")}
            disabled={readOnly || selected.length !== 1 || isLocked}
            onClick={onDuplicate}
          >
            <Icon name="copy" />
          </button>
          <button
            title={
              selected.length > 1
                ? uiT("Delete selected clips (Delete)")
                : uiT("Delete clip (Delete)")
            }
            aria-label={
              selected.length > 1 ? uiT("Delete selected clips") : uiT("Delete clip")
            }
            disabled={readOnly || !selected.length || isLocked}
            onClick={onDelete}
          >
            <Icon name="trash" />
          </button>
          {selected.length > 1 ? (
            <span
              className={s.selectionCount}
              role="status"
              title={
                isLocked
                  ? uiT("Unlock selected layers to move or delete these clips")
                  : undefined
              }
            >
              {selected.length}{" "}<EditorMessage text={"selected"} />{" "}
              {isLocked ? <Icon name="lock" size={12} /> : null}
            </span>
          ) : null}
        </div>
        <div className={s.toolbarGroup}>
          <span className={s.zoomLabel}>−</span>
          <input
            aria-label={uiT("Timeline zoom")}
            type="range"
            step="0.05"
            min="0.05"
            max="100"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
          <span>+</span>
          <button className={s.textButton} title={uiT("Fit timeline")} onClick={() => { setZoom(Math.max(0.05, Math.min(100, ((scroll.current?.clientWidth || 800) - 180) / length))); scroll.current?.scrollTo({ left: 0 }); }}><EditorMessage text={"Fit"} /></button>
          <span className={s.durationLabel}>
            {formatTime(timelineDuration(timeline))}
          </span>
        </div>
      </div>
      <div className={s.timelineScroll} ref={scroll} data-editor-scroll>
        <div className={s.timelineContent} style={{ minWidth: width + 170 }}>
          <div className={s.rulerRow}>
            <div className={s.layerLabel}>
              <Icon name="layers" size={14} />
              <span><EditorMessage text={"Layers"} /></span>
              <select
                disabled={readOnly}
                aria-label={uiT("Add layer")}
                value=""
                onChange={(e) => {
                  onAddTrack(e.target.value as EditorTrack["kind"]);
                }}
              >
                <option value="" disabled>
                  ＋
                </option>
                <option value="visual">{uiT("Video / image")}</option>
                <option value="audio">{uiT("Audio")}</option>
                <option value="text">{uiT("Text")}</option>
              </select>
            </div>
            <div
              className={s.ruler}
              style={{ width }}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onSeek(
                  Math.min(
                    timelineDuration(timeline),
                    Math.max(0, (e.clientX - rect.left) / zoom),
                  ),
                );
              }}
            >
              {Array.from({ length: Math.ceil(length / step) + 1 }, (_, i) => (
                <span key={i} style={{ left: i * step * zoom }}>
                  {formatTime(i * step).split(".")[0]}
                </span>
              ))}
            </div>
          </div>
          {[...timeline.tracks].reverse().map((track) => (
            <div className={s.trackRow} key={track.id}>
              <div className={s.layerLabel}>
                <Icon
                  name={
                    track.kind === "audio"
                      ? "music"
                      : track.kind === "text"
                        ? "text"
                        : "video"
                  }
                  size={15}
                />
                {renamingLayer === track.id && !readOnly && !track.locked ? (
                  <input className={s.layerNameInput} aria-label={uiT("Layer name")} autoFocus defaultValue={track.name} maxLength={80}
                    onFocus={event => event.currentTarget.select()}
                    onBlur={event => {
                      const name = event.currentTarget.value.trim();
                      if (name && name !== track.name) onTrack(track.id, { name });
                      setRenamingLayer(null);
                    }}
                    onKeyDown={event => {
                      event.stopPropagation();
                      if (event.key === "Escape") { event.currentTarget.value = track.name; event.currentTarget.blur(); }
                      if (event.key === "Enter") event.currentTarget.blur();
                    }} />
                ) : (
                  <button className={s.layerNameButton} title={uiT("Rename {p0}", {p0: String(track.name)})} aria-label={uiT("Rename layer {p0}", {p0: String(track.name)})}
                    disabled={readOnly || track.locked} onClick={() => setRenamingLayer(track.id)}>
                    <span>{defaultTrackNames[track.id] === track.name ? uiT(track.name) : track.name}</span><Icon name="rename" size={11} />
                  </button>
                )}
                <div className={s.trackActions}>
                  <button
                    aria-label={uiT(track.muted ? "Unmute {name}" : "Mute {name}", { name: track.name })}
                    title={uiT("Mute layer")}
                    className={track.muted ? s.toggled : ""}
                    disabled={readOnly}
                    onClick={() => onTrack(track.id, { muted: !track.muted })}
                  >
                    <Icon name={track.muted ? "muted" : "volume"} size={12} />
                  </button>
                  <button
                    aria-label={uiT(track.hidden ? "Show {name}" : "Hide {name}", { name: track.name })}
                    title={uiT("Hide layer")}
                    className={track.hidden ? s.toggled : ""}
                    disabled={readOnly}
                    onClick={() => onTrack(track.id, { hidden: !track.hidden })}
                  >
                    <Icon name="eye" size={12} />
                  </button>
                  <button
                    aria-label={uiT(track.locked ? "Unlock {name}" : "Lock {name}", { name: track.name })}
                    title={uiT("Lock layer")}
                    className={track.locked ? s.toggled : ""}
                    disabled={readOnly}
                    onClick={() => onTrack(track.id, { locked: !track.locked })}
                  >
                    <Icon name={track.locked ? "lock" : "unlock"} size={12} />
                  </button>
                  <button
                    title={uiT("Move layer up")}
                    aria-label={uiT("Move {p0} up", {p0: String(track.name)})}
                    disabled={readOnly}
                    onClick={() => onMoveLayer(track.id, 1)}
                  >
                    ↑
                  </button>
                </div>
              </div>
              <div
                className={`${s.track} ${track.hidden ? s.hiddenTrack : ""}`}
                data-editor-track={track.id}
                style={{ width, backgroundSize: `${step * zoom}px 100%` }}
                onClick={(e) => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  if (e.target === e.currentTarget) {
                    onSelect([]);
                    onSeek(
                      Math.min(
                        timelineDuration(timeline),
                        Math.max(
                          0,
                          (e.clientX -
                            e.currentTarget.getBoundingClientRect().left) /
                            zoom,
                        ),
                      ),
                    );
                  }
                }}
                onDragOver={(e) => {
                  if (!track.locked) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (track.locked) return;
                  const position = snap(
                    (e.clientX - e.currentTarget.getBoundingClientRect().left) /
                      zoom,
                  );
                  const mediaId = e.dataTransfer.getData("v4v-media");
                  if (mediaId && !readOnly)
                    onDropMedia(mediaId, position, track.id);
                }}
              >
                {timeline.clips
                  .filter((c) => c.trackId === track.id)
                  .map((clip) => {
                    const source = media.find((m) => m.id === clip.assetId);
                    const preview =
                      ghost?.members?.find((c) => c.id === clip.id) ||
                      (ghost?.id === clip.id ? ghost : null);
                    const box = preview || clip;
                    return (
                      <div
                        key={clip.id}
                        role="button"
                        tabIndex={0}
                        aria-label={uiT("{p0}, {p1}, {p2} seconds", {p0: String(clip.name), p1: String(formatTime(clip.start)), p2: String(clip.duration.toFixed(1))})}
                        aria-pressed={selectedIds.includes(clip.id)}
                        className={`${s.clip} ${s[clip.kind]} ${selectedIds.includes(clip.id) ? s.selectedClip : ""} ${clip.review === "replace" ? s.rejectedClip : ""} ${preview?.trackId ? s.draggingClip : ""}`}
                        style={{
                          left: box.start * zoom,
                          width: Math.max(8, box.duration * zoom),
                          transform: preview?.offsetY
                            ? `translateY(${preview.offsetY}px)`
                            : undefined,
                          opacity:
                            preview && ghost?.valid === false
                              ? 0.35
                              : undefined,
                        }}
                        onPointerDown={(e) => {
                          if (!readOnly) moveClip(e, clip);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressClick.current) {
                            suppressClick.current = false;
                            return;
                          }
                          onSelect(selectionFor(clip.id, e));
                        }}
                        onDoubleClick={() => onSeek(clip.start)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelect(selectionFor(clip.id, e));
                          }
                        }}
                      >
                        {clip.kind === "image" && source ? (
                          <div
                            className={s.clipFilm}
                            style={{
                              backgroundImage: `url("${source.thumbnailUrl || source.url}")`,
                            }}
                          />
                        ) : source?.thumbnailUrl ? (
                          <div
                            className={s.clipFilm}
                            style={{
                              backgroundImage: `url("${source.thumbnailUrl}")`,
                            }}
                          />
                        ) : null}
                        <span className={s.clipName}>
                          <Icon
                            name={
                              clip.kind === "text"
                                ? "text"
                                : clip.kind === "audio"
                                  ? "music"
                                  : "video"
                            }
                            size={12}
                          />
                          {clip.kind === "text" && ["Caption", "Title", "Subtitle", "Clip"].includes(clip.name) ? clip.text : clip.name}
                        </span>
                        <span className={s.clipTime}>
                          {box.duration.toFixed(1)}s
                          {clip.review === "keep"
                            ? " · ✓"
                            : clip.review === "replace"
                              ? uiT(" · Replace")
                              : ""}
                        </span>
                        {!track.locked ? (
                          <>
                            <span
                              role="slider"
                              aria-label={uiT("Trim start of {p0}", {p0: String(clip.name)})}
                              aria-valuenow={clip.trimStart}
                              tabIndex={-1}
                              className={`${s.trimHandle} ${s.trimLeft}`}
                              onPointerDown={(e) => {
                                if (!readOnly) trim(e, clip, "left");
                              }}
                            />
                            <span
                              role="slider"
                              aria-label={uiT("Trim end of {p0}", {p0: String(clip.name)})}
                              aria-valuenow={
                                clip.trimStart + clip.duration * clip.speed
                              }
                              tabIndex={-1}
                              className={`${s.trimHandle} ${s.trimRight}`}
                              onPointerDown={(e) => {
                                if (!readOnly) trim(e, clip, "right");
                              }}
                            />
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                {!timeline.clips.some((c) => c.trackId === track.id) ? (
                  <span className={s.emptyTrack}><EditorMessage text={"Drop"} />{" "}
                    {track.kind === "visual"
                      ? uiT("video or images")
                      : track.kind === "audio"
                        ? uiT("music or voice")
                        : uiT("titles")}{" "}<EditorMessage text={"here"} /></span>
                ) : null}
              </div>
            </div>
          ))}
          <div className={s.playhead} style={{ left: 170 + time * zoom }}>
            <span />
          </div>
          {ghost?.guide != null ? (
            <div
              className={s.snapGuide}
              style={{ left: 170 + ghost.guide * zoom }}
              aria-label={uiT("Clip edge aligned")}
            />
          ) : null}
        </div>
      </div>
      <div className={s.timelineFooter}>
        <span><EditorMessage text={"Cmd/Ctrl-click to toggle · Shift-click to add · Drag selection to move · Shift-drag to bypass snapping · Delete to remove"} /></span>
        <span>
          {timeline.fps}{" "}<EditorMessage text={"fps"} />{" "}<span className={s.dot}>·</span> {timeline.width} ×{" "}
          {timeline.height}
        </span>
      </div>
    </section>
  );
}
