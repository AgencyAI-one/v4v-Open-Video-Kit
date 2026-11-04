/** Actual A/V acceptance for frame-aligned ripple cuts with non-unit source speed. No provider calls. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { ProjectStore, inspectProjectSilence, renderProject, exportProjectArchive, importProjectArchive, hashBytes } from "../dist/local/index.js";
import { emptyTimeline, clipSchema, timelineDuration } from "../dist/core/index.js";
import { runProcess } from "../dist/local/process.js";

const directory = path.resolve(process.argv[2] || `.cache/silence-${Date.now()}`);
await mkdir(directory); // Never replace earlier evidence.
const rate = 48000, frames = rate * 6, wav = Buffer.alloc(44 + frames * 2);
wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(frames * 2, 40);
for (let i = 0; i < frames; i++) wav.writeInt16LE(i >= rate * 2 && i < rate * 4 ? 0 : Math.round(6500 * Math.sin(i / rate * Math.PI * 880)), 44 + i * 2);
const audio = path.join(directory, "original.wav"), source = path.join(directory, "original.mp4"); await writeFile(audio, wav);
await runProcess("ffmpeg", ["-v", "error", "-nostdin", ...["red", "blue", "lime"].flatMap(color => ["-f", "lavfi", "-i", `color=c=${color}:s=320x180:r=30:d=2`]), "-i", audio,
  "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", source]);
const store = new ProjectStore(path.join(directory, "workspace"));
let project = await store.create({ ...emptyTimeline(), width: 320, height: 180, fps: 30, title: "Synthetic A/V pause acceptance" });
project = (await store.addAsset(project.id, project.revision, source, { id: "source", provenance: { source: "Original synthetic colors and tone", license: "CC0-1.0" } })).project;
project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "picture", trackId: "visual", kind: "video", assetId: "source", start: 0, duration: 4, trimStart: 1, speed: 1.25, sourceDuration: 6 })] });
const before = project, proposal = await inspectProjectSilence(store, project.id, project.revision, "picture");
assert.equal(proposal.applicable, true); assert.equal(proposal.ranges.length, 1); assert.deepEqual((await store.get(project.id)).timeline, before.timeline);
project = await store.edit(project.id, project.revision, proposal.operations);
const bundle = await exportProjectArchive(store, project.id, project.revision); await writeFile(path.join(directory, "project.v4v.zip"), bundle);
const restored = await importProjectArchive(store, bundle); assert.deepEqual(restored.timeline, project.timeline); assert.equal(restored.assets[0].sha256, project.assets[0].sha256);
const output = path.join(directory, "edited.mp4"), rendered = await renderProject(store, project.id, project.revision, output, { normalizeAudio: false });
await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-f", "null", "-"]);
const rgb = path.join(directory, "frames.rgb"), pcm = path.join(directory, "audio.f32");
await runProcess("ffmpeg", ["-v", "error", "-i", output, "-vf", "scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", rgb]);
await runProcess("ffmpeg", ["-v", "error", "-i", output, "-ac", "1", "-ar", String(rate), "-f", "f32le", pcm]);
const colors = await readFile(rgb), samples = await readFile(pcm), expected = (4 - 1) / 1.25 - proposal.removedSeconds;
let green = -1;
for (let frame = 0; frame < colors.length / 3; frame++) if (colors[frame * 3 + 1] > 160 && colors[frame * 3] < 60 && colors[frame * 3 + 2] < 60) { green = frame / 30; break; }
assert(green >= 0);
let voice = -1;
for (let f = Math.round((expected - .15) * rate); f < Math.min(samples.length / 4 - 480, Math.round((expected + .15) * rate)); f += 480) {
  let energy = 0; for (let n = 0; n < 480; n++) energy += samples.readFloatLE((f + n) * 4) ** 2;
  if (Math.sqrt(energy / 480) > .04) { voice = f / rate; break; }
}
assert(voice >= 0); assert(Math.abs(green - expected) <= 1 / 30 + .002); assert(Math.abs(voice - expected) <= .025); assert(Math.abs(green - voice) <= 1 / 30 + .01);
assert.equal(rendered.frames, Math.ceil(timelineDuration(project.timeline) * 30));
assert.equal(rendered.frames, 120 - proposal.ranges.reduce((sum, r) => sum + Math.round((r.end - r.start) * 30), 0));
const report = { createdAt: new Date().toISOString(), kind: "original-synthetic-av-fixture", noHumanListeningClaim: true, before: { projectId: before.id, revision: before.revision, timeline: before.timeline }, proposal, after: { revision: project.revision, timeline: project.timeline }, render: rendered,
  verification: { expectedBoundarySeconds: expected, actualGreenBoundarySeconds: green, actualToneBoundarySeconds: voice, differenceSeconds: Math.abs(green - voice), fullDecode: true, decodedFrames: colors.length / 3, zipTimelineEqual: true, zipSourceHashEqual: true }, files: { sourceSha256: hashBytes(await readFile(source)), outputSha256: hashBytes(await readFile(output)), bundleSha256: hashBytes(bundle) } };
await writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n");
await runProcess("ffmpeg", ["-v", "error", "-i", output, "-vf", "fps=5,scale=320:180,tile=4x4", "-frames:v", "1", path.join(directory, "sequence.png")]);
console.log(JSON.stringify({ directory, ...report.verification, renderMs: rendered.elapsedMs, outputSha256: report.files.outputSha256 }, null, 2));
