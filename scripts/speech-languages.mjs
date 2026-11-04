// Explicit real-model acceptance. Lightweight Vitest fixtures cannot replace this.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, copyFile, writeFile, readFile } from "node:fs/promises";
import { SpeechService } from "../dist/speech/index.js";
import { ProjectStore } from "../dist/local/project-store.js";
import { emptyTimeline, clipSchema } from "../dist/core/schema.js";
import { renderProject } from "../dist/local/render.js";
import { runProcess } from "../dist/local/process.js";
import { exportProjectArchive } from "../dist/local/bundle.js";
import { hashBytes } from "../dist/local/files.js";
import { measureSpeechAlignment } from "./speech-alignment.mjs";

const root = path.resolve(process.env.V4V_SPEECH_TEST_ROOT || ".cache/speech-native"), evidence = path.join(root, "evidence");
await mkdir(evidence, { recursive: true });
const speech = new SpeechService(root), store = new ProjectStore(root), capabilities = await speech.status();
const scripts = {
  uk: "Вітаю! Це українська майстерня відео. Спочатку оберіть матеріали, потім додайте титри й перевірте звук. Готовий проєкт можна редагувати разом з агентом.",
  en: "Welcome to the video workshop. First, choose your footage, then add captions and check the sound. You can edit the finished project together with an agent.",
};
const models = [["piper-lada-uk", "uk"], ["piper-tetiana-uk", "uk"], ["piper-ljspeech-en", "en"]];
for (const [model] of models) assert(capabilities.voices.some(v => v.model === model), `Explicitly install ${model} before this probe.`);
assert(capabilities.transcription);
const prefix = `languages-${Date.now()}`, cases = [], ffmpeg = process.env.V4V_FFMPEG || "ffmpeg";
const report = { measuredAt: new Date().toISOString(), platform: process.platform, arch: process.arch, node: process.version, commit: process.env.GITHUB_SHA, capabilities, cases, quality: { nativeModelsExecuted: false, humanListening: false, pronunciationAccepted: false, actualSpeechExportAlignmentMeasured: false, humanWordBoundariesValidated: false } };
async function completed(job) {
  const deadline = Date.now() + 360000;
  while (["queued", "running"].includes(job.status) && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 5000)); job = await speech.get(job.id); }
  assert.equal(job.status, "completed", JSON.stringify(job.error || job)); return job;
}
try {
  for (const [model, language] of models) {
    const script = scripts[language], voice = await completed(await speech.voice({ operation_id: `${prefix}-${model}`, model, language, text: script }));
    assert(voice.result.duration > 3 && voice.result.duration < 30);
    let project = await store.create({ ...emptyTimeline(), version: 2, title: `${language} · native speech`, width: 1080, height: 1920, background: "#172637" }, `${prefix}-${model}-film`);
    const added = await speech.attach(store, voice.id, project.id, project.revision); project = await store.get(project.id);
    const clip = clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: added.assetId, start: .5, trimStart: .15, speed: 1.25, duration: (voice.result.duration - .3) / 1.25 });
    project.timeline.clips.push(clip,
      clipSchema.parse({ id: "title", kind: "text", trackId: "titles", text: language === "uk" ? "Майстерня відео" : "Video workshop", start: 0, duration: clip.start + clip.duration, x: .08, y: .14, width: .84, height: .14, fontSize: 88, fontFamily: "inter" }),
    );
    project = await store.update(project.id, project.revision, project.timeline);
    const source = await speech.audio(voice.id);
    const transcript = await completed(await speech.transcribe({ operation_id: `${prefix}-${model}-stt`, language, reference_text: script }, source));
    assert(transcript.result.transcript.words.length >= 3);
    await speech.captions(store, transcript.id, project.id, project.revision, "voice"); project = await store.get(project.id);
    const actualWords = project.timeline.clips.filter(c => c.kind === "text" && c.wordTimings.length).flatMap(c => c.wordTimings.map(w => ({ text: w.text, start: c.start + w.start, end: c.start + w.end })));
    const expectedWords = transcript.result.transcript.words.filter(w => w.end > clip.trimStart && w.start < clip.trimStart + clip.duration * clip.speed).map(w => ({ text: w.text, start: clip.start + Math.max(0, (w.start - clip.trimStart) / clip.speed), end: clip.start + Math.min(clip.duration, (w.end - clip.trimStart) / clip.speed) }));
    // The public timeline requires clips >=40 ms. A trimmed final group can be
    // shorter; do not invent extra duration merely to retain its punctuation.
    // Every other source interval must survive, in order and at its exact time.
    let actualIndex = 0; const omittedShortIntervals = [];
    for (const expected of expectedWords) {
      const actual = actualWords[actualIndex];
      if (actual && actual.text === expected.text && Math.abs(actual.start - expected.start) < .00001 && Math.abs(actual.end - expected.end) < .00001) actualIndex++;
      else { assert(expected.end - expected.start < .04, `Lost or shifted word interval: ${JSON.stringify(expected)}`); omittedShortIntervals.push(expected); }
    }
    assert.equal(actualIndex, actualWords.length, "No invented or reordered word intervals.");
    const output = path.join(evidence, `${model}.mp4`), video = await renderProject(store, project.id, project.revision, output, { overwrite: true });
    assert(video.hasAudio && !video.loudness.silent); assert(Math.abs(video.loudness.integratedLufs + 14) <= 1); assert(video.loudness.truePeakDbtp <= -1);
    const alignment = await measureSpeechAlignment(source.file, output, clip, project.timeline.fps);
    assert(alignment.maximumOffsetFrames <= 1, "Actual exported speech must remain within one frame of its expected timeline position.");
    await runProcess(ffmpeg, ["-v", "error", "-i", output, "-f", "null", "-"], { timeout: 120000 });
    if (language === "en") {
      const delayed = path.join(evidence, "negative-delay.mp4");
      await runProcess(ffmpeg, ["-v", "error", "-y", "-i", output, "-c:v", "copy", "-af", "adelay=80:all=1", "-c:a", "aac", delayed]);
      const negative = await measureSpeechAlignment(source.file, delayed, clip, project.timeline.fps);
      assert(negative.maximumOffsetFrames >= 1.8, "The measurement must detect a deliberately introduced 80 ms delay."); report.negativeDelayControl = negative;
    }
    await copyFile(source.file, path.join(evidence, `${model}.wav`));
    await writeFile(path.join(evidence, `${model}.v4v.zip`), await exportProjectArchive(store, project.id, project.revision));
    for (const [i, t] of [clip.start + 1, clip.start + clip.duration / 2, clip.start + clip.duration - .6].entries()) await runProcess(ffmpeg, ["-v", "error", "-y", "-ss", String(t), "-i", output, "-frames:v", "1", path.join(evidence, `${model}-${i}.png`)]);
    cases.push({ model, language, script, voice, transcript, mappedWordCount: actualWords.length, omittedShortIntervals, sourceClip: clip, alignment, video: { ...video, output: `${model}.mp4`, sha256: hashBytes(await readFile(output)), fullDecodeVerified: true }, humanListening: false });
    console.log(JSON.stringify({ model, words: actualWords.length, comparison: transcript.result.comparison, alignment }));
  }
  const silent = path.join(root, "silence.wav");
  await runProcess(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "2", silent]);
  const project = await store.create(emptyTimeline(), `${prefix}-silence`), added = await store.addAsset(project.id, project.revision, silent);
  report.silence = [];
  for (const language of ["uk", "en"]) {
    const job = await completed(await speech.transcribe({ operation_id: `${prefix}-silence-${language}`, language }, { asset: added.asset, file: await store.assetPath(added.project, added.asset.id, true) }));
    assert.equal(job.result.transcript.words.length, 0); report.silence.push(job);
  }
  report.completed = true;
} finally {
  report.quality.nativeModelsExecuted = cases.length > 0;
  report.quality.actualSpeechExportAlignmentMeasured = cases.length === models.length && Boolean(report.negativeDelayControl);
  await writeFile(path.join(evidence, "languages-report.json"), JSON.stringify(report, null, 2) + "\n");
}
