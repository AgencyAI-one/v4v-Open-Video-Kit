import { it, expect } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { ProjectStore } from "../packages/local/project-store.js";
import { emptyTimeline, clipSchema } from "../packages/core/schema.js";
import { runProcess } from "../packages/local/process.js";
import { mixAudio } from "../packages/local/audio.js";
import { renderAudioProject } from "../packages/local/audio-export.js";

it("preserves fades across audio windows and exports MP3 tags/cover and static-cover MP4", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-audio-test-")), store = new ProjectStore(path.join(directory, "store"));
  try {
    const source = path.join(directory, "source.wav"), cover = path.join(directory, "cover.png");
    await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=997:duration=32:sample_rate=48000", "-c:a", "pcm_s16le", source]);
    await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x5537a3:s=320x320", "-frames:v", "1", "-threads", "1", cover]);
    let project = await store.create({ ...emptyTimeline("audiobook"), width: 320, height: 320 });
    project = (await store.addAsset(project.id, project.revision, source, { id: "audio" })).project;
    project = (await store.addAsset(project.id, project.revision, cover, { id: "cover" })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, title: "Українська аудіокнига", audioSettings: { coverAssetId: "cover", bitrateKbps: 192, metadata: { artist: "Тестовий автор", album: "Місто Нотаток", track: "1/2", year: "2026" } }, clips: [clipSchema.parse({ id: "narration", trackId: "voice", kind: "audio", assetId: "audio", start: 0, duration: 31.5, volume: 0.7, fadeIn: 1, fadeOut: 3 })] });
    const mixed = await mixAudio(project.timeline, new Map([["audio", { path: source, hasAudio: true, duration: 32 }]]), directory, { normalize: false });
    const raw = path.join(directory, "samples.raw"); await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", mixed!, "-ac", "1", "-f", "f32le", raw]);
    const samples = await readFile(raw);
    const rms = (time: number) => { let energy = 0; const length = 4800, start = Math.round(time * 48000); for (let i = 0; i < length; i++) energy += samples.readFloatLE((start + i) * 4) ** 2; return Math.sqrt(energy / length); };
    expect(samples.length / 4 / 48000).toBeCloseTo(31.5, 5);
    expect(rms(30.2) / rms(10)).toBeCloseTo((31.5 - 30.25) / 3, 2);
    expect(rms(0) / rms(10)).toBeLessThan(0.07);
    const mp3 = await renderAudioProject(store, project.id, project.revision, path.join(directory, "book.mp3"), "mp3");
    expect(mp3.loudness.integratedLufs).toBeGreaterThanOrEqual(-15); expect(mp3.loudness.integratedLufs).toBeLessThanOrEqual(-13);
    const metadata = await runProcess("ffprobe", ["-v", "error", "-show_entries", "format_tags:stream_disposition=attached_pic", "-of", "json", mp3.output]);
    const info = JSON.parse(metadata.stdout); expect(info.format.tags.artist).toBe("Тестовий автор"); expect(info.format.tags.title).toBe("Українська аудіокнига"); expect(info.streams.some((s: { disposition?: { attached_pic: number } }) => s.disposition?.attached_pic === 1)).toBe(true);
    const video = await renderAudioProject(store, project.id, project.revision, path.join(directory, "book.mp4"), "mp4-cover");
    expect(video.fps).toBe(2); expect(video.width).toBe(320); expect(video.height).toBe(320); expect(video.duration).toBeCloseTo(31.5, 1);
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 90000);
