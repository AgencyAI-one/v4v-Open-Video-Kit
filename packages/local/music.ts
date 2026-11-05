import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getMusicTrack, addMusicInputSchema, planLibraryMusic } from "../core/music.js";
import type { EditorProject } from "../core/schema.js";
import { ProjectStore, assetSchema, type DiskProject } from "./project-store.js";
import { hashBytes } from "./files.js";
import { packageRoot } from "./render-host.js";
import { probeMedia } from "./probe.js";
import { KitError } from "./errors.js";

export function bundledMusicDirectory(id: string) { getMusicTrack(id); return path.join(packageRoot, "library/music", id); }

export async function addLibraryMusic(store: ProjectStore, projectId: string, revision: number, musicId: string, raw: z.input<typeof addMusicInputSchema> = {}, dryRun = true, view: (project: DiskProject) => EditorProject = project => store.view(project)) {
  const input = addMusicInputSchema.parse(raw), music = getMusicTrack(musicId), project = await store.get(projectId);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Read the current project before adding music.", 409);
  const file = path.join(packageRoot, "library", music.file), bytes = await readFile(file);
  if (bytes.length !== music.bytes || hashBytes(bytes) !== music.sha256) throw new KitError("MISSING_ASSET", "Bundled music failed its integrity check. Restore the package asset.");
  const probe = await probeMedia(file);
  if (!probe.hasAudio || probe.kind !== "audio") throw new KitError("MISSING_ASSET", "The bundled music has no audio stream.");
  const assetId = `music-${music.id}-${music.sha256.slice(0, 16)}`, asset = assetSchema.parse({ id: assetId, name: `${music.name.en}.mp3`, kind: "audio", mimeType: probe.mimeType, duration: probe.duration, hasAudio: true, sha256: music.sha256, bytes: bytes.length,
    provenance: { source: `Open Video Kit original music: ${music.id}. ${music.attribution}`, license: music.license } });
  let plan: ReturnType<typeof planLibraryMusic>;
  try { plan = planLibraryMusic(project.timeline, musicId, assetId, input, probe.duration); }
  catch (error) { throw new KitError("INVALID_INPUT", error instanceof Error ? error.message : String(error)); }
  const { timeline, ...proposal } = plan;
  return { projectId, revision, dryRun, ...proposal,
    ...(dryRun ? {} : { project: view(await store.updateResolved(projectId, revision, timeline, [{ asset, file }])) }) };
}
