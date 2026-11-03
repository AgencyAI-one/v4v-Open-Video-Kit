import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync, unzipSync } from "fflate";
import { ProjectStore } from "../packages/local/project-store.js";
import { exportProjectArchive, importProjectArchive, readProjectArchive } from "../packages/local/bundle.js";
import { clipSchema, emptyTimeline, remapTimelineMedia, timelineSchema, timelineMediaIds } from "../packages/core/schema.js";
import { runProcess } from "../packages/local/process.js";
let directory: string, store: ProjectStore, archive: Buffer;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-zip-test-")); store = new ProjectStore(path.join(directory, "store"));
  const audio = path.join(directory, "tone.wav");
  await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", audio]);
  const created = await store.create(emptyTimeline(), "source");
  const added = await store.addAsset(created.id, created.revision, audio, { id: "voice", provenance: { source: "Original test tone", license: "CC0-1.0" } });
  const project = await store.update(created.id, added.project.revision, { ...created.timeline, clips: [clipSchema.parse({ id: "audio", kind: "audio", trackId: "voice", assetId: "voice", start: 0, duration: 1 })] });
  archive = await exportProjectArchive(store, project.id, project.revision);
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
describe("portable ZIP projects", () => {
  it("round trips verified media and revisions without URLs or filesystem paths", async () => {
    const imported = await importProjectArchive(store, archive, "imported"), source = await store.get("source");
    expect(imported.timeline).toEqual(source.timeline); expect(imported.assets).toEqual(source.assets);
    expect(await readFile(await store.assetPath(imported, "voice", true))).toEqual(await readFile(await store.assetPath(source, "voice", true)));
    await expect(exportProjectArchive(store, "source", 999)).rejects.toMatchObject({ code: "CONFLICT" });
    const files = unzipSync(archive); expect(Object.keys(files)).toHaveLength(2);
    expect(new TextDecoder().decode(files["bundle.json"])).not.toContain(directory);
  });
  it("rejects traversal, duplicate entries, expanded limits, missing bytes and forged metadata before creating a project", async () => {
    expect(() => readProjectArchive(zipSync({ "../outside": new Uint8Array([1]) }))).toThrow(/unexpected/);
    const duplicate = Buffer.from(zipSync({ "bundle.json": new Uint8Array([1]), "bundeX.json": new Uint8Array([2]) }));
    for (let index = duplicate.indexOf("bundeX.json"); index >= 0; index = duplicate.indexOf("bundeX.json")) duplicate.write("bundle.json", index);
    expect(() => readProjectArchive(duplicate)).toThrow(/duplicate/);
    const files = unzipSync(archive), asset = Object.keys(files).find(name => name.startsWith("assets/"))!;
    const changed = { ...files, [asset]: new Uint8Array([1, 2, 3]) };
    await expect(importProjectArchive(store, zipSync(changed), "tampered")).rejects.toMatchObject({ code: "MISSING_ASSET" });
    const raw = JSON.parse(new TextDecoder().decode(files["bundle.json"])); raw.assets[0].duration = 99;
    await expect(importProjectArchive(store, zipSync({ ...files, "bundle.json": new TextEncoder().encode(JSON.stringify(raw)) }), "forged")).rejects.toThrow(/metadata/);
    await expect(store.get("forged")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(store.get("tampered")).rejects.toMatchObject({ code: "NOT_FOUND" });
    const huge = zipSync({ "bundle.json": new Uint8Array(4 * 1024 ** 2 + 1) });
    expect(() => readProjectArchive(huge)).toThrow(/size limit/);
    expect(() => readProjectArchive(new Uint8Array([1, 2, 3]))).toThrow(/Invalid/);
  });
  it("remaps nested media for motion, completed shots, brand and cover without altering timing", () => {
    const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, brand: { logoAssetId: "logo" }, audioSettings: { coverAssetId: "cover" }, clips: [
      clipSchema.parse({ id: "shot", kind: "shot", trackId: "visual", start: 0, duration: 2, shot: { status: "completed", prompt: "A product", resultAssetId: "video" } }),
      clipSchema.parse({ id: "motion", kind: "motion", trackId: "visual", start: 2, duration: 3, motion: { blockId: "device", mediaAssetId: "screen" } }),
    ] });
    const mapped = remapTimelineMedia(timeline, new Map(timelineMediaIds(timeline).map(id => [id, `cloud-${id}`])));
    expect(timelineMediaIds(mapped)).toEqual(timelineMediaIds(timeline).map(id => `cloud-${id}`));
    expect(mapped.clips.map(c => [c.start, c.duration])).toEqual([[0, 2], [2, 3]]);
    expect(timeline.brand?.logoAssetId).toBe("logo"); expect(() => remapTimelineMedia(timeline, new Map())).toThrow(/Missing/);
  });
});
