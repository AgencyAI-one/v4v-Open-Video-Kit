// Measure actual speech preservation against independently time-warped source PCM.
// This measures export timing, not whether ASR found the correct word boundaries.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runProcess } from "../dist/local/process.js";

export async function measureSpeechAlignment(source, video, clip, fps) {
  const ffmpeg = process.env.V4V_FFMPEG || "ffmpeg", rate = 16000, hop = 16;
  async function pcm(file, target) {
    await runProcess(ffmpeg, ["-v", "error", "-y", "-i", file, "-map", "0:a:0", "-af", "aresample=16000:first_pts=0", "-ac", "1", "-f", "f32le", target]);
    const bytes = await readFile(target), samples = new Float32Array(bytes.length / 4);
    for (let i = 0; i < samples.length; i++) samples[i] = bytes.readFloatLE(i * 4);
    return samples;
  }
  const original = await pcm(source, `${video}.source.f32`), actual = await pcm(video, `${video}.actual.f32`);
  const expected = new Float32Array(actual.length);
  for (let i = 0; i < expected.length; i++) {
    const local = i / rate - clip.start;
    if (local < 0 || local >= clip.duration) continue;
    const position = (clip.trimStart + local * clip.speed) * rate, index = Math.floor(position), fraction = position - index;
    expected[i] = (original[index] || 0) * (1 - fraction) + (original[index + 1] || 0) * fraction;
  }
  function envelope(samples) {
    return Array.from({ length: Math.floor(samples.length / hop) }, (_, i) => {
      let sum = 0; for (let n = 0; n < hop; n++) sum += samples[i * hop + n] ** 2;
      return Math.sqrt(sum / hop);
    });
  }
  const left = envelope(expected), right = envelope(actual), windows = [];
  for (const fraction of [0, 1 / 3, 2 / 3]) {
    const from = Math.ceil((clip.start + fraction * clip.duration + .05) * 1000), to = Math.floor((clip.start + (fraction + 1 / 3) * clip.duration - .05) * 1000);
    let best = { offsetMs: 0, correlation: -1 };
    for (let lag = -150; lag <= 150; lag++) {
      let xy = 0, xx = 0, yy = 0, x = 0, y = 0, count = 0;
      for (let i = from; i < to; i++) {
        if (i + lag < 0 || i + lag >= right.length) continue;
        const a = left[i], b = right[i + lag]; xy += a * b; xx += a * a; yy += b * b; x += a; y += b; count++;
      }
      const correlation = (xy - x * y / count) / Math.sqrt((xx - x * x / count) * (yy - y * y / count));
      if (correlation > best.correlation) best = { offsetMs: lag, correlation };
    }
    assert(best.correlation > .8, "Actual speech envelope must match the independently trimmed/sped source.");
    windows.push({ start: from / 1000, end: to / 1000, ...best });
  }
  return { method: "1 ms RMS-envelope Pearson cross-correlation, independent source-time resampling; three windows; ±150 ms search", windows, maximumOffsetFrames: Math.max(...windows.map(w => Math.abs(w.offsetMs))) * fps / 1000, humanWordBoundariesValidated: false };
}
