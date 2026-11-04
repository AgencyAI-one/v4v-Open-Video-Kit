// Explicit native-model acceptance probe; not part of the lightweight fixture suite.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, copyFile, writeFile } from "node:fs/promises";
import { SpeechService } from "../dist/speech/index.js";
import { ProjectStore } from "../dist/local/project-store.js";
import { emptyTimeline, clipSchema } from "../dist/core/schema.js";
import { renderProject } from "../dist/local/render.js";
import { runProcess } from "../dist/local/process.js";
import { exportProjectArchive } from "../dist/local/bundle.js";

const root = path.resolve(process.env.V4V_SPEECH_TEST_ROOT || ".cache/speech-native"), evidence = path.join(root, "evidence");
await mkdir(evidence, { recursive: true });
const speech = new SpeechService(root), store = new ProjectStore(root), capabilities = await speech.status();
assert(capabilities.voice && capabilities.transcription, "Explicitly install the speech runtime and both pinned models before running this probe.");
const script = "Вітаю! Це українська майстерня відео. Спочатку оберіть матеріали, потім додайте титри й перевірте звук. Готовий проєкт можна редагувати разом з агентом.";
const prefix = `native-${Date.now()}`;
async function completed(job) {
  const deadline = Date.now() + 360000;
  while (["queued", "running"].includes(job.status) && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 5000)); job = await speech.get(job.id); }
  assert.equal(job.status, "completed", JSON.stringify(job.error || job)); return job;
}
const voice = await completed(await speech.voice({ operation_id: `${prefix}-voice`, text: script, language: "uk" }));
assert(voice.result.duration > 3 && voice.result.duration < 30);
let project = await store.create({ ...emptyTimeline(), version: 2, title: "Українська озвучка — native probe", width: 540, height: 960 }, `${prefix}-film`);
const added = await speech.attach(store, voice.id, project.id, project.revision); project = await store.get(project.id);
project.timeline.clips.push(
  clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: added.assetId, start: 0, duration: voice.result.duration }),
  clipSchema.parse({ id: "title", kind: "text", trackId: "titles", text: "Майстерня відео", start: 0, duration: voice.result.duration, x: .08, y: .14, width: .84, height: .18, fontSize: 52, fontFamily: "inter" }),
);
project = await store.update(project.id, project.revision, project.timeline);
const transcript = await completed(await speech.transcribe({ operation_id: `${prefix}-transcript`, language: "uk", reference_text: script }, { asset: project.assets[0], file: await store.assetPath(project, added.assetId, true) }));
assert(transcript.result.transcript.words.length >= 3, "Actual synthesized speech must produce measured word intervals.");
await speech.captions(store, transcript.id, project.id, project.revision, "voice"); project = await store.get(project.id);
const video = await renderProject(store, project.id, project.revision, path.join(evidence, "speech.mp4"), { overwrite: true });
assert(video.hasAudio && !video.loudness.silent); assert(Math.abs(video.loudness.integratedLufs + 14) <= 1); assert(video.loudness.truePeakDbtp <= -1);
const silent = path.join(root, "silence.wav");
await runProcess(process.env.V4V_FFMPEG || "ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "2", "-y", silent]);
const silenceProject = await store.create(emptyTimeline(), `${prefix}-silence-source`);
const silenceAsset = await store.addAsset(silenceProject.id, silenceProject.revision, silent);
const silence = await completed(await speech.transcribe({ operation_id: `${prefix}-silence`, language: "uk" }, { asset: silenceAsset.asset, file: await store.assetPath(silenceAsset.project, silenceAsset.asset.id, true) }));
assert.equal(silence.result.transcript.words.length, 0, "Digital silence must not invent spoken words.");
await copyFile((await speech.audio(voice.id)).file, path.join(evidence, "voice.wav"));
await writeFile(path.join(evidence, "project.v4v.zip"), await exportProjectArchive(store, project.id, project.revision));
const report = { measuredAt: new Date().toISOString(), platform: process.platform, arch: process.arch, node: process.version, commit: process.env.GITHUB_SHA, script, capabilities, voice, transcript, silence, video: { ...video, output: "speech.mp4" }, quality: { nativeModelsExecuted: true, humanListening: false, pronunciationAccepted: false, audioVideoOffsetMeasured: false, lexicalDifferencesRequireReview: transcript.result.comparison?.errors > 0 } };
await writeFile(path.join(evidence, "report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ evidence, words: transcript.result.transcript.words.length, comparison: transcript.result.comparison, loudness: video.loudness, humanListening: false }));
