import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { timelineSchema, emptyTimeline, clipSchema } from "../core/schema.js";
import { layoutOptionsSchema, type LayoutOptions } from "../core/layout.js";
import { ProjectStore } from "./project-store.js";
import { openFrameSession } from "./render-host.js";
import { hashBytes, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";

let active = 0;
/** The browser loads only bundled code/fonts. It does not read or fetch project media. */
export async function inspectTimelineText(raw: unknown, input: Partial<LayoutOptions> = {}, fitClipId?: string, proposalKind: "text" | "scene" = "text") {
  const timeline = timelineSchema.parse(raw), options = layoutOptionsSchema.parse(input);
  if (active >= 2) throw new KitError("CONFLICT", "Two text inspections are already running. Retry after one finishes.", 429);
  active++;
  let directory: string | undefined, session: Awaited<ReturnType<typeof openFrameSession>> | undefined;
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 60000);
  try {
    directory = await mkdtemp(path.join(tmpdir(), "v4v-text-layout-"));
    const store = new ProjectStore(directory), project = await store.create({ ...emptyTimeline(), width: timeline.width, height: timeline.height,
      clips: [clipSchema.parse({ id: "inspection-host", trackId: "titles", kind: "text", start: 0, duration: 0.1, text: "Inspection host", opacity: 0 })] });
    session = await openFrameSession(store, await store.snapshot(project.id, project.revision), abort.signal);
    const result = fitClipId && proposalKind === "scene" ? await session.page.evaluate(({ timeline, fitClipId }) => window.__v4vKit.sceneLayout(fitClipId, timeline), { timeline, fitClipId })
      : fitClipId ? await session.page.evaluate(({ timeline, options, fitClipId }) => window.__v4vKit.textFit(fitClipId, options, timeline), { timeline, options, fitClipId })
      : await session.page.evaluate(({ timeline, options }) => window.__v4vKit.textLayout(options, timeline), { timeline, options });
    return { timelineHash: hashBytes(jsonBytes(timeline)), browserVersion: session.browserVersion, ...result };
  } finally { clearTimeout(timer); try { await session?.close(); if (directory) await rm(directory, { recursive: true, force: true }); } finally { active--; } }
}

export async function inspectProjectText(store: ProjectStore, id: string, revision: number, options: Partial<LayoutOptions> = {}, fitClipId?: string, proposalKind: "text" | "scene" = "text") {
  const project = await store.get(id);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed. Read its current revision before inspecting.", 409);
  return { projectId: id, revision, ...await inspectTimelineText(project.timeline, options, fitClipId, proposalKind) };
}
