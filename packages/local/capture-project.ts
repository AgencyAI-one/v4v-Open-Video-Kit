import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { type CaptureOptions, type CapturePorts } from "./capture.js";
import { capturePageForHost } from "./capture-host.js";
import { ProjectStore, assetSchema, type ResolvedAsset } from "./project-store.js";
import { inside, hashBytes, atomicWrite, jsonBytes } from "./files.js";
import { probeMedia } from "./probe.js";
import { KitError } from "./errors.js";

/** Attach all captured sources in one revision; the agent still decides their editorial placement. */
export async function captureProjectSources(store: ProjectStore, projectId: string, revision: number, url: string, outputDirectory: string, options: CaptureOptions = {}, ports: CapturePorts = {}, signal?: AbortSignal) {
  const project = await store.get(projectId);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed before capture started.", 409);
  const report = await capturePageForHost(url, outputDirectory, options, ports, signal), resolved: ResolvedAsset[] = [];
  const sources = [{ file: report.screenshot.file, sha256: report.screenshot.sha256, name: `${report.title || "Web page"} — ${report.device === "mobile" ? "Mobile" : "Desktop"} (${report.viewport.width}×${report.viewport.height})`, url: report.url }, ...report.assets.map(asset => ({ file: asset.file, sha256: asset.sha256, name: asset.alt || path.basename(asset.file), url: asset.sourceUrl }))];
  for (const source of sources) {
    const file = await inside(report.directory, source.file), probe = await probeMedia(file), bytes = await readFile(file);
    if (probe.kind !== "image" || hashBytes(bytes) !== source.sha256) throw new KitError("MISSING_ASSET", "Capture media changed before project import.");
    const asset = assetSchema.parse({ id: randomUUID(), name: source.name.slice(0, 255), kind: "image", mimeType: probe.mimeType, sha256: source.sha256, bytes: bytes.length, duration: 0, hasAudio: false, width: probe.width, height: probe.height,
      provenance: { source: source.url, capturedAt: report.capturedAt, license: "unknown" },
    }); resolved.push({ asset, file });
  }
  try {
    const updated = await store.updateResolved(projectId, revision, project.timeline, resolved);
    const capture = { url: report.url, capturedAt: report.capturedAt, sourceId: report.id, viewport: report.viewport };
    const result = { project: store.view(updated), capture: report, screen: { assetId: resolved[0].asset.id, device: report.device, capture }, images: resolved.slice(1).map(item => ({ assetId: item.asset.id, name: item.asset.name })) };
    // The project commit is authoritative. An optional sidecar failure must not report a failed import.
    await atomicWrite(path.join(report.directory, "project-import.json"), jsonBytes({ projectId, revision: updated.revision, screen: result.screen, images: result.images })).catch(() => undefined);
    return result;
  } catch (error) {
    if (error instanceof KitError && error.code === "CONFLICT") throw new KitError("CONFLICT", "Project changed during capture. The captured files are preserved; reload the project and import these files without capturing again.", 409, { directory: report.directory, projectId });
    throw error;
  }
}
