"use client";
import { useEffect, useState } from "react";
import { stylePreviewTimes } from "../core/style-pack.js";
import type { EditorMedia, Timeline } from "../core/schema.js";
import { drawEditorFrame, EditorResources } from "../renderer/render.js";
import s from "./gallery.module.css";

export function ProjectStylePreview({ timeline, media }: { timeline: Timeline; media: EditorMedia[] }) {
  const [frames, setFrames] = useState<Array<{ time: number; image: string }>>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    const resources = new EditorResources(media);
    const times = stylePreviewTimes(timeline);
    setFrames([]);
    setError(times.length ? "" : "Add a clip to preview this style on your project.");
    const draw = async () => {
      const canvas = document.createElement("canvas"), thumbnail = document.createElement("canvas");
      canvas.width = timeline.width;
      canvas.height = timeline.height;
      const scale = Math.min(1, 480 / Math.max(timeline.width, timeline.height));
      thumbnail.width = Math.round(timeline.width * scale);
      thumbnail.height = Math.round(timeline.height * scale);
      const context = thumbnail.getContext("2d")!;
      for (const time of times) {
        await drawEditorFrame(canvas, timeline, time, resources);
        if (!current) return;
        context.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
        setFrames(previous => [...previous, { time, image: thumbnail.toDataURL("image/jpeg", .86) }]);
      }
    };
    void draw().catch(error => { if (current) setError(error instanceof Error ? error.message : "Could not render a project frame."); });
    return () => { current = false; resources.dispose(); };
  }, [timeline, media]);
  if (error) return <p role="status">{error}</p>;
  return <div className={s.projectFrames} aria-label="Frames from your project">
    {frames.map(({ time, image }, index) => <figure key={index}><img src={image} alt={`Project preview at ${time.toFixed(2)} seconds`} /><figcaption>{time.toFixed(2)} s</figcaption></figure>)}
    {frames.length < 4 ? <p role="status">Rendering project frames…</p> : null}
  </div>;
}
