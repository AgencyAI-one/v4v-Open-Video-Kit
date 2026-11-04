"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EditorResources,
  drawEditorFrame,
  mixEditorAudio,
} from "../renderer/render.js";
import {
  timelineDuration,
  type EditorClip,
  type EditorMedia,
  type Timeline,
} from "../core/schema.js";
import { Icon } from "./EditorIcon.js";
import { streamEditorAudio } from "../renderer/audio-preview.js";
import s from "./editor.module.css";
import { useEditorHost } from "./host.js";
import { CompositionHost, hasHtmlMotion } from "../renderer/composition-host.js";
import type { SafeArea } from "../core/layout.js";

export function EditorPreview({
  safeArea,
  timeline,
  media,
  time,
  playing,
  seekVersion,
  selected,
  onTime,
  onPlaying,
  onError,
  onTransform,
}: {
  safeArea?: SafeArea;
  timeline: Timeline;
  media: EditorMedia[];
  time: number;
  playing: boolean;
  seekVersion: number;
  selected?: EditorClip;
  onTime: (time: number) => void;
  onPlaying: (playing: boolean) => void;
  onError: (message: string) => void;
  onTransform: (changes: Partial<EditorClip>) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const compositionMount = useRef<HTMLDivElement>(null), html = hasHtmlMotion(timeline);
  const host = useEditorHost();
  const resources = useMemo(() => new EditorResources(media, host.mediaResolver), [media, host.mediaResolver]);
  const currentTime = useRef(time);
  currentTime.current = time;
  const callbacks = useRef({ onTime, onPlaying, onError });
  callbacks.current = { onTime, onPlaying, onError };
  const [loading, setLoading] = useState(false);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const audioCache = useRef<
    | {
        timeline: Timeline;
        resources: EditorResources;
        buffer: AudioBuffer | null;
      }
    | undefined
  >(undefined);
  useEffect(() => () => resources.dispose(), [resources]);
  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    let audio: AudioContext | null = null;
    const audioAbort = new AbortController();
    let composition: CompositionHost | undefined;
    setLoading(true);
    const run = async () => {
      try {
        if (!canvas.current) return;
        if (html && compositionMount.current) {
          composition = new CompositionHost(compositionMount.current, timeline, resources, canvas.current.width, canvas.current.height);
          await composition.prepare(); if (cancelled) return;
        }
        let started = performance.now();
        let audioBase: number | undefined;
        const origin = currentTime.current;
        if (playing) {
          audio = new AudioContext();
          await audio.resume();
          if (timeline.mode === "audiobook") {
            audioBase = await streamEditorAudio(audio, timeline, resources, origin, audioAbort.signal, fail);
          } else {
            const cached = audioCache.current;
            const buffer =
              cached?.timeline === timeline && cached.resources === resources
                ? cached.buffer
                : await mixEditorAudio(timeline, resources);
            audioCache.current = { timeline, resources, buffer };
            if (cancelled) return;
            if (buffer) {
              const source = audio.createBufferSource();
              source.buffer = buffer;
              source.connect(audio.destination);
              source.start(0, Math.min(origin, buffer.duration));
            }
          }
          started = performance.now();
        }
        let lastDrawn = -1;
        const draw = async () => {
          if (cancelled || !canvas.current) return;
          const nextTime = playing
            ? Math.min(
                timelineDuration(timeline),
                origin + (audioBase !== undefined && audio ? Math.max(0, audio.currentTime - audioBase) : (performance.now() - started) / 1000),
              )
            : currentTime.current;
          if (lastDrawn !== nextTime) {
            if (composition) await composition.renderAt(nextTime); else await drawEditorFrame(
              canvas.current,
              timeline,
              nextTime,
              resources,
            );
            lastDrawn = nextTime;
          }
          if (cancelled) return;
          setLoading(false);
          if (playing) {
            callbacks.current.onTime(nextTime);
            if (nextTime >= timelineDuration(timeline)) {
              callbacks.current.onPlaying(false);
              return;
            }
          }
          frame = requestAnimationFrame(() => {
            void draw().catch(fail);
          });
        };
        await draw();
      } catch (error) {
        fail(error);
      }
    };
    const fail = (error: unknown) => {
      if (!cancelled) {
        setLoading(false);
        callbacks.current.onPlaying(false);
        callbacks.current.onError(
          error instanceof Error ? error.message : "Preview failed.",
        );
      }
    };
    void run();
    return () => {
      cancelled = true;
      composition?.dispose();
      audioAbort.abort();
      cancelAnimationFrame(frame);
      if (audio) void audio.close().catch(() => undefined);
    };
  }, [timeline, resources, playing, seekVersion]);
  const visible =
    selected &&
    selected.kind !== "audio" &&
    time >= selected.start &&
    time < selected.start + selected.duration &&
    !timeline.tracks.find((t) => t.id === selected.trackId)?.hidden;
  const locked = timeline.tracks.find(
    (t) => t.id === selected?.trackId,
  )?.locked;
  return (
    <div className={s.previewArea}>
      <div
        className={s.canvasWrap}
        style={{
          aspectRatio: `${timeline.width}/${timeline.height}`,
          width: `min(100cqw, calc(100cqh * ${timeline.width / timeline.height}))`,
        }}
      >
        <canvas
          ref={canvas}
          width={Math.round(timeline.width * Math.min(1, 960 / timeline.width))}
          height={Math.round(
            timeline.height * Math.min(1, 960 / timeline.width),
          )}
          aria-label="Video preview"
          style={html ? { visibility: "hidden" } : undefined}
        />
        {html ? <div ref={compositionMount} role="img" aria-label="Video composition preview" style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }} /> : null}
        {safeArea ? <div aria-label="Editorial safe-area guide" style={{ position: "absolute", pointerEvents: "none", left: `${safeArea.left * 100}%`, right: `${safeArea.right * 100}%`, top: `${safeArea.top * 100}%`, bottom: `${safeArea.bottom * 100}%`, border: "1px dashed #fff", boxShadow: "0 0 0 1px #0008", zIndex: 2 }} /> : null}
        {!timeline.clips.length ? (
          <div className={s.emptyCanvas}>
            <Icon name="video" size={38} />
            <strong>Your story starts here</strong>
            <span>Add your first clip, or make something new with AI.</span>
          </div>
        ) : null}
        {visible && !playing && !locked ? (
          <div
            className={s.selection}
            aria-label="Move selected layer"
            role="button"
            tabIndex={0}
            style={{
              left: `${(drag?.x ?? selected.x) * 100}%`,
              top: `${(drag?.y ?? selected.y) * 100}%`,
              width: `${selected.width * 100}%`,
              height: `${selected.height * 100}%`,
              transform: `rotate(${selected.rotation}deg)`,
            }}
            onPointerDown={(event) => {
              event.preventDefault();
              const element = event.currentTarget;
              element.setPointerCapture(event.pointerId);
              const bounds = element.parentElement!.getBoundingClientRect();
              const origin = { x: event.clientX, y: event.clientY };
              let next = { x: selected.x, y: selected.y };
              element.onpointermove = (move) => {
                next = {
                  x: Math.max(
                    -1,
                    Math.min(
                      2,
                      selected.x + (move.clientX - origin.x) / bounds.width,
                    ),
                  ),
                  y: Math.max(
                    -1,
                    Math.min(
                      2,
                      selected.y + (move.clientY - origin.y) / bounds.height,
                    ),
                  ),
                };
                setDrag(next);
              };
              element.onpointerup = () => {
                element.onpointermove = null;
                element.onpointerup = null;
                setDrag(null);
                onTransform(next);
              };
              element.onpointercancel = () => {
                element.onpointermove = null;
                setDrag(null);
              };
            }}
          >
            <i />
            <i />
            <i />
            <i />
          </div>
        ) : null}
        {loading && timeline.clips.length ? (
          <div className={s.previewLoading} role="status">
            Preparing preview…
          </div>
        ) : null}
      </div>
    </div>
  );
}
