import { expect, it } from "vitest";
import { mkdtemp, mkdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { runProcess } from "../packages/local/process.js";
import { ProjectStore } from "../packages/local/project-store.js";

it("connects the folder MCP from a different cwd and edits the same explicit workspace as CLI", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "kit agent space ")), root = path.join(directory, "my films");
  const client = new Client({ name: "folder-client", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve("scripts/agent-mcp.mjs")], cwd: directory, env: { V4V_KIT_ROOT: root }, stderr: "pipe" }));
    const guide = await client.callTool({ name: "get_editor_guide", arguments: {} }); expect(guide.isError).not.toBe(true);
    const created = await client.callTool({ name: "create_editor_project", arguments: {} }); expect(created.isError).not.toBe(true);
    const project = created.structuredContent as { id: string; revision: number };
    const source = await new ProjectStore(root).get(project.id); expect(source.timeline.clips).toEqual([]);
    const cli = await runProcess(process.execPath, [path.resolve("dist/cli/index.js"), "get", "--project", project.id, "--root", root, "--json"]);
    expect(JSON.parse(cli.stdout).id).toBe(project.id);
  } finally { await client.close(); await rm(directory, { recursive: true, force: true }); }
}, 20000);

it("reports missing setup on stderr without installing packages or corrupting MCP stdout", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "kit unprepared "));
  try {
    await mkdir(path.join(directory, "scripts")); await copyFile("scripts/agent-mcp.mjs", path.join(directory, "scripts/agent-mcp.mjs"));
    await expect(runProcess(process.execPath, [path.join(directory, "scripts/agent-mcp.mjs")])).rejects.toThrow(/first-run setup/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
