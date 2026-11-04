import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { FactoryRun } from "../core/factory-schema.js";
import { factoryHasAudio } from "../core/factory-rules.js";
import { timelineDuration } from "../core/schema.js";
import { ProjectStore } from "./project-store.js";
import { snapshotProject } from "./render.js";
import { audibleClips, mixAudio, measureLoudness, measureAudioSignal, type AudioSource } from "./audio.js";
import { probeMedia } from "./probe.js";
import { hashBytes } from "./files.js";
import { KitError } from "./errors.js";

/** Real frame/audio evidence shared by local and account-backed factory hosts. Returned paths are private to the caller. */
export async function prepareFactoryReviewEvidence(store: ProjectStore, projectId: string, revision: number, output: string, signal?: AbortSignal) {
  const report = await snapshotProject(store, projectId, revision, output, { limit: 6, signal });
  const snapshot = await store.snapshot(projectId, revision), sources = new Map<string, AudioSource>();
  let audio: NonNullable<FactoryRun["evidence"]>["audio"];
  if (factoryHasAudio(snapshot)) {
    for (const clip of audibleClips(snapshot.timeline)) {
      const assetId = (clip.assetId || clip.shot?.resultAssetId)!;
      if (!sources.has(assetId)) { const file = await store.assetPath(snapshot, assetId, true), probe = await probeMedia(file); sources.set(assetId, { path: file, hasAudio: probe.hasAudio, duration: probe.duration }); }
    }
    const temporary = await mkdtemp(path.join(output, ".audio-"));
    try {
      const mixed = await mixAudio(snapshot.timeline, sources, temporary, { normalize: true, signal });
      if (!mixed) throw new KitError("INVALID_INPUT", "The requested audio mix is missing.");
      const measured = await measureLoudness(mixed, signal), energy = await measureAudioSignal(mixed, signal);
      if (energy.silent) throw new KitError("INVALID_INPUT", "The requested audio mix contains silence. Supply actual sound and review the new revision.");
      const file = path.join(output, "audio.wav"); await copyFile(mixed, file);
      audio = { file, sha256: hashBytes(await readFile(file)), duration: timelineDuration(snapshot.timeline), integratedLufs: measured.integratedLufs, truePeakDbtp: measured.truePeakDbtp, ...energy };
    } finally { await rm(temporary, { recursive: true, force: true }); }
  }
  return { ...report, contactSheetSha256: hashBytes(await readFile(report.contactSheet)), ...(audio ? { audio } : {}) };
}
