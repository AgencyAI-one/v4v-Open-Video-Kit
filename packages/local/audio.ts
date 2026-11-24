import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { timelineDuration, editorMaxSeconds, type EditorClip, type Timeline } from "../core/schema.js";
import { KitError } from "./errors.js";
import { runProcess } from "./process.js";
import { SAFE_MEDIA_INPUT } from "./probe.js";
import { sampleAudioEnvelope } from "../core/audio-envelope.js";

export type AudioSource = { path: string; hasAudio: boolean; duration: number };
export type Loudness = { integratedLufs: number | null; truePeakDbtp: number | null; rangeLu: number | null; silent: boolean };
export const ffmpegPath = () => process.env.V4V_FFMPEG || "ffmpeg";
export function audibleClips(timeline: Timeline) {
  return timeline.clips.filter(clip => {
    const track = timeline.tracks.find(t => t.id === clip.trackId);
    return ["audio", "video", "shot"].includes(clip.kind) && (clip.assetId || clip.shot?.resultAssetId) && clip.volume > 0 && track && !track.muted && !track.hidden;
  });
}
function segmentFilter(clip: EditorClip, index: number, from: number, duration: number, envelopeInput?: number) {
  const local = Math.max(0, from - clip.start), length = Math.min(clip.duration - local, from + duration - Math.max(from, clip.start));
  const delay = Math.round(Math.max(0, clip.start - from) * 48000);
  const filters = ["aresample=48000", ...(clip.speed !== 1 ? [`asetrate=48000*${clip.speed}`, "aresample=48000"] : []),
    "aformat=channel_layouts=stereo", `asetpts=PTS-STARTPTS+${local}/TB`, `volume=${clip.volume}`,
    ...(clip.fadeIn ? [`afade=t=in:st=0:d=${clip.fadeIn}`] : []),
    ...(clip.fadeOut ? [`afade=t=out:st=${clip.duration - clip.fadeOut}:d=${clip.fadeOut}`] : []),
    "asetpts=PTS-STARTPTS", `atrim=duration=${length}`];
  if (envelopeInput !== undefined) return `[${index}:a:0]${filters.join(",")}[base${index}];[base${index}][${envelopeInput}:a:0]amultiply,adelay=${delay}S:all=1[a${index}]`;
  return `[${index}:a:0]${filters.join(",")},adelay=${delay}S:all=1[a${index}]`;
}
function loudnessJson(stderr: string): Record<string, string> {
  const match = stderr.match(/\{\s*"input_i"[\s\S]*?\}/);
  if (!match) throw new KitError("RENDER_FAILED", "FFmpeg did not return a loudness measurement.");
  return JSON.parse(match[0]);
}
export async function measureLoudness(file: string, signal?: AbortSignal): Promise<Loudness> {
  const result = await runProcess(ffmpegPath(), ["-hide_banner", "-nostdin", ...SAFE_MEDIA_INPUT, "-i", file, "-vn", "-af", "loudnorm=I=-14:TP=-2:LRA=11:print_format=json", "-f", "null", "-"], { signal, timeout: 600000 });
  const info = loudnessJson(result.stderr), number = (s: string) => Number.isFinite(Number(s)) ? Number(s) : null;
  return { integratedLufs: number(info.input_i), truePeakDbtp: number(info.input_tp), rangeLu: number(info.input_lra), silent: !Number.isFinite(Number(info.input_i)) };
}
/** Sample energy distinguishes digital silence from a short sound below the R128 gate. */
export async function measureAudioSignal(file: string, signal?: AbortSignal) {
  const result = await runProcess(ffmpegPath(), ["-hide_banner", "-nostdin", ...SAFE_MEDIA_INPUT, "-i", file, "-vn", "-af", "astats=measure_perchannel=none:measure_overall=Peak_level+RMS_level", "-f", "null", "-"], { signal, timeout: 600000 });
  const value = (label: string) => {
    const match = [...result.stderr.matchAll(new RegExp(`${label} level dB: (-?inf|[-+0-9.]+)`, "g"))].at(-1);
    if (!match) throw new KitError("RENDER_FAILED", "FFmpeg did not return an audio signal measurement.");
    if (match[1] === "-inf") return null;
    const number = Number(match[1]); if (!Number.isFinite(number)) throw new KitError("RENDER_FAILED", "Invalid audio signal measurement."); return number;
  };
  const peakDbfs = value("Peak"), rmsDbfs = value("RMS"); return { peakDbfs, rmsDbfs, silent: peakDbfs === null };
}
async function normalizeLoudness(file: string, output: string, target: number, signal?: AbortSignal) {
  const base = `loudnorm=I=${target}:TP=-2:LRA=11`;
  const command = (args: string[]) => runProcess(ffmpegPath(), ["-hide_banner", "-nostdin", "-y", "-i", file, ...args], { signal, timeout: 600000 });
  const measurement = await command(["-af", base + ":print_format=json", "-f", "null", "-"]);
  const info = loudnessJson(measurement.stderr);
  if (!Number.isFinite(Number(info.input_i))) return file;
  const filter = `${base}:measured_I=${Number(info.input_i)}:measured_TP=${Number(info.input_tp)}:measured_LRA=${Number(info.input_lra)}:measured_thresh=${Number(info.input_thresh)}:offset=${Number(info.target_offset)}:linear=true`;
  await command(["-af", filter, "-c:a", "pcm_f32le", "-ar", "48000", "-ac", "2", output]);
  return output;
}

/** Sample-bounded windows preserve absolute fades and don't add codec padding between clips. */
export async function mixAudio(timeline: Timeline, sources: Map<string, AudioSource>, directory: string, options: { normalize?: boolean; durationSeconds?: number; signal?: AbortSignal; onProgress?: (stage: string, progress: number) => void } = {}) {
  const originalDuration = timelineDuration(timeline), duration = options.durationSeconds ?? originalDuration;
  if (!Number.isFinite(duration) || duration < originalDuration - 1e-6 || duration > editorMaxSeconds(timeline) + .001) throw new KitError("INVALID_INPUT", "Audio measurement duration must contain its clips and stay within the project limit.");
  const clips = audibleClips(timeline).filter(clip => {
    const source = sources.get((clip.assetId || clip.shot?.resultAssetId)!);
    if (!source) throw new KitError("MISSING_ASSET", `Audio source is missing: ${clip.name}.`);
    if (!source.hasAudio && clip.kind === "audio") throw new KitError("INVALID_INPUT", `No audio stream in ${clip.name}.`);
    const overrun = clip.trimStart + clip.duration * clip.speed - source.duration;
    if (source.hasAudio && overrun > 0.06) throw new KitError("INVALID_INPUT", `Audio clip ${clip.name} (${clip.id}) exceeds its source by ${overrun.toFixed(3)} s. Shorten it to ${Math.max(0, (source.duration - clip.trimStart) / clip.speed).toFixed(3)} s or less.`);
    return source.hasAudio;
  });
  if (!clips.length) return undefined;
  const ffmpeg = (args: string[]) => runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-threads", "2", ...args], { signal: options.signal, timeout: 600000 });
  const voiceTrackId = timeline.audioSettings?.voiceMastering?.trackId;
  if (options.normalize !== false && voiceTrackId) {
    if (!timeline.tracks.some(track => track.id === voiceTrackId && track.kind === "audio") || !clips.some(clip => clip.trackId === voiceTrackId)) throw new KitError("INVALID_INPUT", "Select an audible voice track for mastering.");
    options.onProgress?.("mastering_voice", 0);
    const mixStem = async (name: string, voice: boolean) => {
      const work = path.join(directory, name);
      await mkdir(work);
      return mixAudio({ ...timeline, clips: clips.filter(clip => (clip.trackId === voiceTrackId) === voice) }, sources, work, { normalize: false, durationSeconds: duration, signal: options.signal });
    };
    const voice = await mixStem("voice-stem", true);
    const mastered = await normalizeLoudness(voice!, path.join(directory, "mastered-voice.wav"), -14.2, options.signal);
    const backing = await mixStem("backing-stem", false);
    if (!backing) return mastered;
    const joined = path.join(directory, "joined-stems.wav");
    await ffmpeg(["-i", mastered, "-i", backing, "-filter_complex", "amix=inputs=2:normalize=0:dropout_transition=0", "-c:a", "pcm_f32le", joined]);
    return normalizeLoudness(joined, path.join(directory, "normalized.wav"), -14, options.signal);
  }
  const chunks: string[] = [];
  // FFmpeg 7+ reads option arguments with -/name; newer releases removed the old
  // filter_complex_script alias. Keep file input to avoid Windows command limits.
  let filterOption = "-/filter_complex";
  for (let from = 0; from < duration; from += 30) {
    const length = Math.min(30, duration - from), active = clips.filter(c => c.start < from + length && c.start + c.duration > from);
    if (active.length > 64) throw new KitError("INVALID_INPUT", "Audio supports up to 64 simultaneous sources per 30-second window.");
    options.onProgress?.("mixing_audio", from / duration);
    const name = `segment-${chunks.length}.flac`, destination = path.join(directory, name);
    if (!active.length) await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", String(length), "-c:a", "flac", destination]);
    else {
      const inputs = active.flatMap(clip => {
        const local = Math.max(0, from - clip.start), take = Math.min(clip.duration - local, from + length - Math.max(from, clip.start));
        return [...SAFE_MEDIA_INPUT, "-ss", String(clip.trimStart + local * clip.speed), "-t", String(take * clip.speed), "-i", sources.get((clip.assetId || clip.shot?.resultAssetId)!)!.path];
      });
      const envelopeInputs = new Map<number, number>();
      for (let i = 0; i < active.length; i++) {
        const clip = active[i]; if (!clip.audioEnvelope) continue;
        options.signal?.throwIfAborted();
        const local = Math.max(0, from - clip.start), take = Math.min(clip.duration - local, from + length - Math.max(from, clip.start));
        const levels = sampleAudioEnvelope(clip.audioEnvelope, local, Math.max(1, Math.round(take * 48000)), 48000), bytes = Buffer.alloc(levels.length * 8);
        for (let n = 0; n < levels.length; n++) { bytes.writeFloatLE(levels[n], n * 8); bytes.writeFloatLE(levels[n], n * 8 + 4); }
        const file = path.join(directory, `gain-${i}.f32`); await writeFile(file, bytes);
        envelopeInputs.set(i, active.length + envelopeInputs.size);
        inputs.push("-protocol_whitelist", "file,pipe", "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", file);
      }
      const sampleCount = Math.round(length * 48000);
      const filter = active.map((clip, i) => segmentFilter(clip, i, from, length, envelopeInputs.get(i))).join(";\n") + `;\n${active.map((_, i) => `[a${i}]`).join("")}amix=inputs=${active.length}:normalize=0:dropout_transition=0,asetpts=N/SR/TB,apad=whole_len=${sampleCount},atrim=end_sample=${sampleCount}[mix]`;
      const script = path.join(directory, "mix.txt"); await writeFile(script, filter);
      const encode = () => ffmpeg([...inputs, "-filter_complex_threads", "1", filterOption, script, "-map", "[mix]", "-c:a", "flac", "-sample_fmt", "s32", "-ar", "48000", destination]);
      try { await encode(); }
      catch (error) {
        if (filterOption !== "-/filter_complex" || !(error instanceof KitError) || !/Unrecognized option ['"]\/filter_complex['"]/.test(error.message)) throw error;
        filterOption = "-filter_complex_script"; await encode();
      }
    }
    chunks.push(name);
  }
  const list = path.join(directory, "segments.txt"); await writeFile(list, chunks.map(name => `file '${name}'`).join("\n"));
  const raw = path.join(directory, "mixed.wav"), output = path.join(directory, "normalized.wav");
  await ffmpeg(["-protocol_whitelist", "file,pipe", "-f", "concat", "-safe", "1", "-i", list, "-af", `asetpts=N/SR/TB,apad=whole_len=${Math.round(duration * 48000)},atrim=end_sample=${Math.round(duration * 48000)}`, "-c:a", "pcm_f32le", "-ar", "48000", "-ac", "2", raw]);
  if (options.normalize === false) return raw;
  options.onProgress?.("normalizing_audio", 0);
  return normalizeLoudness(raw, output, -14, options.signal);
}
