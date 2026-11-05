import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";

// Original V4V instrumental compositions and oscillator synthesis. No sampled audio,
// external generation, copied melodies or reference music. Code and recordings: Apache-2.0.
const rate = 48000, bars = 32, output = path.resolve(process.argv[2] || "library/music");
const pieces = [
  { id: "clear-step", name: { en: "Clear Step", uk: "Зрозумілий крок" }, bpm: 96, key: "E minor", energy: "calm", description: { en: "Warm plucks, soft chords and a spacious half-time beat for a spoken explainer.", uk: "Теплі щипкові ноти, м’які акорди й неквапливий біт для пояснення з голосом." }, chords: [[52, 55, 59, 62], [48, 52, 55, 59], [43, 47, 50, 55], [50, 54, 57, 61]], pattern: [0, 2, 1, 3, 2, 0, 3, 1], seed: 1327 },
  { id: "pocket-circuit", name: { en: "Pocket Circuit", uk: "Кишенькова схема" }, bpm: 112, key: "A major", energy: "steady", description: { en: "Rounded keys and a light syncopated groove for apps and practical product demos.", uk: "Округлі клавішні й легкий синкопований ритм для застосунків і демонстрацій продукту." }, chords: [[57, 61, 64, 68], [50, 54, 57, 61], [54, 57, 61, 64], [52, 56, 59, 61]], pattern: [0, 1, 3, 2, 1, 0, 2, 3], seed: 6173 },
  { id: "open-lane", name: { en: "Open Lane", uk: "Вільна смуга" }, bpm: 128, key: "C minor", energy: "driving", description: { en: "A compact four-on-the-floor pulse with bright arpeggios for fast keyword cuts.", uk: "Чіткий танцювальний пульс і яскраві арпеджіо для швидких склейок на ключових словах." }, chords: [[48, 51, 55, 58], [44, 48, 51, 55], [51, 55, 58, 62], [46, 50, 53, 57]], pattern: [0, 2, 3, 1, 2, 0, 1, 3], seed: 9389 },
];
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const run = args => { const result = spawnSync(process.env.V4V_FFMPEG || "ffmpeg", args, { encoding: "utf8", maxBuffer: 2 * 1024 ** 2 }); if (result.status !== 0) throw new Error(result.stderr || result.error?.message || "FFmpeg failed"); return result.stderr; };
const entries = [];
await mkdir(output, { recursive: true });
for (const piece of pieces) {
  const beat = 60 / piece.bpm, duration = bars * 4 * beat, count = Math.round(duration * rate), left = new Float32Array(count), right = new Float32Array(count);
  let seed = piece.seed;
  const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const add = (start, seconds, amplitude, pan, voice) => {
    const from = Math.round(start * rate), length = Math.min(Math.ceil(seconds * rate), count - from), l = Math.sqrt((1 - pan) / 2), r = Math.sqrt((1 + pan) / 2);
    for (let i = 0; i < length; i++) { const value = amplitude * voice(i / rate, i / Math.max(1, length - 1)); left[from + i] += value * l; right[from + i] += value * r; }
  };
  const tone = (start, seconds, midi, gain, pan, kind) => {
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    add(start, seconds, gain, pan, (t, fraction) => {
      const phase = Math.PI * 2 * frequency * t;
      const wave = kind === "pad" ? Math.sin(phase) + .19 * Math.sin(phase * 2 + .03 * Math.sin(t * 3)) : Math.sin(phase) + .22 * Math.sin(phase * 2) * Math.exp(-t * 6) + .08 * Math.sin(phase * 3) * Math.exp(-t * 9);
      const envelope = kind === "pad" ? Math.min(1, t / .12) * Math.min(1, (1 - fraction) * seconds / .3) : Math.min(1, t / .006) * Math.exp(-t * (kind === "bass" ? 7 : 4.6)) * Math.min(1, (1 - fraction) * 30);
      return wave * envelope;
    });
  };
  for (let bar = 0; bar < bars; bar++) {
    const chord = piece.chords[Math.floor(bar / 2) % 4], start = bar * 4 * beat;
    const density = bar < 4 || bar >= 28 ? .65 : bar >= 16 && bar < 20 ? .45 : 1;
    chord.forEach((note, i) => tone(start, beat * 4 + .1, note + 12, .052 * density, (i - 1.5) * .34, "pad"));
    for (let step = 0; step < 8; step++) {
      const time = start + step * beat / 2;
      if (bar < 2 && step % 2 || bar >= 28 && step % 2) continue;
      const note = chord[piece.pattern[(step + Math.floor(bar / 4)) % 8]] + (piece.energy === "driving" ? 24 : 12);
      tone(time + (step % 2 && piece.energy === "steady" ? beat * .035 : 0), beat * .9, note, .075 * density * (step % 2 ? .7 : 1), step % 2 ? .28 : -.28, "pluck");
    }
    for (let pulse = 0; pulse < 4; pulse++) {
      const time = start + pulse * beat;
      tone(time + (pulse % 2 ? .04 * beat : 0), beat * .7, chord[0] - 12, .17 * density, 0, "bass");
      if (piece.energy !== "calm" || pulse % 2 === 0) add(time, .32, .38 * density, 0, t => Math.sin(2 * Math.PI * (48 * t + 70 * .018 * (1 - Math.exp(-t / .018)))) * Math.exp(-t * 20));
      if (pulse === 1 || pulse === 3) {
        let previous = 0;
        add(time, .15, .085 * density, -.08, t => { const current = noise(), high = current - previous * .85; previous = current; return (high * .65 + Math.sin(2 * Math.PI * 185 * t) * .3) * Math.exp(-t * 28) * Math.min(1, t / .002); });
      }
      for (const off of [0, .5]) {
        let previous = 0;
        add(time + off * beat, .055, .038 * density * (off ? 1 : .5), off ? .4 : -.35, t => { const current = noise(), high = current - previous; previous = current; return high * Math.exp(-t * 95) * Math.min(1, t / .001); });
      }
    }
  }
  // Quiet stereo echo and a finite musical ending; these tracks are not advertised as seamless loops.
  const delay = Math.round(beat * .75 * rate);
  for (let i = count - 1; i >= delay; i--) { left[i] += right[i - delay] * .11; right[i] += left[i - delay] * .11; }
  let peak = 0;
  for (let i = 0; i < count; i++) { const fade = Math.min(1, i / (rate * .08), (count - 1 - i) / (rate * 1.5)); left[i] *= fade; right[i] *= fade; peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i])); }
  const wav = Buffer.alloc(44 + count * 4); wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(count * 4, 40);
  for (let i = 0; i < count; i++) { wav.writeInt16LE(Math.round(left[i] / Math.max(1, peak) * 28000), 44 + i * 4); wav.writeInt16LE(Math.round(right[i] / Math.max(1, peak) * 28000), 46 + i * 4); }
  const directory = path.join(output, piece.id); await mkdir(directory, { recursive: true });
  const source = path.join(directory, "source.wav"), audio = path.join(directory, "track.mp3"); await writeFile(source, wav);
  run(["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", source, "-map_metadata", "-1", "-af", "loudnorm=I=-18:TP=-2:LRA=7", "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "160k", "-metadata", `title=${piece.name.en}`, "-metadata", "artist=V4V", "-metadata", "copyright=2026 V4V. Apache-2.0.", audio]);
  const measure = run(["-hide_banner", "-nostdin", "-i", audio, "-af", "loudnorm=I=-18:TP=-2:LRA=7:print_format=json", "-f", "null", "-"]);
  const loudness = JSON.parse(measure.match(/\{\s*"input_i"[\s\S]*?\}/)[0]), bytes = await readFile(audio);
  if (Math.abs(Number(loudness.input_i) + 18) > 1 || Number(loudness.input_tp) > -1) throw new Error(`${piece.id} failed loudness validation`);
  const entry = { id: piece.id, name: piece.name, description: piece.description, bpm: piece.bpm, key: piece.key, energy: piece.energy, duration, file: `music/${piece.id}/track.mp3`, bytes: bytes.length, sha256: hash(bytes), license: "Apache-2.0", author: "V4V", attribution: "Original composition and recording © 2026 V4V. Apache-2.0. No external samples.", integratedLufs: Number(loudness.input_i), truePeakDbtp: Number(loudness.input_tp) };
  await writeFile(path.join(directory, "manifest.json"), JSON.stringify(entry, null, 2) + "\n");
  await writeFile(path.join(directory, "LICENSE.txt"), await readFile("LICENSE"));
  await rm(source); entries.push(entry); process.stdout.write(`${piece.id}: ${duration.toFixed(2)}s, ${entry.integratedLufs} LUFS, ${entry.truePeakDbtp} dBTP\n`);
}
await writeFile("packages/core/music-manifest.ts", `// Generated by scripts/build-music.mjs from original V4V compositions.\nexport const MUSIC_TRACKS = ${JSON.stringify(entries, null, 2)} as const;\n`);
