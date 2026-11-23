import { open, mkdir, rm, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { referenceAnalysisSchema, referenceOptionsSchema, referenceReviewSchema, referenceFrameSchema, type ReferenceAnalysis } from "../core/reference-style.js";
import { styleProfileSchema } from "../core/style-profile.js";
import { creativeStyle } from "../core/library.js";
import { applyEditorOperations } from "../core/operations.js";
import { planStyleApplication } from "../core/style-pack.js";
import { atomicWrite, fileLock, hashBytes, inside, jsonBytes, readJson, safeId } from "./files.js";
import { KitError } from "./errors.js";
import { probeMedia, SAFE_MEDIA_INPUT } from "./probe.js";
import { runProcess } from "./process.js";
import { scanReference } from "./reference-scan.js";
import { requestPublicResource, parsePublicUrl } from "./public-network.js";
import { capturePageForHost } from "./capture-host.js";
import type { ProjectStore } from "./project-store.js";

export const MAX_REFERENCE_BYTES = 100 * 1024 ** 2;
export type ReferenceSource = { type: "file"; file: string; label?: string } | { type: "video" | "image" | "page"; url: string };
const recordSchema = z.object({ requestHash: z.string(), analysisSha256: z.string() }).strict();
let active = 0;
export async function readReferenceBytes(file: string, limit = MAX_REFERENCE_BYTES) {
  const handle = await open(file, "r");
  try {
    const info = await handle.stat(); if (!info.isFile() || info.size > limit) throw new KitError("INVALID_INPUT", "Reference must be a bounded regular file.");
    const parts: Buffer[] = []; let size = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 65536 })) { size += chunk.length; if (size > limit) throw new KitError("INVALID_INPUT", "Reference grew beyond its byte limit."); parts.push(chunk); }
    return Buffer.concat(parts);
  } finally { await handle.close(); }
}
const absent = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
async function decodeReference<T>(operation: Promise<T>, failure: string) {
  try { return await operation; }
  catch (error) {
    if (error instanceof KitError && error.code === "RENDER_FAILED") throw new KitError("INVALID_INPUT", failure, 422);
    throw error;
  }
}
function proposal(report: Awaited<ReturnType<typeof scanReference>>) {
  const background = report.palette[0].color, rgb = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16));
  const linear = rgb.map(v => v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  const foreground = luminance > 0.179 ? "#000000" : "#ffffff";
  const accent = report.palette.find(p => [1, 3, 5].reduce((sum, offset, i) => sum + Math.abs(parseInt(p.color.slice(offset, offset + 2), 16) - rgb[i]), 0) > 160)?.color || foreground;
  return { ...creativeStyle("signal-type").tokens, background, foreground, accent, muted: foreground, font: "inter" as const, motif: "plain" as const, layout: "center" as const, motion: "reveal" as const, intensity: report.visualChange ? Math.min(1, report.visualChange.average * 8) : 0.5, transition: "cut" as const };
}
export class ReferenceStyleStore {
  constructor(readonly root: string) {}
  async directory(id: string) { await mkdir(this.root, { recursive: true }); return inside(this.root, path.join("references", safeId(id))); }
  async get(id: string) {
    const directory = await this.directory(id), record = recordSchema.parse(await readJson(await inside(this.root, path.join("references", id, "record.json")), 1000));
    const bytes = await readReferenceBytes(await inside(directory, "analysis.json"), 2 * 1024 ** 2);
    if (hashBytes(bytes) !== record.analysisSha256) throw new KitError("INVALID_INPUT", "Reference analysis hash changed.");
    const analysis = referenceAnalysisSchema.parse(JSON.parse(bytes.toString()));
    if (analysis.id !== id) throw new KitError("INVALID_INPUT", "Reference analysis ID changed.");
    return { analysis, analysisSha256: record.analysisSha256 };
  }
  async analyze(id: string, source: ReferenceSource, input: unknown = {}, signal?: AbortSignal) {
    safeId(id); const options = referenceOptionsSchema.parse(input), directory = await this.directory(id);
    const requestHash = hashBytes(jsonBytes({ source, options }));
    return fileLock(`${directory}.lock`, async () => {
      try { const record = recordSchema.parse(await readJson(path.join(directory, "record.json"), 1000)); if (record.requestHash !== requestHash) throw new KitError("CONFLICT", "Reference ID already belongs to another request. Use a new ID.", 409); return this.get(id); }
      catch (error) { if (!absent(error)) throw error; }
      if (active >= 2) throw new KitError("CONFLICT", "Two reference analyses are running. Retry later.", 429);
      active++; const temporary = `${directory}.${randomUUID()}.pending`;
      try {
        await mkdir(temporary, { recursive: true });
        let bytes: Buffer, label: string, kind: "video" | "image" | "page" | undefined;
        if (source.type === "file") { bytes = await readReferenceBytes(source.file); label = (source.label || path.basename(source.file)).slice(0, 300); }
        else {
          const url = parsePublicUrl(source.url); label = `${url.origin}${url.pathname}`.slice(0, 300); kind = source.type;
          if (source.type === "page") { const capture = await capturePageForHost(url.href, path.join(temporary, "page"), { maxImages: 0 }, {}, signal); bytes = await readReferenceBytes(path.join(capture.directory, capture.screenshot.file)); }
          else { const response = await requestPublicResource(url.href, { maxBytes: MAX_REFERENCE_BYTES, timeoutMs: 60000, signal }); if (response.status < 200 || response.status >= 300) throw new KitError("IO_ERROR", "Reference URL did not return successful media."); bytes = response.body; }
        }
        const sourcePath = path.join(temporary, "source.bin"); await atomicWrite(sourcePath, bytes);
        const probe = await decodeReference(probeMedia(sourcePath), "Could not read the reference container or codec. Use a complete MP4 or WebM video, or a supported image.");
        if (probe.kind === "audio" || !probe.width || !probe.height || probe.duration > 600) throw new KitError("INVALID_INPUT", "Reference must be an image or a complete video of at most 600 seconds.");
        if (kind && (kind === "page" ? probe.kind !== "image" : kind !== probe.kind)) throw new KitError("INVALID_INPUT", "Reference type does not match decoded content.");
        const videoDuration = probe.videoDuration ?? probe.duration;
        const measured = await decodeReference(scanReference(sourcePath, videoDuration, options, signal), "Could not decode the reference pictures. Check that the video is complete and uses a supported codec.");
        const maxTime = Math.max(0, videoDuration - 1 / (probe.fps || options.sampleFps));
        const times = !videoDuration ? [0] : [...new Set([0, maxTime, maxTime / 2, maxTime / 4, maxTime * 0.75, ...measured.cuts.slice(0, 3).flatMap(c => [Math.max(0, c.time - 1 / options.sampleFps), Math.min(maxTime, c.time + 1 / options.sampleFps)])].map(t => Math.round(t * 1000000) / 1000000))].sort((a, b) => a - b);
        const frames = [];
        for (const time of times) frames.push(await this.extract(temporary, time, signal));
        const analysis = referenceAnalysisSchema.parse({ format: "v4v-reference-analysis", version: 1, id, observedAt: new Date().toISOString(), source: { kind: kind || probe.kind, label, sha256: hashBytes(bytes), bytes: bytes.length, width: probe.width, height: probe.height, duration: probe.duration }, options, ...measured, frames, proposal: proposal(measured), limitations: [
          "Palette is quantized from 96×54 RGB samples; small text and accent colors can be missed.",
          "Possible cuts and shot lengths are heuristic. Motion, flashes and lighting changes can create false boundaries; gradual transitions can be missed.",
          "Typography, layout, transition type and camera movement are not recognized automatically. Proposed bundled Inter and layout are new design choices, not identified source properties.",
          "Pixel change is not optical flow. A static page/image provides no rhythm or motion evidence.",
          ...(videoDuration < probe.duration ? ["Picture evidence ends with the video stream. The complete clip may continue with audio."] : []),
          "Review frames are evidence for an agent or person; this report is not creative approval or a license to copy reference content.",
        ] });
        const analysisBytes = jsonBytes(analysis), analysisSha256 = hashBytes(analysisBytes);
        await atomicWrite(path.join(temporary, "analysis.json"), analysisBytes); await atomicWrite(path.join(temporary, "record.json"), jsonBytes({ requestHash, analysisSha256 }));
        await rename(temporary, directory); return { analysis, analysisSha256 };
      } finally { active--; await rm(temporary, { recursive: true, force: true }); }
    });
  }
  private async extract(directory: string, time: number, signal?: AbortSignal) {
    const temporary = path.join(directory, `${randomUUID()}.png`), input = path.join(directory, "source.bin");
    const ffmpeg = process.env.V4V_FFMPEG || "ffmpeg";
    const scale = "scale=w='min(960,iw)':h='min(960,ih)':force_original_aspect_ratio=decrease";
    const extract = (args: string[]) => decodeReference(runProcess(ffmpeg, args, { signal, timeout: 30000 }), "Could not decode a reference frame. Check that the source video is complete and uses a supported codec.");
    try {
      await extract(["-v", "error", "-xerror", ...SAFE_MEDIA_INPUT, "-i", input, "-map", "0:V:0", "-ss", String(time), "-frames:v", "1", "-vf", scale, "-y", temporary]);
      let bytes = await readReferenceBytes(temporary, 8 * 1024 ** 2).catch(error => {
        if (!absent(error)) throw error;
      });
      if (!bytes && time > 0) {
        // At the tail, output seeking can succeed without a frame. Keep the last
        // picture still displayed at that time, with a bounded lookback.
        await extract(["-v", "error", "-xerror", ...SAFE_MEDIA_INPUT, "-ss", String(Math.max(0, time - 2)), "-i", input, "-map", "0:V:0", "-vsync", "0", "-vf", scale, "-update", "1", "-y", temporary]);
        bytes = await readReferenceBytes(temporary, 8 * 1024 ** 2).catch(error => {
          if (!absent(error)) throw error;
        });
      }
      if (!bytes?.length) throw new KitError("INVALID_INPUT", "No decodable picture exists near the requested reference time. Choose an earlier time within the video stream.", 422);
      const sha256 = hashBytes(bytes), file = `frames/${sha256}.png`, probe = await probeMedia(temporary);
      await atomicWrite(await inside(directory, file), bytes);
      return referenceFrameSchema.parse({ time, file, sha256, width: probe.width, height: probe.height });
    } finally { await rm(temporary, { force: true }); }
  }
  async frame(id: string, time: number, signal?: AbortSignal) {
    const { analysis } = await this.get(id), directory = await this.directory(id);
    if (!Number.isFinite(time) || time < 0 || (analysis.source.duration ? time >= analysis.source.duration : time !== 0)) throw new KitError("INVALID_INPUT", "Frame time is outside the reference.");
    const recorded = analysis.frames.find(f => f.time === time);
    if (recorded) { const bytes = await readReferenceBytes(await inside(directory, recorded.file), 8 * 1024 ** 2); if (hashBytes(bytes) !== recorded.sha256) throw new KitError("INVALID_INPUT", "Reference frame hash changed."); return { ...recorded, data: bytes.toString("base64"), mimeType: "image/png" as const }; }
    const source = await readReferenceBytes(await inside(directory, "source.bin")); if (hashBytes(source) !== analysis.source.sha256) throw new KitError("INVALID_INPUT", "Reference source hash changed.");
    const frame = await this.extract(directory, time, signal), bytes = await readReferenceBytes(await inside(directory, frame.file), 8 * 1024 ** 2);
    return { ...frame, data: bytes.toString("base64"), mimeType: "image/png" as const };
  }
  async review(id: string, input: unknown) {
    const review = referenceReviewSchema.parse(input), { analysis, analysisSha256 } = await this.get(id), directory = await this.directory(id);
    if (analysis.frames.some(frame => !review.inspectedFrames.some(citation => citation.time === frame.time && citation.sha256 === frame.sha256))) throw new KitError("INVALID_INPUT", "Review must cite every recorded evidence frame by time and SHA256.");
    for (const frame of review.inspectedFrames) if ((await this.frame(id, frame.time)).sha256 !== frame.sha256) throw new KitError("INVALID_INPUT", "Review cites a different reference frame.");
    const source = await readReferenceBytes(await inside(directory, "source.bin")); if (hashBytes(source) !== analysis.source.sha256) throw new KitError("INVALID_INPUT", "Reference source hash changed.");
    const reviewHash = hashBytes(jsonBytes(review)), profileId = `profile-${hashBytes(`${analysisSha256}:${reviewHash}`).slice(0, 32)}`;
    const file = await inside(directory, `profiles/${profileId}.json`);
    return fileLock(`${file}.lock`, async () => {
      let exists = false; try { await readReferenceBytes(file, 1024 ** 2); exists = true; } catch (error) { if (!absent(error)) throw error; }
      if (exists) return this.profile(id, profileId);
      const profile = styleProfileSchema.parse({ format: "v4v-style-profile", version: 1, id: profileId, name: review.name, nameUk: review.nameUk, tokens: review.tokens, rules: review.rules,
        source: { analysisSha256, referenceSha256: analysis.source.sha256, kind: analysis.source.kind, observedAt: analysis.observedAt }, review: { reviewer: review.reviewer, reviewedAt: new Date().toISOString(), evidence: review.evidence, limitations: review.limitations } });
      const bytes = jsonBytes(profile); await atomicWrite(`${file}.sha256`, hashBytes(bytes)); await atomicWrite(file, bytes); return profile;
    });
  }
  async profile(id: string, profileId: string) {
    styleProfileSchema.shape.id.parse(profileId); const directory = await this.directory(id), report = await this.get(id), file = await inside(directory, `profiles/${profileId}.json`);
    const bytes = await readReferenceBytes(file, 1024 ** 2), digest = (await readReferenceBytes(await inside(directory, `profiles/${profileId}.json.sha256`), 64)).toString();
    if (hashBytes(bytes) !== digest) throw new KitError("INVALID_INPUT", "Saved style profile hash changed.");
    const profile = styleProfileSchema.parse(JSON.parse(bytes.toString()));
    if (profile.id !== profileId || profile.source.analysisSha256 !== report.analysisSha256 || profile.source.referenceSha256 !== report.analysis.source.sha256) throw new KitError("INVALID_INPUT", "Saved style profile provenance changed.");
    return profile;
  }
  async apply(store: ProjectStore, id: string, profileId: string, projectId: string, revision: number, dryRun = false, clipIds?: string[]) {
    const profile = await this.profile(id, profileId), project = await store.get(projectId);
    if (project.revision !== revision) throw new KitError("CONFLICT", "Read the latest project revision before applying a profile.", 409);
    const registered = applyEditorOperations(project.timeline, [{ type: "add_style_profile", profile }]), plan = planStyleApplication(registered, profile.id, { clipIds });
    return dryRun ? { dryRun: true, revision, profile, ...plan } : store.view(await store.edit(projectId, revision, [{ type: "add_style_profile", profile }, { type: "apply_style", styleId: profile.id, ...(clipIds ? { clipIds } : {}) }]));
  }
}
