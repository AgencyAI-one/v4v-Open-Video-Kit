// Actual Chromium → FFmpeg matrix. Owned, synthetic A/V source; no model calls.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { ProjectStore } from "../dist/local/project-store.js";
import { emptyTimeline, clipSchema, splitClip } from "../dist/core/schema.js";
import { renderProject } from "../dist/local/render.js";
import { openFrameSession } from "../dist/local/render-host.js";
import { runProcess } from "../dist/local/process.js";
import { hashBytes } from "../dist/local/files.js";

const root = path.resolve(process.env.V4V_AV_TEST_ROOT || ".cache/av-matrix"), evidence = path.join(root, "evidence");
await mkdir(evidence, { recursive: true });
const ffmpeg = process.env.V4V_FFMPEG || "ffmpeg", ffprobe = process.env.V4V_FFPROBE || "ffprobe";
const ffmpegVersion = (await runProcess(ffmpeg, ["-version"])).stdout.split("\n")[0];
const passFrames = /ffmpeg version [0-4]\./.test(ffmpegVersion) ? ["-vsync", "0"] : ["-fps_mode", "passthrough"];
const store = new ProjectStore(root), prefix = `av-${Date.now()}`, source = path.join(root, "source.mp4");
const sourcePulses = [.75, 1.75, 2.75], expected = sourcePulses.map(t => .2 + (t - .25) / 1.25);
const gate = sourcePulses.map(t => `between(t,${t},${t + .12})`).join("+");
await runProcess(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x27465b:s=320x180:r=120:d=3.9", "-f", "lavfi", "-i", `aevalsrc=0.035*sin(2*PI*227*t)+0.4*sin(2*PI*997*t)*(${gate.replaceAll(",", "\\,")}):s=48000:d=3.9`, "-vf", `drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='${gate}'`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-threads", "2", "-c:a", "aac", "-b:a", "192k", source]);

async function measure(file, fps, targetTimes = expected) {
  const audio = `${file}.f32`, pixels = `${file}.gray`;
  await runProcess(ffmpeg, ["-v", "error", "-y", "-i", file, "-map", "0:a:0", "-af", "aresample=48000:first_pts=0", "-ac", "1", "-f", "f32le", audio]);
  await runProcess(ffmpeg, ["-v", "error", "-y", "-i", file, "-map", "0:v:0", "-vf", "crop=16:16:(iw-16)/2:(ih-16)/2,scale=1:1", "-pix_fmt", "gray", ...passFrames, "-f", "rawvideo", pixels]);
  const info = JSON.parse((await runProcess(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_frames", "-show_entries", "frame=best_effort_timestamp_time", "-of", "json", file])).stdout);
  const pcm = await readFile(audio), gray = await readFile(pixels), times = info.frames.map(f => Number(f.best_effort_timestamp_time));
  assert.equal(gray.length, times.length, "Each decoded frame must have a measured presentation time.");
  const hop = 240, levels = [];
  for (let start = 0; start + hop <= pcm.length / 4; start += hop) {
    let energy = 0; for (let n = 0; n < hop; n++) energy += pcm.readFloatLE((start + n) * 4) ** 2;
    levels.push({ time: (start + hop / 2) / 48000, rms: Math.sqrt(energy / hop) });
  }
  const pulses = targetTimes.map(expectedTime => {
    const window = levels.filter(l => Math.abs(l.time - expectedTime) < .2), peak = Math.max(...window.map(l => l.rms));
    const onset = window.find(l => l.rms > peak * .5);
    assert(onset && peak > .01, "No actual audio pulse.");
    const index = times.findIndex((t, i) => Math.abs(t - expectedTime) < .2 && gray[i] > 200);
    assert(index >= 0, "No actual visual flash.");
    return { expectedTime, audioTime: onset.time, videoTime: times[index], offsetMs: (times[index] - onset.time) * 1000, frameFraction: Math.abs(times[index] - onset.time) * fps };
  });
  const blackFramesAtProbe = [...gray].filter(value => value < 8).length;
  const flashGroups = times.filter((_, i) => gray[i] > 200 && (i === 0 || gray[i - 1] <= 200)).length;
  return { decodedFrames: gray.length, pulses, maximumFrameFraction: Math.max(...pulses.map(p => p.frameFraction)), sampleWindowMs: hop / 48, blackFramesAtProbe, flashGroups };
}
const cases = [], aspects = [["9:16", 270, 480], ["16:9", 480, 270], ["1:1", 320, 320], ["4:5", 320, 400]];
const reportFile = path.join(evidence, "report.json");
const report = { measuredAt: new Date().toISOString(), commit: process.env.GITHUB_SHA, platform: process.platform, arch: process.arch, node: process.version, ffmpegVersion, fixture: { sourceSha256: hashBytes(await readFile(source)), sourcePulses, sourceFps: 120, sourceDuration: 3.9, trimStart: .25, speed: 1.25, start: .2, duration: 2.8, splitAt: 1.2, expectedPulses: expected, synthetic: true }, criteria: { maximumOffsetFrames: 1, measurementUncertaintyMs: 3, normalizedLufs: [-15, -13], maximumTruePeakDbtp: -1 }, cases, quality: { actualEncodedFiles: true, humanListening: false, speechAlignmentMeasured: false, fullResolutionMatrix: false } };
try {
  for (const [aspect, width, height] of aspects) for (const fps of [24, 25, 30, 60]) {
    const id = `${prefix}-${width}-${height}-${fps}`;
    let project = await store.create({ ...emptyTimeline(), version: 2, title: `A/V ${aspect} ${fps}`, width, height, fps, background: "#243544" }, id);
    project = (await store.addAsset(id, project.revision, source, { id: "source" })).project;
    let timeline = { ...project.timeline, clips: [
      clipSchema.parse({ id: "media", trackId: "visual", kind: "video", assetId: "source", start: .2, duration: 2.8, trimStart: .25, speed: 1.25, sourceDuration: 3.9 }),
      clipSchema.parse({ id: "text", trackId: "titles", kind: "text", text: `Синхрон · ${fps}`, fontFamily: "inter", fontSize: 18, x: .05, y: .1, width: .9, height: .14, start: 0, duration: 3 }),
    ] };
    // Exact seek and split comparison on the same browser before encoding.
    project = await store.update(id, project.revision, timeline);
    const snapshot = await store.snapshot(id, project.revision), session = await openFrameSession(store, { ...snapshot, timeline });
    try {
      const before = await session.frame(1.42); await session.frame(.4); assert.equal(hashBytes(await session.frame(1.42)), hashBytes(before));
      timeline = splitClip(timeline, "media", 1.2, "media-right");
      // A second session keeps asset URLs and the split snapshot independent.
      const splitSession = await openFrameSession(store, { ...snapshot, timeline });
      try { assert.equal(hashBytes(await splitSession.frame(1.42)), hashBytes(before), "Split must preserve the decoded frame."); } finally { await splitSession.close(); }
    } finally { await session.close(); }
    project = await store.update(id, project.revision, timeline);
    for (const format of ["mp4", "webm"]) {
      const name = `${width}x${height}-${fps}.${format}`, file = path.join(evidence, name);
      const render = await renderProject(store, id, project.revision, file, { overwrite: true });
      const sync = await measure(file, fps);
      const entry = { aspect, fps, format, render: { ...render, output: name }, sync }; cases.push(entry);
      assert.equal(sync.decodedFrames, fps * 3); assert.equal(render.width, width); assert.equal(render.height, height);
      assert.equal(sync.blackFramesAtProbe, 0); assert.equal(sync.flashGroups, 3);
      assert(render.hasAudio && !render.loudness.silent);
      assert(Math.abs(render.loudness.integratedLufs + 14) <= 1 && render.loudness.truePeakDbtp <= -1);
      assert(sync.maximumFrameFraction + .003 * fps <= 1, `${name}: ${JSON.stringify(sync)}`);
      console.log(`${name}: ${sync.maximumFrameFraction.toFixed(3)} frames maximum A/V difference`);
      await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
    }
  }
  // Prove the detector rejects a deliberately delayed track at 60 fps.
  const original = path.join(evidence, "320x400-60.mp4"), delayed = path.join(evidence, "delayed-control.mp4");
  await runProcess(ffmpeg, ["-v", "error", "-y", "-i", original, "-i", original, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", "adelay=80:all=1", "-c:a", "aac", "-t", "3", delayed]);
  report.negativeControl = await measure(delayed, 60);
  assert(report.negativeControl.maximumFrameFraction > 3, "A known 80 ms delay must fail the one-frame gate.");
  report.passed = true;
} catch (error) { report.passed = false; report.error = String(error); throw error; }
finally { await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n"); }
