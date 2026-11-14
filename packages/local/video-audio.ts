import { ffmpegPath, measureLoudness, type Loudness } from "./audio.js";
import { runProcess } from "./process.js";
import { KitError } from "./errors.js";

export function videoLoudnessPass(value: Loudness) {
  return value.silent || value.integratedLufs !== null && Math.abs(value.integratedLufs + 14) <= 1 && value.truePeakDbtp !== null && value.truePeakDbtp <= -1.5;
}

/** Lossy audio can overshoot the normalized PCM peak. Remux from the original
 * PCM with bounded gain correction; never repeat the expensive video encode. */
export async function muxVideoAudio(video: string, audio: string, output: string, duration: number, format: "mp4" | "webm", options: { normalize?: boolean; signal: AbortSignal; onCorrection?: () => void }) {
  let gainDb = 0, bitrateKbps = 192, loudness: Loudness | undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    options.signal.throwIfAborted();
    await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-map_metadata", "-1", "-c:v", "copy", "-c:a", format === "mp4" ? "aac" : "libopus", "-b:a", `${bitrateKbps}k`, "-ar", "48000", "-af", `${gainDb ? `volume=${gainDb}dB,` : ""}apad`, "-t", String(duration), ...(format === "mp4" ? ["-movflags", "+faststart"] : []), output], { signal: options.signal, timeout: 600000 });
    loudness = await measureLoudness(output, options.signal);
    if (options.normalize === false || videoLoudnessPass(loudness)) return { loudness, gainDb, bitrateKbps };
    const { integratedLufs: level, truePeakDbtp: peak } = loudness;
    if (level === null || peak === null || !Number.isFinite(level) || !Number.isFinite(peak)) break;
    // AAC's quantization can create intersample peaks even when PCM is safe.
    // A higher-quality encode often preserves both original LUFS and true peak.
    if (format === "mp4" && bitrateKbps === 192 && peak > -1.5) {
      bitrateKbps = 320; options.onCorrection?.(); continue;
    }
    // Keep margin below the output peak ceiling, while preserving the LUFS band.
    const correction = Math.min(-14 - level, -1.8 - peak);
    const predicted = level + correction;
    if (predicted < -15 || predicted > -13 || Math.abs(correction) < .005 || attempt === 3) break;
    gainDb = Math.round((gainDb + correction) * 1000) / 1000;
    options.onCorrection?.();
  }
  throw new KitError("RENDER_FAILED", "Encoded audio did not meet the -14 LUFS ±1 / ≤-1.5 dBTP profile after bounded audio correction.", 422, loudness);
}
