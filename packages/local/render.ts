import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { mkdir, mkdtemp, readFile, copyFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { snapshotTimes, checkTimeline } from "../core/check.js";
import { timelineDuration } from "../core/schema.js";
import { atomicWrite, hashBytes, hashFile, jsonBytes } from "./files.js";
import { ProjectStore, renderSnapshotSchema, type RenderSnapshot } from "./project-store.js";
import { openFrameSession, renderFrames, packageRoot } from "./render-host.js";
import { audibleClips, ffmpegPath, measureLoudness, mixAudio, type AudioSource } from "./audio.js";
import { probeMedia } from "./probe.js";
import { runProcess } from "./process.js";
import { KitError } from "./errors.js";
import { createRenderBudget } from "./render-budget.js";

export type RenderProgress = { stage: string; progress: number; frame?: number; totalFrames?: number };
export type RenderOptions = { format?: "mp4" | "webm"; normalizeAudio?: boolean; overwrite?: boolean; signal?: AbortSignal; timeoutMs?: number; onProgress?: (progress: RenderProgress) => void; snapshot?: RenderSnapshot };
function encoder(output: string, width: number, height: number, fps: number, format: "mp4" | "webm", signal: AbortSignal) {
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "image2pipe", "-vcodec", "png", "-framerate", String(fps), "-i", "pipe:0", "-an", "-map_metadata", "-1", "-threads", "2", ...(format === "mp4" ? ["-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] : ["-c:v", "libvpx-vp9", "-crf", "25", "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p"]), "-vf", `scale=${width}:${height},setsar=1`, output];
  const child = spawn(ffmpegPath(), args, { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
  let stderr = "", failure: Error | undefined;
  child.stderr.on("data", data => { stderr = (stderr + data).slice(-4000); });
  const abort = () => { failure = new KitError("CANCELLED", "Render cancelled.", 499); child.kill("SIGKILL"); };
  signal.addEventListener("abort", abort, { once: true });
  child.stdin.on("error", error => { failure ||= error; });
  const done = new Promise<void>((resolve, reject) => {
    child.on("error", error => { failure ||= new KitError("UNSUPPORTED_CAPABILITY", `Cannot start FFmpeg: ${error.message}`, 503); reject(failure); });
    child.on("close", code => { signal.removeEventListener("abort", abort); if (failure) reject(failure); else if (code !== 0) reject(new KitError("RENDER_FAILED", `FFmpeg exited ${code}: ${stderr}`, 503)); else resolve(); });
  });
  // An early encoder failure must not become an unhandled rejection while Chromium renders.
  void done.catch(error => { failure ||= error; });
  return {
    async write(frame: Buffer) { if (failure) throw failure; if (signal.aborted) throw new KitError("CANCELLED", "Render cancelled.", 499); await new Promise<void>((resolve, reject) => child.stdin.write(frame, error => error ? reject(error) : resolve())); },
    async finish() { child.stdin.end(); await done; },
    async cancel() { child.kill("SIGKILL"); await done.catch(() => undefined); },
  };
}
async function prepareOutput(output: string, overwrite: boolean) {
  const absolute = path.resolve(output); await mkdir(path.dirname(absolute), { recursive: true });
  if (!overwrite) { try { await stat(absolute); throw new KitError("CONFLICT", "Output exists. Choose another path or pass overwrite.", 409); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; } }
  return absolute;
}
/** Encode an absolute frame range without rebasing motion, transitions or media time. */
export async function renderSnapshotVideoRange(store: ProjectStore, snapshot: RenderSnapshot, output: string, startFrame: number, endFrame: number, options: Pick<RenderOptions, "signal" | "onProgress" | "timeoutMs"> = {}) {
  renderSnapshotSchema.parse(snapshot);
  const total = Math.ceil(timelineDuration(snapshot.timeline) * snapshot.timeline.fps);
  if (!Number.isInteger(startFrame) || !Number.isInteger(endFrame) || startFrame < 0 || endFrame > total || endFrame <= startFrame) throw new KitError("INVALID_INPUT", "Choose a nonempty frame range inside the saved timeline.");
  const budget = createRenderBudget(endFrame - startFrame, options.timeoutMs, options.signal), signal = budget.signal;
  let session: Awaited<ReturnType<typeof openFrameSession>> | undefined, encoding: ReturnType<typeof encoder> | undefined;
  try {
    signal.throwIfAborted(); budget.progress();
    session = await openFrameSession(store, snapshot, signal);
    encoding = encoder(output, snapshot.timeline.width, snapshot.timeline.height, snapshot.timeline.fps, "mp4", signal);
    for await (const { frame, bytes } of renderFrames(session, startFrame, endFrame, snapshot.timeline.fps, snapshot.timeline.width, snapshot.timeline.height, signal)) {
      await encoding.write(bytes); budget.progress();
      if ((frame - startFrame) % Math.max(1, Math.floor(snapshot.timeline.fps / 2)) === 0 || frame === endFrame - 1) options.onProgress?.({ stage: "rendering", progress: (frame - startFrame + 1) / (endFrame - startFrame), frame: frame - startFrame + 1, totalFrames: endFrame - startFrame });
    }
    await encoding.finish(); encoding = undefined;
    return { startFrame, endFrame, frames: endFrame - startFrame, browserVersion: session.browserVersion, composition: session.metrics() };
  } catch (error) { if (signal.aborted) throw budget.error(); throw error; }
  finally { budget.dispose(); await encoding?.cancel(); await session?.close(); }
}
export async function renderProject(store: ProjectStore, id: string, revision: number, destination: string, options: RenderOptions = {}) {
  const startedAt = Date.now(), output = await prepareOutput(destination, Boolean(options.overwrite));
  const format = options.format || (path.extname(output).toLowerCase() === ".webm" ? "webm" : "mp4");
  const snapshot = renderSnapshotSchema.parse(options.snapshot || await store.snapshot(id, revision));
  if (snapshot.projectId !== id || snapshot.revision !== revision) throw new KitError("INVALID_INPUT", "Render snapshot does not match the requested project revision.");
  const timeline = snapshot.timeline, duration = timelineDuration(timeline), totalFrames = Math.ceil(duration * timeline.fps);
  const budget = createRenderBudget(totalFrames, options.timeoutMs, options.signal), signal = budget.signal;
  let temporary: string | undefined;
  let session: Awaited<ReturnType<typeof openFrameSession>> | undefined, encoding: ReturnType<typeof encoder> | undefined;
  try {
    signal.throwIfAborted();
    temporary = await mkdtemp(path.join(path.dirname(output), ".v4v-render-"));
    options.onProgress?.({ stage: "preparing", progress: 0 });
    const sources = new Map<string, AudioSource>();
    for (const clip of audibleClips(timeline)) {
      const assetId = (clip.assetId || clip.shot?.resultAssetId)!;
      if (!sources.has(assetId)) { const file = await store.assetPath(snapshot, assetId, true), probe = await probeMedia(file); sources.set(assetId, { path: file, hasAudio: probe.hasAudio, duration: probe.duration }); }
    }
    const audio = await mixAudio(timeline, sources, temporary, { normalize: options.normalizeAudio, signal, onProgress: (stage, progress) => options.onProgress?.({ stage, progress }) });
    budget.progress();
    session = await openFrameSession(store, snapshot, signal);
    const video = path.join(temporary, `video.${format}`);
    encoding = encoder(video, timeline.width, timeline.height, timeline.fps, format, signal);
    for await (const { frame, bytes } of renderFrames(session, 0, totalFrames, timeline.fps, timeline.width, timeline.height, signal)) {
      await encoding.write(bytes); budget.progress();
      if (frame % Math.max(1, Math.floor(timeline.fps / 2)) === 0 || frame === totalFrames - 1) options.onProgress?.({ stage: "rendering", progress: (frame + 1) / totalFrames, frame: frame + 1, totalFrames });
    }
    await encoding.finish(); encoding = undefined; budget.pause();
    const browserVersion = session.browserVersion, composition = session.metrics(); await session.close(); session = undefined;
    const final = path.join(temporary, `result.${format}`);
    if (audio) {
      options.onProgress?.({ stage: "muxing", progress: 0 });
      await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-map_metadata", "-1", "-c:v", "copy", "-c:a", format === "mp4" ? "aac" : "libopus", "-b:a", "192k", "-ar", "48000", "-af", "apad", "-t", String(totalFrames / timeline.fps), ...(format === "mp4" ? ["-movflags", "+faststart"] : []), final], { signal, timeout: 600000 });
    } else await copyFile(video, final);
    const probe = await probeMedia(final), loudness = audio ? await measureLoudness(final, signal) : undefined;
    if (Math.abs(probe.duration - totalFrames / timeline.fps) > 1 / timeline.fps + 0.02) throw new KitError("RENDER_FAILED", "Encoded duration differs by more than one frame.");
    const loudnessPass = !loudness || loudness.silent || loudness.integratedLufs !== null && Math.abs(loudness.integratedLufs + 14) <= 1 && loudness.truePeakDbtp !== null && loudness.truePeakDbtp <= -1.5;
    if (options.normalizeAudio !== false && !loudnessPass) throw new KitError("RENDER_FAILED", "Encoded audio did not meet the -14 LUFS ±1 / ≤-1.5 dBTP profile.", 422, loudness);
    const version = await runProcess(ffmpegPath(), ["-version"], { timeout: 10000 });
    const report = { projectId: id, revision, snapshotId: snapshot.id, timelineHash: snapshot.timelineHash, engineVersion: snapshot.engineVersion, rendererSha256: hashBytes(await readFile(path.join(packageRoot, "dist/browser/renderer.js"))), browserVersion, composition, ffmpegVersion: version.stdout.split("\n")[0], output, format, width: probe.width, height: probe.height, fps: timeline.fps, frames: totalFrames, duration: probe.duration, hasAudio: probe.hasAudio, loudness, audioProfile: options.normalizeAudio === false ? "source-levels" : "social--14LUFS", checks: checkTimeline(timeline, snapshot.assets.map(a => a.id)), elapsedMs: Date.now() - startedAt, bytes: (await stat(final)).size, sha256: await hashFile(final), timeoutMs: budget.timeoutMs };
    signal.throwIfAborted();
    await copyFile(final, output, options.overwrite ? 0 : constants.COPYFILE_EXCL);
    await atomicWrite(`${output}.snapshot.json`, jsonBytes(snapshot)); await atomicWrite(`${output}.report.json`, jsonBytes(report));
    options.onProgress?.({ stage: "completed", progress: 1 }); return report;
  } catch (error) {
    if (signal.aborted) throw budget.error();
    throw error;
  } finally { budget.dispose(); await encoding?.cancel(); await session?.close(); if (temporary) await rm(temporary, { recursive: true, force: true }); }
}
export async function snapshotProject(store: ProjectStore, id: string, revision: number, directory: string, options: { times?: number[]; limit?: number; signal?: AbortSignal } = {}) {
  const snapshot = await store.snapshot(id, revision), duration = timelineDuration(snapshot.timeline);
  const times = options.times || snapshotTimes(snapshot.timeline, options.limit || 12);
  if (!times.length || times.length > 100 || times.some(t => !Number.isFinite(t) || t < 0 || t >= duration)) throw new KitError("INVALID_INPUT", "Choose 1–100 snapshot times inside the timeline.");
  await mkdir(path.dirname(directory), { recursive: true }); await mkdir(directory, { recursive: false });
  const session = await openFrameSession(store, snapshot, options.signal), frames: Array<{ time: number; path: string; sha256: string }> = [];
  try {
    for (const [index, time] of times.entries()) {
      const bytes = await session.frame(time), file = path.join(directory, `frame-${String(index).padStart(3, "0")}.png`);
      await atomicWrite(file, bytes); frames.push({ time, path: path.resolve(file), sha256: hashBytes(bytes) });
    }
    const columns = Math.min(4, frames.length), rows = Math.ceil(frames.length / columns), sheet = path.join(directory, "contact-sheet.png");
    await runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-framerate", "1", "-i", path.join(directory, "frame-%03d.png"), "-vf", `scale=320:-1,tile=${columns}x${rows}:nb_frames=${frames.length}:padding=12:margin=12:color=0x15171b`, "-frames:v", "1", "-threads", "1", sheet], { signal: options.signal });
    const report = { projectId: id, revision, snapshotId: snapshot.id, timelineHash: snapshot.timelineHash, browserVersion: session.browserVersion, frames, contactSheet: path.resolve(sheet), checks: checkTimeline(snapshot.timeline, snapshot.assets.map(a => a.id)) };
    await atomicWrite(path.join(directory, "review.json"), jsonBytes(report)); await atomicWrite(path.join(directory, "snapshot.json"), jsonBytes(snapshot)); return report;
  } finally { await session.close(); }
}
