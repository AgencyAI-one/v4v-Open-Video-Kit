import { z } from "zod";
import { lstat, readdir, readFile } from "node:fs/promises";
import { technique, techniqueIdSchema, TECHNIQUE_VERSION } from "../core/techniques.js";
import { techniqueExampleTimeline } from "../core/technique-example.js";
import { timelineSchema } from "../core/schema.js";
import { inside, readJson, hashBytes } from "./files.js";
import { probeMedia } from "./probe.js";
import { KitError } from "./errors.js";
import path from "node:path";
import { packageRoot } from "./render-host.js";

export const bundledTechniqueDirectory = (id: string) => path.join(packageRoot, "library/techniques", technique(id).id);

const required = ["TECHNIQUE.md", "technique.json", "example.json", "prompt.md", "rubric.md", "review.json", "preview.mp4", "poster.png", "contact-sheet.png"] as const;
const sha = z.string().regex(/^[a-f\d]{64}$/);
export const techniqueManifestSchema = z.object({
  formatVersion: z.literal(1), kind: z.literal("technique"), id: techniqueIdSchema, version: z.literal(TECHNIQUE_VERSION), status: z.enum(["candidate", "verified"]),
  license: z.literal("Apache-2.0"), fontLicense: z.literal("OFL-1.1"), source: z.string().min(1).max(1000), rendererVersion: z.string().max(50), rendererSha256: sha,
  example: z.literal("example.json"), preview: z.literal("preview.mp4"), poster: z.literal("poster.png"),
  files: z.array(z.object({ path: z.enum(required), bytes: z.number().int().positive().max(25 * 1024 ** 2), sha256: sha }).strict()).length(required.length),
}).strict();
/** Reviewed data and bounded files only. No dynamic modules, remote media or external filenames. */
export async function validateTechniquePack(directory: string, options: { probe?: boolean } = {}) {
  const file = await inside(directory, "manifest.json");
  if ((await lstat(file)).isSymbolicLink()) throw new KitError("INVALID_INPUT", "Technique pack symlinks are not allowed.");
  const manifest = techniqueManifestSchema.parse(await readJson(file, 100_000)), names = new Set(manifest.files.map(file => file.path));
  if (names.size !== required.length) throw new KitError("INVALID_INPUT", "Technique pack paths are incomplete or duplicated.");
  let bytes = 0;
  for (const name of await readdir(directory)) {
    const target = await inside(directory, name), info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink() || name !== "manifest.json" && !names.has(name as typeof required[number])) throw new KitError("INVALID_INPUT", "Unexpected technique pack file or symlink.");
  }
  for (const entry of manifest.files) {
    const target = await inside(directory, entry.path), info = await lstat(target); bytes += info.size;
    if (info.size !== entry.bytes || bytes > 25 * 1024 ** 2 || hashBytes(await readFile(target)) !== entry.sha256) throw new KitError("INVALID_INPUT", `Technique pack integrity failed: ${entry.path}.`);
  }
  const item = technique(manifest.id), definition = await readJson(await inside(directory, "technique.json"), 100_000);
  if (JSON.stringify(definition) !== JSON.stringify(item)) throw new KitError("INVALID_INPUT", "Technique differs from the reviewed installed registry.");
  const timeline = timelineSchema.parse(await readJson(await inside(directory, "example.json")));
  if (JSON.stringify(timeline) !== JSON.stringify(techniqueExampleTimeline(item.id))) throw new KitError("INVALID_INPUT", "Technique example differs from the registered original study.");
  const review = z.object({ status: z.enum(["candidate", "verified"]), reviewer: z.string().min(1).nullable(), kind: z.literal("original-schematic-study"), frames: z.array(z.object({ time: z.number(), sha256: sha })).length(3), visual: z.string().min(1), audio: z.string().min(1), p0: z.array(z.string()).optional(), acceptedP1: z.array(z.string()).optional() }).passthrough().parse(await readJson(await inside(directory, "review.json"), 100_000));
  if (review.frames.some((frame, i) => frame.time !== [.5, 2, 3.5][i]) || review.frames[1].sha256 !== manifest.files.find(file => file.path === "poster.png")?.sha256) throw new KitError("INVALID_INPUT", "Technique frame evidence does not match its poster/times.");
  if (manifest.status === "verified" && (review.status !== "verified" || !review.reviewer || !review.p0 || review.p0.length || !review.acceptedP1)) throw new KitError("INVALID_INPUT", "Verified technique needs a recorded reviewer, no P0 and explicit remaining limitations.");
  const preview = options.probe ? await probeMedia(await inside(directory, "preview.mp4")) : undefined;
  if (preview && (preview.kind !== "video" || preview.width !== 640 || preview.height !== 360 || preview.fps !== 24 || preview.hasAudio || Math.abs(preview.duration - 4) > 1 / 24)) throw new KitError("INVALID_INPUT", "Technique preview does not match its declared silent four-second format.");
  return { manifest, technique: item, timeline, review, bytes, preview };
}
