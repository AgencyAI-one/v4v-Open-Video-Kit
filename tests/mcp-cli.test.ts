import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { runProcess } from "../packages/local/process.js";
import { getExport, startExport } from "../packages/local/jobs.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { clipSchema, emptyTimeline, EDITOR_MAX_SECONDS } from "../packages/core/schema.js";
import { quietAudio, musicAudio } from "./fixtures/quiet-audio.js";

let directory: string, client: Client, transport: StdioClientTransport;
const cli = path.resolve("dist/cli/index.js");
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-mcp-test-"));
  transport = new StdioClientTransport({ command: process.execPath, args: [cli, "mcp", "--root", directory], stderr: "pipe" });
  client = new Client({ name: "contract-test", version: "1.0.0" }); await client.connect(transport);
});
afterAll(async () => { await client.close(); await rm(directory, { recursive: true, force: true }); });
async function command(args: string[]) { const { stdout } = await runProcess(process.execPath, [cli, ...args, "--root", directory, "--json"]); return JSON.parse(stdout); }
async function tool(name: string, args: Record<string, unknown> = {}) { const result = await client.callTool({ name, arguments: args }); return { result, data: result.structuredContent as Record<string, unknown> }; }

describe("CLI and MCP protocol parity", () => {
  it("advertises the shared one-hour native render limit through actual MCP", async () => {
    const capabilities = await tool("get_editor_capabilities");
    expect(capabilities.result.isError).not.toBe(true);
    expect(capabilities.data.maxVideoSeconds).toBe(EDITOR_MAX_SECONDS);
    expect(capabilities.data.maxVideoSeconds).toBe(3600);
    const guide = await tool("get_editor_guide");
    expect(JSON.stringify(guide.data)).toContain("up to one hour of video");
  });
  it("imports portable brand fonts and builds the same keyword cuts through CLI and actual MCP", async () => {
    const store = new ProjectStore(directory), source = path.join(directory, "keyword-voice.wav"); await writeFile(source, quietAudio());
    let project = await store.create(emptyTimeline(), "keyword-parity");
    project = (await store.addAsset(project.id, project.revision, source, { id: "voice-source" })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "voice", kind: "audio", trackId: "voice", assetId: "voice-source", start: 0, duration: 3 })] });
    const fontFile = path.join(directory, "brand.woff2"); await writeFile(fontFile, await readFile(path.resolve("public/fonts/editor/oswald-latin.woff2")));
    const imported = await command(["brand-font", project.id, "--revision", String(project.revision), "--file", fontFile, "--family", "Product brand"]);
    expect(imported.timeline.brand.customFont.family).toBe("Product brand");
    const viaMcp = await tool("import_editor_brand_font", { project_id: project.id, revision: imported.revision, file: "brand.woff2", family: "Product brand" });
    expect(viaMcp.result.isError, JSON.stringify(viaMcp.data)).not.toBe(true);
    project = await store.get(project.id);
    const plan = { voiceClipId: "voice", words: [{ text: "Own", start: 0, end: .5 }, { text: "story", start: 1.2, end: 1.8 }], beats: [{ wordIndex: 0, sceneId: "hf-color-card", props: { title: "OWN" } }, { wordIndex: 1, sceneId: "hf-color-card", props: { title: "STORY" } }] };
    const file = path.join(directory, "keyword-plan.json"); await writeFile(file, JSON.stringify(plan));
    const cliPreview = await command(["keyword-scenes", project.id, "--revision", String(project.revision), "--file", file, "--dry-run"]);
    const mcpPreview = await tool("build_keyword_scenes", { project_id: project.id, revision: project.revision, plan });
    expect(mcpPreview.result.isError, JSON.stringify(mcpPreview.data)).not.toBe(true);
    expect(mcpPreview.data.beats).toEqual(cliPreview.beats); expect((await store.get(project.id)).revision).toBe(project.revision);
    const applied = await tool("build_keyword_scenes", { project_id: project.id, revision: project.revision, plan, dry_run: false });
    expect(applied.result.isError, JSON.stringify(applied.data)).not.toBe(true); expect((await store.get(project.id)).timeline.clips).toHaveLength(3);
    expect((await tool("build_keyword_scenes", { project_id: project.id, revision: project.revision, plan, dry_run: false })).data.error).toMatchObject({ code: "CONFLICT" });
  }, 45000);
  it("discovers masks, applies and clears them through actual MCP, and previews the parallax recipe", async () => {
    const guide = await tool("get_motion_guide"); expect((guide.data.schemas as Record<string, unknown>).mask).toBeDefined();
    const item = await tool("get_creative_item", { kind: "effect", id: "mask-circle" }); expect(item.data.operation).toBe("set_mask");
    const project = await tool("create_editor_project", { project_id: "mask-parallax", timeline: { ...emptyTimeline(), width: 500, height: 320 } });
    const recipe = (guide.data.recipes as { parallax: { operations: unknown[] } }).parallax;
    const edited = await tool("edit_editor_project", { project_id: project.data.id, revision: project.data.revision, operations: recipe.operations }); expect(edited.result.isError).not.toBe(true);
    const masked = await tool("edit_editor_project", { project_id: project.data.id, revision: edited.data.revision, operations: [{ type: "set_mask", clipId: "parallax-front", mask: { shape: "circle" } }] }); expect(masked.result.isError).not.toBe(true);
    const preview = await tool("preview_editor_project", { project_id: project.data.id, revision: masked.data.revision, times: [1, 3] }); expect(preview.result.isError, JSON.stringify(preview.data)).not.toBe(true);
    expect((preview.result.content as Array<{ type: string }>).filter(item => item.type === "image")).toHaveLength(2);
    const clear = await tool("edit_editor_project", { project_id: project.data.id, revision: masked.data.revision, operations: [{ type: "set_mask", clipId: "parallax-front", mask: null }] }); expect(clear.result.isError).not.toBe(true);
    const store = new ProjectStore(directory); expect((await store.get(String(project.data.id))).timeline.clips[1]).not.toHaveProperty("mask");
  }, 45000);

  it("discovers versioned motion and recovery resources and renders their editable examples through actual MCP", async () => {
    const listed = (await client.listTools()).tools;
    for (const [name, uri] of [["get_motion_guide", "v4v://motion-api"], ["get_editor_troubleshooting", "v4v://troubleshooting"]]) {
      expect(listed.find(item => item.name === name)?.annotations?.readOnlyHint).toBe(true);
      const guide = await tool(name), resource = await client.readResource({ uri });
      expect(guide.result.isError, JSON.stringify(guide.data)).not.toBe(true);
      expect(JSON.parse(String(resource.contents[0].text))).toEqual(guide.data);
      expect(guide.data).toMatchObject({ version: 1, engineVersion: expect.any(String), resource: uri, tool: name });
    }
    const guide = await tool("get_motion_guide");
    const project = await tool("create_editor_project", { project_id: "motion-guide", timeline: { ...emptyTimeline(), width: 640, height: 360 } });
    expect(project.result.isError).not.toBe(true);
    const examples = guide.data.examples as Array<{ operations: unknown[] }>;
    const edited = await tool("edit_editor_project", { project_id: project.data.id, revision: project.data.revision, operations: examples.flatMap(item => item.operations) });
    expect(edited.result.isError, JSON.stringify(edited.data)).not.toBe(true);
    expect(edited.data.timeline).toMatchObject({ version: 2, clips: [expect.objectContaining({ kind: "motion" }), expect.objectContaining({ motion: expect.objectContaining({ htmlPackageId: "feature-columns" }) })] });
    const preview = await tool("preview_editor_project", { project_id: project.data.id, revision: edited.data.revision, times: [1, 5] });
    expect(preview.result.isError, JSON.stringify(preview.data)).not.toBe(true);
    const images = (preview.result.content as Array<{ type: string; mimeType?: string; data?: string }>).filter(item => item.type === "image");
    expect(images.length).toBeGreaterThanOrEqual(2);
    for (const item of images) expect(Buffer.from(item.data!, "base64").length).toBeGreaterThan(1000);
    const conflict = await tool("edit_editor_project", { project_id: project.data.id, revision: project.data.revision, operations: examples[0].operations });
    expect(conflict.data.error).toMatchObject({ code: "CONFLICT" });
    const recovery = await tool("get_editor_troubleshooting");
    expect(recovery.data.cases).toEqual(expect.arrayContaining([expect.objectContaining({ id: "revision", codes: ["CONFLICT"] })]));
    expect((await tool("get_editor_project", { project_id: project.data.id })).data).toEqual(edited.data);
  }, 45000);
  it("measures voice/music through actual MCP and CLI, explicitly applies the same automation and never compounds it", async () => {
    const store = new ProjectStore(directory); let project = await store.create(emptyTimeline(), "ducking-parity");
    for (const [id, bytes] of [["voice", quietAudio()], ["music", musicAudio()]] as const) {
      const file = path.join(directory, `ducking-${id}.wav`); await writeFile(file, bytes);
      project = (await store.addAsset(project.id, project.revision, file, { id })).project;
    }
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [
      clipSchema.parse({ id: "voice", trackId: "voice", kind: "audio", assetId: "voice", start: .5, duration: 3, volume: .25 }),
      clipSchema.parse({ id: "music", trackId: "music", kind: "audio", assetId: "music", start: 0, duration: 4 }),
    ] });
    const args = { project_id: project.id, revision: project.revision, voice_clip_ids: ["voice"], music_clip_ids: ["music"] };
    const proposal = await tool("propose_editor_audio_ducking", args);
    expect(proposal.result.isError, JSON.stringify(proposal.data)).not.toBe(true); expect(proposal.data.targetMet).toBe(true);
    const request = path.join(directory, "ducking-request.json"); await writeFile(request, JSON.stringify({ voiceClipIds: ["voice"], musicClipIds: ["music"] }));
    expect(await command(["duck-music", "--project", project.id, "--revision", String(project.revision), "--file", request])).toEqual(proposal.data);
    expect((await store.get(project.id)).timeline).toEqual(project.timeline);
    const applied = await tool("edit_editor_project", { project_id: project.id, revision: project.revision, operations: proposal.data.operations });
    expect(applied.result.isError).not.toBe(true); expect((await store.get(project.id)).timeline.clips[1].audioEnvelope?.purpose).toBe("ducking");
    expect((await tool("propose_editor_audio_ducking", args)).result.isError).toBe(true);
    const repeated = await tool("propose_editor_audio_ducking", { ...args, revision: applied.data.revision });
    expect(repeated.result.isError).not.toBe(true); expect(repeated.data.operations).toEqual([]); expect(repeated.data.targetMet).toBe(true);
  }, 45000);
  it("measures the same source through CLI and actual MCP, then applies only the reviewed revision", async () => {
    const store = new ProjectStore(directory), file = path.join(directory, "quiet-source.wav"); await writeFile(file, quietAudio());
    let project = await store.create(emptyTimeline(), "silence-parity"); project = (await store.addAsset(project.id, project.revision, file, { id: "voice" })).project;
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [clipSchema.parse({ id: "speech", trackId: "voice", kind: "audio", assetId: "voice", start: 0, duration: 3 })] });
    const proposal = await tool("propose_editor_silence_cuts", { project_id: project.id, revision: project.revision, clip_id: "speech" });
    expect(proposal.result.isError, JSON.stringify(proposal.data)).not.toBe(true); expect(proposal.data.applicable).toBe(true);
    expect(await command(["silence-cuts", "speech", "--project", project.id, "--revision", String(project.revision)])).toEqual(proposal.data);
    expect((await store.get(project.id)).timeline).toEqual(project.timeline);
    const applied = await tool("edit_editor_project", { project_id: project.id, revision: project.revision, operations: proposal.data.operations });
    expect(applied.result.isError).not.toBe(true); expect((await store.get(project.id)).timeline.clips).toHaveLength(2);
    expect((await tool("edit_editor_project", { project_id: project.id, revision: project.revision, operations: proposal.data.operations })).result.isError).toBe(true);
  }, 30000);
  it("proposes scene content through CLI/MCP without writing, then preserves the explicit edit in ZIP", async () => {
    const store = new ProjectStore(directory), project = await store.create({ ...emptyTimeline(), version: 2, width: 540, height: 960, safeAreaProfile: { id: "spec-portrait-1080", version: 1 }, clips: [clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: .5, motion: { blockId: "title", htmlPackageId: "type-poster", props: { title: "ЙЇЄ · Власне відео", subtitle: "Проста наступна дія", label: "ПІДПИС" }, timeOffset: 2, sourceDuration: 3 } })] }, "scene-layout-parity");
    const proposed = await tool("propose_editor_scene_layout", { project_id: project.id, revision: project.revision, clip_id: "scene" });
    expect(proposed.result.isError, JSON.stringify(proposed.data)).not.toBe(true); expect(proposed.data).toMatchObject({ changed: true, applicable: true });
    expect(await command(["fit-scene", "scene", "--project", project.id, "--revision", String(project.revision)])).toEqual(proposed.data);
    expect((await store.get(project.id)).timeline).toEqual(project.timeline);
    await expect(runProcess(process.execPath, [cli, "fit-scene", "scene", "--project", project.id, "--revision", String(project.revision), "--file", "ignored.json", "--root", directory])).rejects.toThrow("uses the saved guide");
    const applied = await tool("edit_editor_project", { project_id: project.id, revision: project.revision, operations: proposed.data.operations });
    expect(applied.result.isError).not.toBe(true); const saved = await store.get(project.id);
    expect(saved.timeline.clips[0].motion!.props).toEqual(project.timeline.clips[0].motion!.props); expect(saved.timeline.clips[0].motion!.layout?.minFontSize).toBe(28);
    expect((await tool("propose_editor_scene_layout", { project_id: project.id, revision: project.revision, clip_id: "scene" })).result.isError).toBe(true);
    await tool("export_editor_bundle", { project_id: project.id, directory: "scene-layout/project.v4v.zip" });
    expect((await command(["bundle", "import", path.join(directory, "scene-layout/project.v4v.zip")])).timeline).toEqual(saved.timeline);
  }, 45000);

  it("shares versioned safe-area discovery, persisted options and ZIP round trips across CLI and MCP", async () => {
    const store = new ProjectStore(directory), project = await store.create({ ...emptyTimeline(), width: 540, height: 960, clips: [clipSchema.parse({ id: "caption", kind: "text", trackId: "titles", start: 0, duration: .5, text: "Нижній підпис", x: .1, y: .8, width: .8, height: .1, fontSize: 26, textShadow: false })] }, "safe-area-parity");
    const guide = await tool("get_safe_area_guide"), resource = await client.readResource({ uri: "v4v://safe-areas" });
    expect(guide.result.isError).not.toBe(true); expect(JSON.parse(String(resource.contents[0].text))).toEqual(guide.data);
    expect(await command(["safe-area", "profiles"])).toEqual(guide.data);
    const saved = await command(["safe-area", "set", "spec-portrait-1080", "--project", project.id, "--revision", String(project.revision)]);
    expect(saved.timeline.safeAreaProfile).toEqual({ id: "spec-portrait-1080", version: 1 }); expect(saved.timeline.clips).toEqual(project.timeline.clips);
    const inspected = await tool("inspect_editor_text", { project_id: project.id, revision: saved.revision });
    expect(inspected.result.isError).not.toBe(true); expect(inspected.data.profile).toMatchObject({ id: "spec-portrait-1080", aspectMatches: true });
    expect(await command(["check-text", "--project", project.id, "--revision", String(saved.revision)])).toEqual(inspected.data);
    const file = path.join(directory, "safe-area", "saved.v4v.zip");
    await command(["bundle", "export", "--project", project.id, "--output", file]);
    expect((await tool("import_editor_bundle", { directory: "safe-area/saved.v4v.zip" })).data.timeline).toEqual(saved.timeline);
    const custom = { id: "custom", version: 1, name: "Власний канал", destination: "Внутрішня презентація", reference: { width: 1080, height: 1920 }, safeArea: { left: .1, right: .1, top: .12, bottom: .2 }, minFontSize: 40 };
    const edited = await tool("edit_editor_project", { project_id: project.id, revision: saved.revision, operations: [{ type: "set_safe_area_profile", profile: custom }] });
    expect(edited.result.isError).not.toBe(true); expect((await store.get(project.id)).timeline.safeAreaProfile).toEqual(custom);
    expect((await tool("edit_editor_project", { project_id: project.id, revision: saved.revision, operations: [{ type: "set_safe_area_profile", profile: null }] })).result.isError).toBe(true);
    const cleared = await command(["safe-area", "clear", "--project", project.id, "--revision", String(edited.data.revision)]);
    expect(cleared.timeline.safeAreaProfile).toBeUndefined(); expect(cleared.timeline.clips).toEqual(project.timeline.clips);
    const binding = path.join(directory, "safe-binding.json"); await writeFile(binding, JSON.stringify(custom));
    expect((await command(["safe-area", "set", "--file", binding, "--project", project.id, "--revision", String(cleared.revision)])).timeline.safeAreaProfile).toEqual(custom);
  }, 45000);

  it("exports nested ZIP destinations through MCP and CLI without replacing files or escaping the root", async () => {
    const store = new ProjectStore(directory), project = await store.create(emptyTimeline(), "nested-bundle");
    const relative = "delivery/new/final.v4v.zip", file = path.join(directory, relative);
    const exported = await tool("export_editor_bundle", { project_id: project.id, revision: project.revision, directory: relative });
    expect(exported.result.isError, JSON.stringify(exported.data)).not.toBe(true);
    const bytes = await readFile(file);
    const imported = await tool("import_editor_bundle", { directory: relative });
    expect(imported.result.isError, JSON.stringify(imported.data)).not.toBe(true);
    expect(imported.data.timeline).toEqual(project.timeline);
    expect((await tool("export_editor_bundle", { project_id: project.id, directory: relative })).result.isError).toBe(true);
    expect(await readFile(file)).toEqual(bytes);
    const cliFile = path.join(directory, "cli-delivery", "new", "final.v4v.zip");
    expect((await command(["bundle", "export", "--project", project.id, "--output", cliFile])).bytes).toBeGreaterThan(0);
    expect((await command(["bundle", "import", cliFile])).timeline).toEqual(project.timeline);
    await expect(command(["bundle", "export", "--project", project.id, "--output", cliFile])).rejects.toThrow();
    if (process.platform !== "win32") {
      const outside = await mkdtemp(path.join(tmpdir(), "v4v-bundle-outside-"));
      try {
        await symlink(outside, path.join(directory, "escaped-bundle"));
        const rejected = await tool("export_editor_bundle", { project_id: project.id, directory: "escaped-bundle/new/file.zip" });
        expect(rejected.data.error).toMatchObject({ code: "INVALID_INPUT" });
        await expect(readFile(path.join(outside, "new", "file.zip"))).rejects.toMatchObject({ code: "ENOENT" });
      } finally { await rm(outside, { recursive: true, force: true }); }
    }
  });
  it("measures actual text and returns fit operations without a write through CLI and MCP", async () => {
    const store = new ProjectStore(directory), p = await store.create({ ...emptyTimeline(), width: 640, height: 360, clips: [clipSchema.parse({ id: "words", trackId: "titles", kind: "text", start: 0, duration: 1, x: .2, y: .4, width: .6, height: .16, fontSize: 100, text: "Довгий заголовок про відео майстерню", textBackground: false, textShadow: false })] }, "text-parity");
    const args = { project_id: p.id, revision: p.revision }, checked = await tool("inspect_editor_text", args);
    expect(checked.result.isError, JSON.stringify(checked.data)).not.toBe(true);
    expect(await command(["check-text", "--project", p.id, "--revision", String(p.revision)])).toEqual(checked.data);
    const fit = await tool("propose_editor_text_fit", { ...args, clip_id: "words" }); expect(fit.result.isError, JSON.stringify(fit.data)).not.toBe(true); expect(fit.data.changed).toBe(true);
    expect(await command(["fit-text", "words", "--project", p.id, "--revision", String(p.revision)])).toEqual(fit.data);
    expect((await store.get(p.id)).revision).toBe(p.revision); expect((await store.get(p.id)).timeline).toEqual(p.timeline);
    expect((await tool("inspect_editor_text", { ...args, revision: p.revision + 1 })).result.isError).toBe(true);
  }, 45000);
  it("discovers techniques and creates the same editable study and prompt through actual MCP and CLI", async () => {
    const item = await tool("get_creative_item", { kind: "technique", id: "dolly-zoom" });
    expect(await command(["item", "dolly-zoom", "--kind", "technique"])).toEqual(item.data);
    const built = await tool("build_technique_prompt", { technique_id: "dolly-zoom", variables: { subject: "my own blue cup", family: "veo" } });
    expect(String(built.data.prompt)).toContain("my own blue cup"); expect(String(built.data.prompt)).toContain("keep the subject size constant");
    const variables = path.join(directory, "technique-variables.json"); await writeFile(variables, JSON.stringify({ subject: "my own blue cup", family: "veo" }));
    expect(await command(["technique-prompt", "dolly-zoom", "--file", variables])).toEqual(built.data);
    const created = await tool("create_technique_example", { technique_id: "dolly-zoom" }), cliCreated = await command(["technique-example", "dolly-zoom"]);
    expect(created.result.isError).not.toBe(true); expect(cliCreated.timeline).toEqual(created.data.timeline);
    const guide = await tool("get_technique_guide"), resource = await client.readResource({ uri: "v4v://techniques" });
    expect(JSON.parse(String(resource.contents[0].text))).toEqual(guide.data);
    const invalid = await tool("create_technique_example", { technique_id: "not-a-technique" }); expect(invalid.result.isError).toBe(true);
  });
  it("discovers complete style packs, imports original sources and previews changes without a write", async () => {
    const item = await tool("get_creative_item", { kind: "style", id: "paper-notes" });
    expect(item.data).toMatchObject({ id: "paper-notes", license: "Apache-2.0", preview: "styles/paper-notes/preview.mp4" });
    expect(await command(["item", "paper-notes", "--kind", "style"])).toEqual(item.data);
    const format = await tool("get_style_format_guide"), resource = await client.readResource({ uri: "v4v://style-format" });
    expect(JSON.parse(String(resource.contents[0].text))).toEqual(format.data);
    const created = await tool("create_style_example", { style_id: "paper-notes" }); expect(created.result.isError, JSON.stringify(created.data)).not.toBe(true);
    const plan = await tool("apply_style", { project_id: created.data.id, revision: created.data.revision, style_id: "blueprint-lines", dry_run: true });
    expect(plan.data.dryRun).toBe(true); expect(plan.data.changedClipIds).toHaveLength(5);
    expect((await tool("get_editor_project", { project_id: created.data.id })).data).toEqual(created.data);
    const cliPlan = await command(["apply-style", "blueprint-lines", "--project", String(created.data.id), "--revision", String(created.data.revision), "--dry-run"]);
    expect(cliPlan.timeline).toEqual(plan.data.timeline);
    const applied = await tool("apply_style", { project_id: created.data.id, revision: created.data.revision, style_id: "blueprint-lines" });
    expect(applied.data.timeline).toEqual(plan.data.timeline);
    const stale = await tool("apply_style", { project_id: created.data.id, revision: created.data.revision, style_id: "signal-type", dry_run: true }); expect(stale.result.isError).toBe(true);
    const installed = await command(["add", "paper-notes"]); expect(installed.files).toBeGreaterThan(15);
  });
  it("exposes valid schemas and the canonical editor guide resource", async () => {
    const tools = await client.listTools(); expect(tools.tools.find(t => t.name === "edit_editor_project")?.inputSchema.properties?.operations).toBeTruthy();
    expect(tools.tools.map(t => t.name)).toContain("apply_style");
    const resource = await client.readResource({ uri: "v4v://video-editor" }); expect(resource.contents[0].text).toContain("immutable project snapshot");
    const caps = await tool("get_editor_capabilities"); expect(caps.data.backend).toBe("local");
  });
  it("edits the same project through CLI and MCP without losing revisions", async () => {
    const project = await command(["init", "parity", "--template", "reel", "--size", "320x320"]);
    const read = await tool("get_editor_project", { project_id: project.id }); expect(read.data.revision).toBe(project.revision);
    const styled = await tool("apply_style", { project_id: project.id, revision: project.revision, style_id: "pixel-workshop" }); expect(styled.result.isError).not.toBe(true);
    const operations = path.join(directory, "operations.json"); await writeFile(operations, JSON.stringify([{ type: "update_clip", clipId: "scene-1", changes: { name: "Renamed through CLI" } }]));
    const edited = await command(["edit", "--project", project.id, "--revision", String(styled.data.revision), "--file", operations]);
    const reread = await tool("get_editor_project", { project_id: project.id }); expect(reread.data.timeline).toEqual(edited.timeline);
    const conflict = await tool("edit_editor_project", { project_id: project.id, revision: 1, operations: [{ type: "remove_clip", clipId: "scene-1" }] }); expect(conflict.result.isError).toBe(true); expect(conflict.data.error).toMatchObject({ code: "CONFLICT" });
    expect((await command(["check", "--project", project.id])).ok).toBe(true);
  });
  it("returns actual preview images and reports errors structurally", async () => {
    const project = await command(["get", "--project", "parity"]);
    const preview = await tool("preview_editor_project", { project_id: project.id, revision: project.revision, times: [1] }); expect(preview.result.isError).not.toBe(true);
    expect((preview.result.content as Array<{ type: string }>).some(c => c.type === "image")).toBe(true);
    const missing = await tool("get_editor_project", { project_id: "missing" }); expect(missing.data.error).toMatchObject({ code: "NOT_FOUND" });
  });
  it("coordinates nine roles over real stdio MCP and resumes the same run through CLI", async () => {
    const guide = await tool("get_factory_guide"); expect(guide.data.roles).toHaveLength(9);
    expect(await command(["factory", "guide"])).toEqual(guide.data);
    const resource = await client.readResource({ uri: "v4v://factory" }); expect(JSON.parse(String(resource.contents[0].text))).toEqual(guide.data);
    let run = await command(["factory", "init", "--id", "factory-mcp", "--request", "An original title film with supplied sound"]);
    const submit = async (stage: string, artifact: unknown) => { const response = await tool("submit_factory_stage", { run_id: run.id, revision: run.revision, operation_id: `submit-${stage}`, submission: { stage, artifact } }); expect(response.result.isError, JSON.stringify(response.data)).not.toBe(true); run = response.data; };
    await submit("brief", { purpose: "Original film with supplied sound", audience: "Video authors", message: "Start an idea", cta: "Create", language: "en", aspect: "1:1", duration: .5, fps: 24, styles: ["paper-notes"], audio: "supplied", maxCredits: 0 });
    await submit("sources", { sources: [], gaps: [] });
    const script = { title: "Start an idea", scenes: [{ id: "intro", purpose: "Introduce the idea", onScreen: "Start an idea", voiceover: "", claimIds: [], sourceIds: [] }] };
    await submit("script", script); await submit("facts", { claims: [], approvedScript: script });
    await submit("storyboard", { styleId: "paper-notes", scenes: [{ id: "intro", start: 0, duration: .5, visual: "Editable title", sourceIds: [], techniqueIds: [], sound: "Supplied test tone" }] });
    const project = await tool("create_editor_project", { project_id: "factory-mcp-project", timeline: { ...emptyTimeline(), version: 2, width: 320, height: 320, fps: 24, clips: [clipSchema.parse({ id: "intro", kind: "motion", trackId: "visual", start: 0, duration: .5, motion: { blockId: "title", styleId: "paper-notes", props: { title: "Start an idea" } } })] } });
    expect(project.result.isError, JSON.stringify(project.data)).not.toBe(true);
    const wave = path.join(directory, "factory-tone.wav");
    await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=997:sample_rate=48000", "-t", "0.5", "-y", wave]);
    const store = new ProjectStore(directory), added = await store.addAsset(String(project.data.id), Number(project.data.revision), wave, { id: "factory-tone" });
    const sounding = await store.update(added.project.id, added.project.revision, { ...added.project.timeline, clips: [...added.project.timeline.clips, clipSchema.parse({ id: "sound", trackId: "voice", kind: "audio", assetId: added.asset.id, start: 0, duration: .5 })] });
    await submit("assembly", { projectId: sounding.id, revision: sounding.revision, sceneClips: [{ sceneId: "intro", clipIds: ["intro"] }] });
    expect((await command(["factory", "get", "--run", String(run.id)])).run.revision).toBe(run.revision);
    const preview = await tool("prepare_factory_review", { run_id: run.id, revision: run.revision, operation_id: "preview" }); expect(preview.result.isError, JSON.stringify(preview.data)).not.toBe(true); run = preview.data;
    expect((preview.result.content as Array<{ type: string }>).some(item => item.type === "image")).toBe(true);
    const listening = await tool("preview_factory_audio", { run_id: run.id, revision: run.revision, start: 0, duration: 1 });
    expect(listening.result.isError, JSON.stringify(listening.data)).not.toBe(true);
    const audio = (listening.result.content as Array<{ type: string; data?: string; mimeType?: string }>).find(item => item.type === "audio")!;
    expect(audio.mimeType).toBe("audio/wav"); expect(Buffer.from(audio.data!, "base64").subarray(0, 4).toString()).toBe("RIFF");
    expect(listening.data.duration).toBe(.5);
    const evidence = run.evidence as { frames: { time: number }[] };
    await submit("frame-review", { reviewer: "MCP test client", inspectedTimes: evidence.frames.map(frame => frame.time), findings: [], notes: "Testing the reviewer contract with actual returned images." });
    await submit("judgement", { reviewer: "MCP test client", decision: "accept", criteria: [{ criterion: "Editable title", passed: true, evidence: "Project uses a native title clip." }], motionReviewed: true, audioReviewed: true, reviewEvidence: "Test-supplied reviewer response; this is not a human-beta acceptance.", acceptedWarnings: [] });
    let released = await tool("release_factory_run", { run_id: run.id, revision: run.revision }); expect(released.result.isError, JSON.stringify(released.data)).not.toBe(true);
    let status = released.data as { run: { revision: number }; export: { status: string } };
    for (let attempt = 0; ["queued", "rendering"].includes(status.export.status) && attempt < 5; attempt++) { await new Promise(resolve => setTimeout(resolve, 5000)); status = (await tool("get_factory_run", { run_id: run.id })).data as typeof status; }
    expect(status.export.status).toBe("completed");
    released = await tool("release_factory_run", { run_id: run.id, revision: status.run.revision }); expect(released.result.isError, JSON.stringify(released.data)).not.toBe(true); expect(released.data.run).toMatchObject({ status: "completed" });
  }, 60000);
  it("freezes a revision and keeps the detached export alive without its client", async () => {
    const store = new ProjectStore(directory);
    let project = await store.create({ ...emptyTimeline(), version: 2, width: 320, height: 180, clips: [clipSchema.parse({ id: "m", kind: "motion", trackId: "visual", start: 0, duration: 0.5, motion: { blockId: "title", props: { title: "Snapshot" } } })] }, "job-project");
    const job = await command(["export", "--project", project.id, "--revision", String(project.revision)]);
    const repeated = await startExport(store, project.id, project.revision); expect(repeated.export_id).toBe(job.export_id);
    project = await store.update(project.id, project.revision, { ...project.timeline, title: "Edited while rendering" });
    const deadline = Date.now() + 30000; let current;
    do { await new Promise(resolve => setTimeout(resolve, 500)); current = await getExport(store, job.export_id); } while (["queued", "rendering"].includes(current.status) && Date.now() < deadline);
    expect(current.status, JSON.stringify(current.error)).toBe("completed"); expect(current.revision).toBe(project.revision - 1); expect(current.report?.timelineHash).toBeTruthy();
  }, 40000);
});
