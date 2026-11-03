import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { runProcess } from "../packages/local/process.js";
import { getExport, startExport } from "../packages/local/jobs.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";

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
