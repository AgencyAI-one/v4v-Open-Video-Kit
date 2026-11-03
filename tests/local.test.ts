import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ProjectStore } from "../packages/local/project-store.js";
import { emptyTimeline, clipSchema, timelineSchema } from "../packages/core/schema.js";
import { runProcess } from "../packages/local/process.js";
import { inside } from "../packages/local/files.js";

let directory: string, store: ProjectStore, audio: string;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-store-test-")); store = new ProjectStore(path.join(directory, "store"));
  audio = path.join(directory, "tone.wav");
  await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2:sample_rate=48000", "-c:a", "pcm_s16le", audio]);
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

describe("disk project transactions", () => {
  it("preserves revisions, reports conflicts, and serializes competing writers", async () => {
    const project = await store.create(emptyTimeline(), "conflicts");
    const results = await Promise.allSettled(["first", "second"].map(title => store.update(project.id, 1, { ...project.timeline, title })));
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
    expect((await store.get(project.id)).revision).toBe(2);
    await writeFile(path.join(await store.directory(project.id), "project.json"), JSON.stringify(project));
    const restored = await store.get(project.id); expect(restored.revision).toBe(3); expect(restored.timeline.title).toBe(project.timeline.title);
    await expect(store.update(project.id, 1, project.timeline)).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("detects direct JSON edits and rejects stale clients", async () => {
    const project = await store.create(emptyTimeline(), "external");
    await writeFile(path.join(await store.directory(project.id), "project.json"), JSON.stringify({ ...project, timeline: { ...project.timeline, title: "Edited in a text editor" } }));
    const read = await store.get(project.id); expect(read.revision).toBe(2); expect(read.timeline.title).toBe("Edited in a text editor");
    await expect(store.update(project.id, 1, project.timeline)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await store.get(project.id)).revision).toBe(2);
  });
  it("keeps snapshots immutable and bundles self-contained", async () => {
    let project = await store.create(emptyTimeline(), "portable");
    const added = await store.addAsset(project.id, project.revision, audio, { id: "voice", provenance: { source: "Original synthesized test tone", license: "CC0-1.0" } });
    project = await store.update(project.id, added.project.revision, timelineSchema.parse({ ...project.timeline, clips: [clipSchema.parse({ id: "voice-clip", trackId: "voice", kind: "audio", assetId: "voice", start: 0, duration: 2 })] }));
    const snapshot = await store.snapshot(project.id, project.revision);
    project = await store.update(project.id, project.revision, { ...project.timeline, title: "New revision" });
    expect(snapshot.timeline.title).not.toBe(project.timeline.title); expect(snapshot.revision).toBe(project.revision - 1);
    const bundle = path.join(directory, "bundle"); await store.exportBundle(project.id, bundle);
    const imported = await store.importBundle(bundle, "round-trip");
    expect(imported.timeline).toEqual(project.timeline); expect(imported.assets).toEqual(project.assets);
    expect(await readFile(await store.assetPath(imported, "voice", true))).toEqual(await readFile(audio));
    await writeFile(path.join(bundle, "assets", imported.assets[0].sha256), "tampered");
    await expect(store.importBundle(bundle, "tampered")).rejects.toMatchObject({ code: "MISSING_ASSET" });
    await expect(store.get("tampered")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("rejects traversal and escaped symlinks, including a forged manifest identity", async () => {
    await expect(store.get("../../etc")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const project = await store.create(emptyTimeline(), "identity");
    const file = path.join(await store.directory(project.id), "project.json");
    await writeFile(file, JSON.stringify({ ...project, id: "conflicts" }));
    await expect(store.get(project.id)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await store.get("conflicts")).revision).toBe(3);
    if (process.platform !== "win32") {
      await symlink(directory, path.join(store.root, "escaped"));
      await expect(inside(store.root, "escaped/tone.wav")).rejects.toMatchObject({ code: "INVALID_INPUT" });
      await rm(file); await symlink(audio, file);
      await expect(store.get(project.id)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
  });
});
