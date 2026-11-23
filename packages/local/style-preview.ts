import { planStyleApplication, stylePreviewTimes } from "../core/style-pack.js";
import type { StyleColors } from "../core/product-style.js";
import { ProjectStore } from "./project-store.js";
import { openFrameSession } from "./render-host.js";
import { hashBytes, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";

export async function previewProjectStyle(store: ProjectStore, id: string, revision: number, styleId: string, colors: StyleColors = "style") {
  const snapshot = await store.snapshot(id, revision);
  const { timeline, visibleChanges, warnings } = planStyleApplication(snapshot.timeline, styleId, { colors });
  const times = stylePreviewTimes(timeline);
  if (!times.length) throw new KitError("INVALID_INPUT", "Add a visible clip before previewing a style.");
  const session = await openFrameSession(store, { ...snapshot, timeline, timelineHash: hashBytes(jsonBytes(timeline)) }, AbortSignal.timeout(60_000));
  try {
    const frames = await session.batch(times);
    return { projectId: id, revision, styleId, colors, visibleChanges, warnings, frames: frames.map((png, i) => ({ time: times[i], png })) };
  } finally { await session.close(); }
}
