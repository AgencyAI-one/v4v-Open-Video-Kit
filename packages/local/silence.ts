import { spawn } from "node:child_process";
import { silenceOptionsSchema, proposeSilenceCuts, type SilenceMeasurement, type SilenceOptions } from "../core/silence.js";
import { timelineSchema, type Timeline } from "../core/schema.js";
import { type TimeRange } from "../core/time-removal.js";
import { ffmpegPath } from "./audio.js";
import { SAFE_MEDIA_INPUT } from "./probe.js";
import { runProcess } from "./process.js";
import { hashBytes, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";
import { ProjectStore } from "./project-store.js";

const sampleRate = 16000, windowFrames = 320;
let active = 0;
/** A bounded streaming PCM measurement, preserving channels so opposite-phase stereo cannot cancel speech. */
export async function measureQuietAudio(file: string, sourceStart: number, sourceDuration: number, thresholdDbfs: number, signal?: AbortSignal, onWindow?: (value: { start: number; end: number; rms: number; peak: number }) => void): Promise<SilenceMeasurement> {
  if (![sourceStart, sourceDuration, thresholdDbfs].every(Number.isFinite) || sourceStart < 0 || sourceDuration <= 0 || sourceDuration > 28800 || thresholdDbfs < -70 || thresholdDbfs > -20) throw new KitError("INVALID_INPUT", "Invalid audio analysis bounds.");
  if (signal?.aborted) throw new KitError("CANCELLED", "Analysis cancelled.", 499);
  if (active >= 2) throw new KitError("CONFLICT", "Two audio analyses are already running. Retry after one finishes.", 429);
  active++;
  try {
    const probe = await runProcess(process.env.V4V_FFPROBE || "ffprobe", ["-v", "error", ...SAFE_MEDIA_INPUT, "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "json", file], { signal, timeout: 20000, maxBytes: 65536 });
    const channels: number = JSON.parse(probe.stdout).streams?.[0]?.channels;
    if (!Number.isInteger(channels) || channels < 1 || channels > 8) throw new KitError("INVALID_INPUT", "Analysis requires an audio stream with one to eight channels.");
    return await new Promise<SilenceMeasurement>((resolve, reject) => {
      const child = spawn(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-threads", "2", ...SAFE_MEDIA_INPUT, "-ss", String(sourceStart), "-i", file, "-t", String(sourceDuration), "-map", "0:a:0", "-vn", "-ar", String(sampleRate), "-c:a", "pcm_f32le", "-f", "f32le", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      const quietRanges: TimeRange[] = [], sums = Array<number>(channels).fill(0), totalSums = Array<number>(channels).fill(0);
      let pending = Buffer.alloc(0), stderr = "", frames = 0, windowCount = 0, peak = 0, windowPeak = 0, audibleFrames = 0, failure: Error | undefined;
      const threshold = 10 ** (thresholdDbfs / 20), peakGuard = 10 ** ((thresholdDbfs + 6) / 20), frameBytes = channels * 4;
      const stop = (error: Error) => { failure ||= error; child.kill("SIGKILL"); };
      const abort = () => stop(new KitError("CANCELLED", "Analysis cancelled.", 499));
      const timer = setTimeout(() => stop(new KitError("RENDER_TIMEOUT", "Audio analysis exceeded two minutes.", 503)), 120000);
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      const cleanup = () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); };
      const finishWindow = () => {
        if (!windowCount) return;
        const rms = Math.sqrt(Math.max(...sums) / windowCount), quiet = rms <= threshold && windowPeak <= peakGuard;
        try { onWindow?.({ start: (frames - windowCount) / sampleRate, end: frames / sampleRate, rms, peak: windowPeak }); }
        catch (error) { stop(error instanceof Error ? error : new Error(String(error))); }
        if (quiet) {
          const start = (frames - windowCount) / sampleRate, end = frames / sampleRate, last = quietRanges.at(-1);
          if (last && Math.abs(last.end - start) < 1 / sampleRate) last.end = end;
          else quietRanges.push({ start, end });
          if (quietRanges.length > 20000) stop(new KitError("INVALID_INPUT", "Audio has too many alternating quiet intervals. Analyze a shorter clip."));
        } else audibleFrames += windowCount;
        sums.fill(0); windowCount = 0; windowPeak = 0;
      };
      child.stdout.on("data", (chunk: Buffer) => {
        if (failure) return;
        const bytes = pending.length ? Buffer.concat([pending, chunk]) : chunk, complete = bytes.length - bytes.length % frameBytes;
        if (frames + complete / frameBytes > Math.ceil((sourceDuration + .1) * sampleRate)) { stop(new KitError("IO_ERROR", "Decoder exceeded the requested audio duration.")); return; }
        for (let offset = 0; offset < complete; offset += frameBytes) {
          for (let channel = 0; channel < channels; channel++) {
            const value = bytes.readFloatLE(offset + channel * 4);
            if (!Number.isFinite(value)) { stop(new KitError("INVALID_INPUT", "Audio contains a non-finite sample.")); return; }
            const energy = value * value; sums[channel] += energy; totalSums[channel] += energy;
            peak = Math.max(peak, Math.abs(value)); windowPeak = Math.max(windowPeak, Math.abs(value));
          }
          frames++; windowCount++; if (windowCount === windowFrames) finishWindow();
        }
        pending = Buffer.from(bytes.subarray(complete));
      });
      child.stderr.on("data", data => { stderr = (stderr + data).slice(-3000); });
      child.on("error", error => { cleanup(); reject(new KitError("UNSUPPORTED_CAPABILITY", `Cannot start audio decoder: ${error.message}`, 503)); });
      child.on("close", code => {
        cleanup(); finishWindow();
        if (failure) { reject(failure); return; }
        if (code !== 0) { reject(new KitError("RENDER_FAILED", `Audio decoding failed: ${stderr.replaceAll(file, "[source]")}`, 503)); return; }
        if (pending.length || !frames || frames / sampleRate < sourceDuration - .06) { reject(new KitError("INVALID_INPUT", "The audio source ends before the selected clip. Adjust its trim before analysis.")); return; }
        const db = (v: number) => v > 0 ? 20 * Math.log10(v) : null;
        resolve({ sourceStart, sourceDuration, analyzedDuration: frames / sampleRate, sampleRate, channels, windowSeconds: windowFrames / sampleRate,
          thresholdDbfs, peakGuardDbfs: thresholdDbfs + 6, peakDbfs: db(peak), rmsDbfs: db(Math.sqrt(Math.max(...totalSums) / frames)), quietRanges, audibleSeconds: audibleFrames / sampleRate });
      });
    });
  } finally { active--; }
}

export async function inspectTimelineSilence(raw: Timeline, clipId: string, file: string, rawOptions: Partial<SilenceOptions> = {}, signal?: AbortSignal) {
  const timeline = timelineSchema.parse(raw), options = silenceOptionsSchema.parse(rawOptions), clip = timeline.clips.find(c => c.id === clipId);
  if (!clip || !["audio", "video", "shot"].includes(clip.kind) || !(clip.assetId || clip.shot?.resultAssetId)) throw new KitError("INVALID_INPUT", "Select an audio or video clip with an actual source.");
  const measurement = await measureQuietAudio(file, clip.trimStart, clip.duration * clip.speed, options.thresholdDbfs, signal);
  return { timelineHash: hashBytes(jsonBytes(timeline)), ...proposeSilenceCuts(timeline, clip.id, measurement, options) };
}
export async function inspectProjectSilence(store: ProjectStore, id: string, revision: number, clipId: string, options: Partial<SilenceOptions> = {}, signal?: AbortSignal) {
  const project = await store.get(id);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed. Read its current revision before analyzing.", 409);
  const clip = project.timeline.clips.find(c => c.id === clipId), assetId = clip?.assetId || clip?.shot?.resultAssetId, asset = project.assets.find(a => a.id === assetId);
  if (!assetId || !asset?.hasAudio) throw new KitError("INVALID_INPUT", "Select a clip with an audio stream.");
  const proposal = await inspectTimelineSilence(project.timeline, clipId, await store.assetPath(project, assetId, true), options, signal);
  if ((await store.get(id)).revision !== revision) throw new KitError("CONFLICT", "Project changed during analysis. Analyze its current revision.", 409);
  return { projectId: id, revision, sourceSha256: asset.sha256, ...proposal };
}
