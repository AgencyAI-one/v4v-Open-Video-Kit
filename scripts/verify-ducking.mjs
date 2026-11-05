/** Actual encoded-audio acceptance: original separated tones, measured music automation, full MP4 decode. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { ProjectStore, inspectProjectDucking, renderProject, exportProjectArchive, importProjectArchive, hashBytes } from "../dist/local/index.js";
import { emptyTimeline, clipSchema } from "../dist/core/index.js";
import { runProcess } from "../dist/local/process.js";

const directory = path.resolve(process.argv[2] || `.cache/ducking-${Date.now()}`); await mkdir(directory, { recursive: true });
const rate = 48000;
function tone(kind) {
  const frames = rate * (kind === "voice" ? 3 : 4), wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(kind === "voice" && i >= rate && i < rate * 2 ? 0 : Math.round((kind === "voice" ? 6500 : 4095) * Math.sin(i / rate * Math.PI * (kind === "voice" ? 880 : 1994))), 44 + i * 2);
  return wav;
}
const store = new ProjectStore(path.join(directory, "workspace"));
let project = await store.create({ ...emptyTimeline(), width: 320, height: 180, fps: 30, title: "Measured music automation" });
for (const id of ["voice", "music"]) {
  const file = path.join(directory, `${id}.wav`); await writeFile(file, tone(id));
  project = (await store.addAsset(project.id, project.revision, file, { id, provenance: { source: "Original synthetic tone fixture", license: "CC0-1.0" } })).project;
}
project = await store.update(project.id, project.revision, { ...project.timeline, clips: [
  clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", start: .5, duration: 3, volume: .25 }),
  clipSchema.parse({ id: "music", trackId: "music", kind: "audio", assetId: "music", start: 0, duration: 4 }),
  clipSchema.parse({ id: "caption", trackId: "titles", kind: "text", start: 0, duration: 4, text: "Голос + музика", fontSize: 28, x: .1, y: .3, width: .8, height: .4 }),
] });
const before = project, selection = { voiceClipIds: ["voice"], musicClipIds: ["music"] };
const proposal = await inspectProjectDucking(store, project.id, project.revision, selection);
assert.equal(proposal.applicable, true); assert.equal(proposal.targetMet, true); assert.deepEqual((await store.get(project.id)).timeline, before.timeline);
project = await store.edit(project.id, project.revision, proposal.operations);
const repeated = await inspectProjectDucking(store, project.id, project.revision, selection); assert.deepEqual(repeated.operations, []);
const bundle = await exportProjectArchive(store, project.id, project.revision); await writeFile(path.join(directory, "project.v4v.zip"), bundle);
const restored = await importProjectArchive(store, bundle); assert.deepEqual(restored.timeline, project.timeline); assert.deepEqual(restored.assets.map(a => a.sha256), project.assets.map(a => a.sha256));
const output = path.join(directory, "ducked.mp4"), rendered = await renderProject(store, project.id, project.revision, output);
await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-f", "null", "-"]);
const pcmFile = path.join(directory, "decoded.f32"), rgbFile = path.join(directory, "frames.rgb");
await runProcess("ffmpeg", ["-v", "error", "-i", output, "-ac", "1", "-ar", String(rate), "-f", "f32le", pcmFile]);
await runProcess("ffmpeg", ["-v", "error", "-i", output, "-vf", "scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", rgbFile]);
const pcm = await readFile(pcmFile), rgb = await readFile(rgbFile);
function amplitude(start, frequency) {
  const first = Math.round(start * rate), frames = Math.round(.2 * rate); let real = 0, imaginary = 0;
  for (let i = first; i < first + frames; i++) { const sample = pcm.readFloatLE(i * 4), phase = 2 * Math.PI * frequency * i / rate; real += sample * Math.cos(phase); imaginary += sample * Math.sin(phase); }
  return 2 * Math.hypot(real, imaginary) / frames;
}
const measured = [.8, 2.1, 2.8].map(start => ({ start, voice: amplitude(start, 440), music: amplitude(start, 997) }));
const voiceMarginsDb = [measured[0], measured[2]].map(w => 20 * Math.log10(w.voice / w.music));
const recoveryDb = [measured[0], measured[2]].map(w => 20 * Math.log10(measured[1].music / w.music));
assert(voiceMarginsDb.every(m => m > 10.5 && m < 13.5), JSON.stringify({ voiceMarginsDb }));
assert(recoveryDb.every(m => m > 17), JSON.stringify({ recoveryDb }));
assert(measured[1].voice < measured[0].voice * .02); assert.equal(rgb.length / 3, 120); assert.equal(rendered.frames, 120);
const report = { createdAt: new Date().toISOString(), kind: "original-synthetic-two-frequency-fixture", noHumanListeningClaim: true, before: { projectId: before.id, revision: before.revision, timeline: before.timeline }, proposal,
  after: { revision: project.revision, timeline: project.timeline }, render: rendered, verification: { fullDecode: true, decodedFrames: rgb.length / 3, voiceMarginsDb, recoveryDb, measured, repeatedProposalUnchanged: true, zipTimelineEqual: true, zipSourceHashEqual: true },
  files: { voiceSha256: hashBytes(tone("voice")), musicSha256: hashBytes(tone("music")), outputSha256: hashBytes(await readFile(output)), bundleSha256: hashBytes(bundle) } };
await writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ directory, ...report.verification, renderMs: rendered.elapsedMs, outputSha256: report.files.outputSha256 }, null, 2));
