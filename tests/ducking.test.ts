import { it, expect } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyTimeline, clipSchema } from "../packages/core/schema.js";
import { audioEnvelopeGain } from "../packages/core/audio-envelope.js";
import { duckingOptionsSchema } from "../packages/core/ducking.js";
import { inspectProjectDucking } from "../packages/local/ducking.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { runProcess } from "../packages/local/process.js";
import { quietAudio } from "./fixtures/quiet-audio.js";

it("measures real voice/music stems, previews actual attenuation, preserves gap recovery and avoids compounding repeated proposals", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ovk-ducking-test-"));
  try {
    const voiceFile = path.join(directory, "voice.wav"), musicFile = path.join(directory, "music.wav");
    await writeFile(voiceFile, quietAudio());
    await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=997:sample_rate=48000:duration=4", "-ac", "2", "-c:a", "pcm_f32le", musicFile]);
    const store = new ProjectStore(path.join(directory, "workspace")); let project = await store.create(emptyTimeline());
    for (const [id, file] of [["voice", voiceFile], ["music", musicFile]]) project = (await store.addAsset(project.id, project.revision, file, { id })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [
      clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", start: .5, duration: 3, volume: .25 }),
      clipSchema.parse({ id: "music", trackId: "music", kind: "audio", assetId: "music", start: 0, duration: 4, volume: 1 }),
    ] });
    const selection = { voiceClipIds: ["voice"], musicClipIds: ["music"] }, before = structuredClone(project);
    const proposal = await inspectProjectDucking(store, project.id, project.revision, selection);
    expect(proposal.applicable).toBe(true); expect(proposal.operations).toHaveLength(1); expect(proposal.intervals).toHaveLength(2);
    expect(proposal.comparison.marginDb!).toBeLessThan(-6); expect(proposal.after.marginDb!).toBeGreaterThan(11); expect(proposal.targetMet).toBe(true);
    expect(proposal.requiresListening).toBe(true); expect((await store.get(project.id))).toEqual(before);
    const operation = proposal.operations[0]; expect(operation.type).toBe("set_audio_envelope"); expect(operation.envelope).not.toBeNull();
    expect(audioEnvelopeGain(operation.envelope!, .1)).toBe(1);
    expect(audioEnvelopeGain(operation.envelope!, .7)).toBeLessThan(.15);
    expect(audioEnvelopeGain(operation.envelope!, 2.1)).toBe(1);
    expect(audioEnvelopeGain(operation.envelope!, 2.7)).toBeLessThan(.15);
    const capped = await inspectProjectDucking(store, project.id, project.revision, selection, { maximumReductionDb: 6 });
    expect(capped.targetMet).toBe(false); expect(capped.intervals.every(r => r.capped)).toBe(true); expect(capped.warnings.join(" ")).toContain("does not meet");
    const saved = await store.edit(project.id, project.revision, proposal.operations);
    expect(saved.timeline.clips[0]).toEqual(project.timeline.clips[0]); expect(saved.timeline.clips[1].volume).toBe(1);
    await expect(inspectProjectDucking(store, project.id, project.revision, selection)).rejects.toMatchObject({ code: "CONFLICT" });
    const repeated = await inspectProjectDucking(store, saved.id, saved.revision, selection);
    expect(repeated.operations).toEqual([]); expect(repeated.applicable).toBe(false); expect(repeated.after.marginDb).toBeCloseTo(proposal.after.marginDb!, 6);
    const cut = await store.edit(saved.id, saved.revision, [{ type: "remove_time_ranges", ranges: [{ start: 39 / 30, end: 53 / 30 }] }]);
    const cutSelection = {
      voiceClipIds: cut.timeline.clips.filter(clip => clip.trackId === "voice").map(clip => clip.id),
      musicClipIds: cut.timeline.clips.filter(clip => clip.trackId === "music").map(clip => clip.id),
    };
    expect(cutSelection.voiceClipIds).toHaveLength(2);
    const recalculate = await inspectProjectDucking(store, cut.id, cut.revision, cutSelection);
    expect(recalculate.duration).toBeCloseTo(106 / 30);
    expect(recalculate.intervals.length).toBeGreaterThan(0);
    const archive = await exportProjectArchive(store, cut.id, cut.revision), imported = await importProjectArchive(store, archive);
    expect(imported.timeline).toEqual(cut.timeline); expect(imported.assets.map(a => a.sha256)).toEqual(cut.assets.map(a => a.sha256));
    expect(await readFile(voiceFile)).toEqual(quietAudio());
    await expect(inspectProjectDucking(store, cut.id, cut.revision, { voiceClipIds: [cutSelection.voiceClipIds[0]], musicClipIds: [cutSelection.voiceClipIds[0]] })).rejects.toThrow(/different/);
    const locked = await store.edit(cut.id, cut.revision, [{ type: "update_track", trackId: "music", changes: { locked: true } }]);
    await expect(inspectProjectDucking(store, locked.id, locked.revision, cutSelection)).rejects.toThrow(/Unlock/);
    expect(() => duckingOptionsSchema.parse({ minimumReductionDb: 12, maximumReductionDb: 6 })).toThrow();
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 60000);
