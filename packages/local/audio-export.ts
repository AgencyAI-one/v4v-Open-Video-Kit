import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { audioSettingsSchema, type AudioExportFormat } from "../core/audio-settings.js";
import { timelineDuration } from "../core/schema.js";
import { audibleClips, ffmpegPath, measureLoudness, mixAudio, type AudioSource } from "./audio.js";
import { ProjectStore, renderSnapshotSchema } from "./project-store.js";
import { atomicWrite, hashBytes, jsonBytes } from "./files.js";
import { probeMedia, SAFE_MEDIA_INPUT } from "./probe.js";
import { runProcess } from "./process.js";
import { KitError } from "./errors.js";
import type { RenderOptions } from "./render.js";

/** Long audio uses FFmpeg windows and a static cover, never thousands of browser frames. */
export async function renderAudioProject(store: ProjectStore, id: string, revision: number, destination: string, format: AudioExportFormat, options: Omit<RenderOptions, "format"> = {}) {
  const started = Date.now(), output = path.resolve(destination);
  if (!options.overwrite) { try { await stat(output); throw new KitError("CONFLICT", "Output exists. Choose another filename or overwrite explicitly.", 409); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; } }
  const snapshot = renderSnapshotSchema.parse(options.snapshot || await store.snapshot(id, revision));
  if (snapshot.projectId !== id || snapshot.revision !== revision) throw new KitError("INVALID_INPUT", "Snapshot does not match this project revision.");
  const timeline = snapshot.timeline, duration = timelineDuration(timeline), settings = audioSettingsSchema.parse(timeline.audioSettings || {});
  if (format === "mp4-cover" && !settings.coverAssetId) throw new KitError("INVALID_INPUT", "Choose an album cover before exporting MP4 with cover.");
  const timeout = AbortSignal.timeout(options.timeoutMs || 1800000), signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  await mkdir(path.dirname(output), { recursive: true }); const temporary = await mkdtemp(path.join(path.dirname(output), ".v4v-audio-"));
  try {
    const sources = new Map<string, AudioSource>();
    for (const clip of audibleClips(timeline)) { const asset = (clip.assetId || clip.shot?.resultAssetId)!; if (sources.has(asset)) continue; const file = await store.assetPath(snapshot, asset, true), probe = await probeMedia(file); sources.set(asset, { path: file, duration: probe.duration, hasAudio: probe.hasAudio }); }
    const audio = await mixAudio(timeline, sources, temporary, { normalize: options.normalizeAudio, signal, onProgress: (stage, progress) => options.onProgress?.({ stage, progress }) });
    if (!audio) throw new KitError("INVALID_INPUT", "Add an audible source. Check layer mute, visibility and clip volume.");
    let cover: string | undefined;
    if (settings.coverAssetId) {
      const asset = snapshot.assets.find(a => a.id === settings.coverAssetId); if (asset?.kind !== "image") throw new KitError("INVALID_INPUT", "Album cover must be an image.");
      const source = await store.assetPath(snapshot, settings.coverAssetId, true); cover = path.join(temporary, "cover.jpg");
      await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...SAFE_MEDIA_INPUT, "-i", source, "-frames:v", "1", "-vf", "scale=1920:1920:force_original_aspect_ratio=decrease", "-threads", "1", "-c:v", "mjpeg", "-q:v", "2", cover], { signal });
    }
    const final = path.join(temporary, format === "mp3" ? "result.mp3" : "result.mp4");
    const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", audio];
    if (cover) args.push(...(format === "mp4-cover" ? ["-loop", "1", "-framerate", "2"] : []), "-i", cover);
    args.push("-map", "0:a:0", "-map_metadata", "-1");
    const tags = { ...settings.metadata, title: settings.metadata.title || timeline.title };
    const names: Record<keyof typeof tags, string> = { title: "title", artist: "artist", album: "album", albumArtist: "album_artist", composer: "composer", year: "date", track: "track", genre: "genre", comment: "comment", copyright: "copyright" };
    for (const key of Object.keys(names) as Array<keyof typeof tags>) if (tags[key]) args.push("-metadata", `${names[key]}=${tags[key]}`);
    args.push("-ar", "48000", "-ac", "2", "-b:a", `${settings.bitrateKbps}k`);
    if (format === "mp3") {
      args.push("-c:a", "libmp3lame", "-id3v2_version", "3", "-write_id3v1", "0", "-write_xing", "1");
      if (cover) args.push("-map", "1:v:0", "-c:v", "copy", "-disposition:v:0", "attached_pic", "-metadata:s:v:0", "title=Album cover", "-metadata:s:v:0", "comment=Cover (Front)");
    } else args.push("-map", "1:v:0", "-c:a", "aac", "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-tune", "stillimage", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "2", "-g", "120", "-vf", `scale=${timeline.width}:${timeline.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${timeline.width}:${timeline.height}:(ow-iw)/2:(oh-ih)/2:color=${timeline.background.replace("#", "0x")},setsar=1`, "-movflags", "+faststart");
    args.push("-t", String(duration), final); options.onProgress?.({ stage: "encoding", progress: 0 });
    await runProcess(ffmpegPath(), args, { signal, timeout: 1800000 });
    const size = (await stat(final)).size; if (size > 300 * 1024 ** 2) throw new KitError("INVALID_INPUT", "Audio export exceeds 300 MiB. Reduce bitrate or split the project.");
    const loudness = await measureLoudness(final, signal), probe = await probeMedia(final);
    if (options.normalizeAudio !== false && !loudness.silent && (loudness.integratedLufs === null || Math.abs(loudness.integratedLufs + 14) > 1 || loudness.truePeakDbtp === null || loudness.truePeakDbtp > -1)) throw new KitError("RENDER_FAILED", "Encoded audio did not meet the requested loudness profile.", 422, loudness);
    const report = { projectId: id, revision, snapshotId: snapshot.id, timelineHash: snapshot.timelineHash, engineVersion: snapshot.engineVersion, format, output, duration: probe.duration, expectedDuration: duration, width: probe.width, height: probe.height, fps: format === "mp4-cover" ? 2 : undefined, hasAudio: true, loudness, tags, bytes: size, sha256: hashBytes(await readFile(final)), elapsedMs: Date.now() - started };
    await copyFile(final, output, options.overwrite ? 0 : constants.COPYFILE_EXCL);
    await atomicWrite(`${output}.snapshot.json`, jsonBytes(snapshot)); await atomicWrite(`${output}.report.json`, jsonBytes(report));
    options.onProgress?.({ stage: "completed", progress: 1 }); return report;
  } finally { await rm(temporary, { recursive: true, force: true }); }
}
