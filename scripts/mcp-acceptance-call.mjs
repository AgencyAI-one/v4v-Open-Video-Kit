// A real stdio MCP client for agent-led acceptance. It contains no storyboard or
// review decisions. The caller supplies one tool request, inspects its evidence,
// then chooses the next request. Each call reconnects to the durable workspace.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";

const [rootArg, tool, inputFile] = process.argv.slice(2);
if (!rootArg || !tool) throw new Error("Usage: node scripts/mcp-acceptance-call.mjs WORKSPACE TOOL [INPUT.json]; TOOL may be list-tools.");
const root = path.resolve(rootArg), logs = path.join(root, "acceptance-log");
await mkdir(logs, { recursive: true });
const args = inputFile ? JSON.parse(await readFile(inputFile, "utf8")) : {};
const env = Object.fromEntries(["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "WINDIR", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL", "V4V_CAPTURE_UID", "V4V_CAPTURE_GID", "V4V_CAPTURE_NODE", "V4V_CAPTURE_CHROMIUM", "V4V_SPEECH_PYTHON", "V4V_FFMPEG", "V4V_FFPROBE"].filter(k => process.env[k]).map(k => [k, process.env[k]]));
const client = new Client({ name: "v4v-agent-acceptance", version: "1.0.0" });
const transport = new StdioClientTransport({ command: process.execPath, args: [path.resolve("dist/cli/index.js"), "mcp", "--root", root], env, stderr: "pipe" });
let stderr = "";
const callId = `${Date.now()}-${tool}-${randomUUID().slice(0, 8)}`, startedAt = new Date().toISOString();
try {
  await client.connect(transport);
  transport.stderr?.on("data", bytes => { stderr = (stderr + bytes).slice(-8000); });
  const response = tool === "list-tools" ? await client.listTools() : await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 240000 });
  const media = [];
  for (const [index, item] of (response.content || []).entries()) {
    if (item.type !== "image" && item.type !== "audio") continue;
    const suffix = item.mimeType === "image/png" ? "png" : item.mimeType === "image/jpeg" ? "jpg" : item.mimeType === "audio/wav" ? "wav" : "bin";
    const file = `${callId}-${index}.${suffix}`, bytes = Buffer.from(item.data, "base64");
    await writeFile(path.join(logs, file), bytes);
    media.push({ file, mimeType: item.mimeType, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  const data = response.structuredContent || (tool === "list-tools" ? response : response.content?.filter(x => x.type === "text").map(x => x.text));
  const record = { callId, startedAt, completedAt: new Date().toISOString(), server: client.getServerVersion(), tool, arguments: args, isError: response.isError === true, data, media, ...(stderr ? { stderr } : {}) };
  const encoded = JSON.stringify(record, null, 2) + "\n", resultFile = path.join(logs, `${callId}.json`);
  await writeFile(resultFile, encoded);
  await appendFile(path.join(logs, "journal.jsonl"), JSON.stringify({ callId, tool, isError: record.isError, file: path.basename(resultFile), sha256: createHash("sha256").update(encoded).digest("hex") }) + "\n");
  console.log(JSON.stringify({ resultFile, isError: record.isError, media, data: tool === "list-tools" ? { tools: response.tools.map(t => t.name) } : data }));
  if (record.isError) process.exitCode = 2;
} finally { await client.close(); }
