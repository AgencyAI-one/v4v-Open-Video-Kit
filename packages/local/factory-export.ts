import type { Timeline } from "../core/schema.js";
import { timelineDuration } from "../core/schema.js";
import { probeMedia, SAFE_MEDIA_INPUT } from "./probe.js";
import { measureAudioSignal, ffmpegPath } from "./audio.js";
import { runProcess } from "./process.js";
import { KitError } from "./errors.js";

/** Decode the complete final movie, not only its container header, before release. */
export async function inspectFactoryExport(file: string, timeline: Timeline, audioRequired: boolean, signal?: AbortSignal) {
  const probe = await probeMedia(file), duration = timelineDuration(timeline);
  if (probe.kind !== "video" || probe.width !== timeline.width || probe.height !== timeline.height || Math.abs(probe.duration - duration) > 1 / timeline.fps + .05 || Math.abs((probe.fps || 0) - timeline.fps) > .01) throw new KitError("INVALID_INPUT", "Export format, fps or duration differs from the reviewed montage.");
  const { stdout } = await runProcess(ffmpegPath(), ["-v", "error", "-xerror", "-nostdin", ...SAFE_MEDIA_INPUT, "-i", file, "-map", "0:v:0", "-map", "0:a?", "-progress", "pipe:1", "-f", "null", "-"], { timeout: Math.min(1800000, Math.max(60000, duration * 5000)), maxBytes: 1048576, signal });
  const frames = Number([...stdout.matchAll(/^frame=(\d+)\s*$/gm)].at(-1)?.[1]);
  if (!Number.isFinite(frames) || Math.abs(frames - Math.ceil(duration * timeline.fps)) > 1 || !stdout.includes("progress=end")) throw new KitError("INVALID_INPUT", "The final movie does not decode to the expected frame count.");
  if (audioRequired && (!probe.hasAudio || (await measureAudioSignal(file, signal)).silent)) throw new KitError("INVALID_INPUT", "The final export does not contain the requested non-silent audio.");
  return { ...probe, decodedFrames: frames, fullDecodeVerified: true as const };
}
