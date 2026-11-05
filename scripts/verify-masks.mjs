/** Decode real movies, compare portable timelines, and measure actual two-layer motion. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { emptyTimeline, clipSchema, applyEditorOperations, getMotionGuide, ENGINE_VERSION } from "../dist/core/index.js";
import { ProjectStore, renderProject, exportProjectArchive, importProjectArchive, hashBytes } from "../dist/local/index.js";
import { runProcess } from "../dist/local/process.js";
const directory = path.resolve(process.argv[2] || `.cache/masks-${Date.now()}`); await mkdir(directory, { recursive: true });
const store = new ProjectStore(path.join(directory, "workspace")), results = [];
const masks = { ...emptyTimeline(), version: 2, title: "Редаговані маски", width: 500, height: 320, clips: [
  clipSchema.parse({ id: "circle", kind: "motion", trackId: "visual", start: 0, duration: 2, x: .1, y: .1, width: .8, height: .8, mask: { shape: "circle" }, effects: [{ id: "blur", amount: 1 }], motion: { blockId: "background", styleId: "soft-spectrum", props: {} } }),
  clipSchema.parse({ id: "ellipse", kind: "motion", trackId: "visual", start: 2, duration: 2, x: .1, y: .1, width: .8, height: .8, mask: { shape: "ellipse" }, motion: { blockId: "title", htmlPackageId: "type-poster", styleId: "paper-notes", layout: { version: 1, insets: { left: .18, right: .18, top: .22, bottom: .18 }, minFontSize: 28 }, props: { title: "Еліпс", subtitle: "", label: "" } } }),
  clipSchema.parse({ id: "rounded", kind: "motion", trackId: "visual", start: 4, duration: 2, x: .1, y: .1, width: .8, height: .8, mask: { shape: "rounded-rect", radius: .25 }, effects: [{ id: "pixelate", amount: 3 }], motion: { blockId: "title", htmlPackageId: "type-poster", styleId: "paper-notes", layout: { version: 1, insets: { left: .18, right: .18, top: .22, bottom: .18 }, minFontSize: 28 }, props: { title: "Форма", subtitle: "", label: "" } } }),
], transitions: [{ id: "wipe", kind: "wipe-right", fromClipId: "circle", toClipId: "ellipse", duration: .5 }, { id: "iris", kind: "iris-open", fromClipId: "ellipse", toClipId: "rounded", duration: .5 }] };
const parallax = applyEditorOperations({ ...emptyTimeline(), title: "Два плани", width: 500, height: 320 }, getMotionGuide().recipes.parallax.operations);
for (const [name, timeline] of [["masks", masks], ["parallax", parallax]]) {
  const project = await store.create(timeline), archive = await exportProjectArchive(store, project.id, project.revision);
  const restored = await importProjectArchive(store, archive); assert.deepEqual(restored.timeline, project.timeline);
  await writeFile(path.join(directory, `${name}.v4v.zip`), archive);
  const output = path.join(directory, `${name}.mp4`), render = await renderProject(store, project.id, project.revision, output);
  await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-f", "null", "-"]);
  const probe = JSON.parse((await runProcess("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames,width,height", "-of", "json", output])).stdout);
  const expected = name === "masks" ? 180 : 120; assert.equal(Number(probe.streams[0].nb_read_frames), expected); assert.equal(render.frames, expected);
  const times = name === "masks" ? [1, 2, 3, 4, 5] : [1, 3];
  for (const time of times) await runProcess("ffmpeg", ["-v", "error", "-i", output, "-ss", String(time), "-frames:v", "1", path.join(directory, `${name}-${time}s.png`)]);
  const raw = path.join(directory, `${name}.rgb`);
  await runProcess("ffmpeg", ["-v", "error", "-i", output, "-pix_fmt", "rgb24", "-f", "rawvideo", raw]);
  const pixels = await readFile(raw), frameBytes = 500 * 320 * 3; assert.equal(pixels.length / frameBytes, expected);
  let measurement;
  if (name === "parallax") {
    const frames = [pixels.subarray(30 * frameBytes, 31 * frameBytes), pixels.subarray(90 * frameBytes, 91 * frameBytes)];
    const fronts = frames.map(p => { for (let x = 0; x < 500; x++) if (p[(160 * 500 + x) * 3] > 150) return x; return -1; });
    const errors = Array.from({ length: 21 }, (_, shift) => { let sum = 0; for (let x = 50; x < 450; x++) for (let c = 0; c < 3; c++) sum += Math.abs(frames[0][(30 * 500 + x) * 3 + c] - frames[1][(30 * 500 + x + shift) * 3 + c]); return sum; });
    measurement = { foregroundPixels: fronts[1] - fronts[0], backgroundPixels: errors.indexOf(Math.min(...errors)), expectedForeground: 40, expectedBackground: 10, measuredTimes: [1, 3], method: "decoded RGB foreground boundary and background scanline shift; H.264 tolerance 1 px" };
    assert(Math.abs(measurement.foregroundPixels - 40) <= 1); assert(Math.abs(measurement.backgroundPixels - 10) <= 1);
  } else {
    // Outside all three masks, including their transition windows, must remain the project background.
    let maxCornerError = 0;
    for (let frame = 0; frame < expected; frame++) for (const [x, y] of [[4, 4], [495, 315]]) for (let c = 0; c < 3; c++) maxCornerError = Math.max(maxCornerError, Math.abs(pixels[frame * frameBytes + (y * 500 + x) * 3 + c] - [16, 16, 20][c]));
    assert(maxCornerError <= 8, `Mask leaked at canvas corner: ${maxCornerError}`); measurement = { maxCornerError, inspectedFrames: expected, transitionWindowsIncluded: true };
  }
  results.push({ name, render, decodedFrames: expected, fullDecode: true, zipTimelineEqual: true, measurement, mp4Sha256: hashBytes(await readFile(output)), zipSha256: hashBytes(archive) });
}
const report = { engineVersion: ENGINE_VERSION, createdAt: new Date().toISOString(), results, humanAcceptance: false, paidCalls: 0 };
await writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n"); console.log(JSON.stringify(report, null, 2));
