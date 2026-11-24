import { spawn } from "node:child_process";
import { referenceOptionsSchema } from "../core/reference-style.js";
import { KitError } from "./errors.js";
import { SAFE_MEDIA_INPUT } from "./probe.js";

const WIDTH = 96, HEIGHT = 54, SIZE = WIDTH * HEIGHT * 3;
const round = (value: number) => Math.round(value * 1e6) / 1e6;
type Sample = { time: number; pixel: number; histogram: number; backTwo: number };
/** Streaming bounded RGB measurements. No reference pixels survive in this result. */
export async function scanReference(file: string, duration: number, input: unknown = {}, signal?: AbortSignal) {
  const options = referenceOptionsSchema.parse(input), samples: Sample[] = [], counts = new Float64Array(512), sums = new Float64Array(512 * 3);
  let previous: Buffer | undefined, beforePrevious: Buffer | undefined, previousHistogram: Float64Array | undefined;
  if (signal?.aborted) throw new KitError("CANCELLED", "Reference analysis cancelled.", 499);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.env.V4V_FFMPEG || "ffmpeg", ["-v", "error", "-xerror", ...SAFE_MEDIA_INPUT, "-i", file, "-map", "0:V:0", "-an", "-vf", `setpts=PTS-STARTPTS,${duration ? `fps=${options.sampleFps}:eof_action=pass,` : ""}scale=${WIDTH}:${HEIGHT}:flags=area`, ...(!duration ? ["-frames:v", "1"] : []), "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let pending = Buffer.alloc(0), failure: Error | undefined, stderr = "";
    const stop = (error: Error) => { failure ||= error; child.kill("SIGKILL"); };
    const cancel = () => stop(new KitError("CANCELLED", "Reference analysis cancelled.", 499));
    const timer = setTimeout(() => stop(new KitError("RENDER_TIMEOUT", "Reference analysis exceeded 180 seconds.", 503)), 180000);
    signal?.addEventListener("abort", cancel, { once: true }); if (signal?.aborted) cancel();
    child.stdout.on("data", (chunk: Buffer) => {
      if (failure) return;
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= SIZE) {
        if (samples.length >= 7201) { stop(new KitError("INVALID_INPUT", "Reference exceeded the decoded sample limit.")); return; }
        const frame = Buffer.from(pending.subarray(0, SIZE)); pending = pending.subarray(SIZE);
        const histogram = new Float64Array(512); let pixel = 0, backTwo = 0;
        for (let i = 0; i < SIZE; i += 3) {
          const bin = (frame[i] >> 5) * 64 + (frame[i + 1] >> 5) * 8 + (frame[i + 2] >> 5);
          histogram[bin]++; counts[bin]++;
          for (let c = 0; c < 3; c++) { sums[bin * 3 + c] += frame[i + c]; if (previous) pixel += Math.abs(frame[i + c] - previous[i + c]); if (beforePrevious) backTwo += Math.abs(frame[i + c] - beforePrevious[i + c]); }
        }
        let distance = 0;
        if (previousHistogram) for (let i = 0; i < 512; i++) distance += Math.abs(histogram[i] - previousHistogram[i]);
        samples.push({ time: round(samples.length / options.sampleFps), pixel: round(pixel / (SIZE * 255)), histogram: round(distance / (WIDTH * HEIGHT * 2)), backTwo: beforePrevious ? round(backTwo / (SIZE * 255)) : 1 });
        beforePrevious = previous; previous = frame; previousHistogram = histogram;
      }
    });
    child.stderr.on("data", data => { stderr = (stderr + data).slice(-2000); });
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener("abort", cancel); };
    child.on("error", error => { cleanup(); reject(new KitError("UNSUPPORTED_CAPABILITY", `Cannot start FFmpeg: ${error.message}`, 503)); });
    child.on("close", code => { cleanup(); if (failure) reject(failure); else if (code !== 0 || pending.length || !samples.length) reject(new KitError("RENDER_FAILED", `Reference decoding failed: ${stderr}`, 503)); else resolve(); });
  });
  if (duration && Math.abs(samples.length - duration * options.sampleFps) > 1.5) throw new KitError("INVALID_INPUT", "Decoded reference duration differs from metadata; use a complete source.");
  const candidates = samples.map((sample, i) => i > 0 && sample.histogram >= options.cutThreshold && sample.pixel >= Math.max(0.1, options.cutThreshold * 0.45));
  const transient = new Set<number>();
  for (let i = 2; i < samples.length; i++) if (candidates[i] && candidates[i - 1] && samples[i].backTwo < 0.06) { transient.add(i); transient.add(i - 1); }
  const cuts = samples.flatMap((s, i) => candidates[i] && !transient.has(i) && s.time < duration ? [{ time: s.time, pixelChange: s.pixel, histogramChange: s.histogram, confidence: s.histogram >= 0.6 && s.pixel >= 0.2 ? "medium" as const : "low" as const }] : []);
  const boundaries = [0, ...cuts.map(c => c.time), duration], lengths = boundaries.slice(1).map((t, i) => round(t - boundaries[i])), sorted = [...lengths].sort((a, b) => a - b);
  const motion = samples.filter((_, i) => i > 0 && !candidates[i] && !transient.has(i));
  const palette = [...counts].map((count, bin) => ({ count, bin })).filter(v => v.count).sort((a, b) => b.count - a.count).slice(0, 8).map(({ count, bin }) => ({ color: "#" + [0, 1, 2].map(c => Math.round(sums[bin * 3 + c] / count).toString(16).padStart(2, "0")).join(""), fraction: round(count / (samples.length * WIDTH * HEIGHT)) }));
  return { samples: samples.length, palette, cuts, rhythm: duration ? { estimatedShotLengths: lengths, medianSeconds: (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2, precisionSeconds: 1 / options.sampleFps, verified: false as const } : null,
    visualChange: duration ? { average: round(motion.reduce((sum, s) => sum + s.pixel, 0) / Math.max(1, motion.length)), interpretation: "pixel-change-not-camera-motion" as const } : null };
}
