import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { request } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "playwright";
import { startRemoteKit } from "../scripts/remote-server.mjs";
import { hashFile } from "../packages/local/files.js";
import { runProcess } from "../packages/local/process.js";
import { MediaUploads } from "../packages/local/uploads.js";

const publicUrl = "https://upload.example", mcpToken = "u".repeat(43), studioPassword = "p".repeat(43);
const basic = `Basic ${Buffer.from(`kit:${studioPassword}`).toString("base64")}`;
let directory: string, base: string, client: Client, kit: Awaited<ReturnType<typeof startRemoteKit>>;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF1kAAAAASUVORK5CYII=", "base64");
async function start() {
  kit = await startRemoteKit({ root: path.join(directory, "workspace"), authFile: path.join(directory, "private", "oauth.json"), publicUrl, mcpToken, studioPassword, port: 0 });
  base = `http://127.0.0.1:${kit.port}`;
  client = new Client({ name: "binary-upload-test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${mcpToken}` } } }));
}
beforeAll(async () => { directory = await mkdtemp(path.join(tmpdir(), "kit-upload-test-")); await start(); });
afterAll(async () => { await client?.close(); await kit?.close(); if (directory) await rm(directory, { recursive: true, force: true }); });
async function tool(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, JSON.stringify(result.structuredContent)).not.toBe(true);
  return result.structuredContent as Record<string, any>;
}
const url = (slot: Record<string, any>) => base + new URL(slot.upload_request.url).pathname;
const headers = (slot: Record<string, any>) => slot.upload_request.headers as Record<string, string>;
const chunk = (slot: Record<string, any>, offset: number, bytes: Uint8Array) => fetch(url(slot), { method: "PATCH", headers: { ...headers(slot), "Upload-Offset": String(offset) }, body: bytes });
const complete = (slot: Record<string, any>) => fetch(url(slot) + "/complete", { method: "POST", headers: headers(slot) });

it("transfers actual client bytes, resumes after restart, attaches once and preserves concurrent timeline edits", async () => {
  const project = await tool("create_editor_project", { title: "Original media" });
  const slot = await tool("create_upload_link", { project_id: project.id, filename: "original.png", size_bytes: png.length });
  expect(slot.max_bytes).toBe(1024 ** 3); expect(slot.chunk_bytes).toBe(8 * 1024 ** 2);
  expect((await fetch(url(slot), { method: "HEAD" })).status).toBe(403);
  expect((await fetch(url(slot), { method: "HEAD", headers: { ...headers(slot), Origin: "https://evil.example" } })).status).toBe(403);
  expect((await fetch(url(slot) + "?token=wrong", { method: "HEAD", headers: headers(slot) })).status).toBe(400);
  expect((await chunk(slot, 0, png.subarray(0, 30))).status).toBe(200);
  expect((await chunk(slot, 0, png.subarray(0, 30))).status).toBe(409);
  expect((await complete(slot)).status).toBe(409);
  await client.close(); await kit.close(); await start();
  expect((await fetch(url(slot), { method: "HEAD", headers: headers(slot) })).headers.get("Upload-Offset")).toBe("30");
  expect((await chunk(slot, 30, png.subarray(30))).status).toBe(200);
  const changed = await tool("update_editor_project", { project_id: project.id, revision: project.revision, timeline: { ...project.timeline, title: "Keep this manual edit" } });
  const finish = await complete(slot); expect(finish.status).toBe(200); const result = await finish.json();
  expect((await complete(slot)).status).toBe(200);
  const latest = await tool("get_editor_project", { project_id: project.id });
  expect(latest.revision).toBe(changed.revision + 1); expect(latest.timeline.title).toBe("Keep this manual edit"); expect(latest.media).toHaveLength(1);
  const status = await tool("get_upload", { upload_id: slot.upload_id }); expect(status.asset_id).toBe(result.asset_id);
  const downloaded = await fetch(base + new URL(status.media.url).pathname, { headers: { Authorization: basic } });
  expect(Buffer.from(await downloaded.arrayBuffer())).toEqual(png);
  if (process.platform !== "win32") expect((await stat(path.join(directory, "private", "oauth.json.uploads", slot.upload_id + ".json"))).mode & 0o777).toBe(0o600);
  const outside = await client.callTool({ name: "import_editor_media", arguments: { project_id: project.id, revision: latest.revision, path: path.join(directory, "private", "oauth.json") } });
  expect(outside.isError).toBe(true);
});

it("rejects oversized declarations, path filenames, incomplete and invalid files, and frees cancelled uploads", async () => {
  const project = await tool("create_editor_project", { title: "Invalid inputs" });
  for (const args of [{ filename: "too-big.mp4", size_bytes: 1024 ** 3 + 1 }, { filename: "../escape.mp4", size_bytes: 3 }]) {
    expect((await client.callTool({ name: "create_upload_link", arguments: { project_id: project.id, ...args } })).isError).toBe(true);
  }
  const invalid = await tool("create_upload_link", { project_id: project.id, filename: "fake.mp4", size_bytes: 3 });
  expect((await chunk(invalid, 0, Buffer.from("fake"))).status).toBe(413);
  const chunkedOverflow = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(url(invalid), { method: "PATCH", headers: { ...headers(invalid), "Upload-Offset": "0", "Transfer-Encoding": "chunked" } }, res => { res.resume(); resolve(res.statusCode); });
    req.on("error", reject); req.end("larger than declared");
  });
  expect(chunkedOverflow).toBe(413);
  expect((await fetch(url(invalid), { method: "HEAD", headers: headers(invalid) })).headers.get("Upload-Offset")).toBe("0");
  expect((await chunk(invalid, 0, Buffer.from("bad"))).status).toBe(200);
  expect((await complete(invalid)).status).toBe(422);
  await tool("cancel_upload", { upload_id: invalid.upload_id });
  await expect(stat(path.join(directory, "private", "oauth.json.uploads", invalid.upload_id + ".data"))).rejects.toThrow();
  const hash = await tool("create_upload_link", { project_id: project.id, filename: "hash.png", size_bytes: png.length, sha256: "0".repeat(64) });
  await chunk(hash, 0, png); expect((await complete(hash)).status).toBe(422); await tool("cancel_upload", { upload_id: hash.upload_id });
  expect((await tool("get_editor_project", { project_id: project.id })).media).toHaveLength(0);
});

it("uploads from the browser fallback without a Studio or MCP password", async () => {
  const project = await tool("create_editor_project", { title: "Browser attachment" });
  const slot = await tool("create_upload_link", { project_id: project.id, filename: "browser.png", size_bytes: png.length });
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const context = await browser.newContext();
    await context.route(publicUrl + "/**", async route => {
      const req = route.request(), target = new URL(req.url());
      const response = await context.request.fetch(base + target.pathname + target.search, { method: req.method(), headers: req.headers(), data: req.postDataBuffer() || undefined, maxRedirects: 0 });
      await route.fulfill({ response });
    });
    const page = await context.newPage(), errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(slot.upload_url); expect(page.url()).not.toContain("#");
    await page.locator("input[type=file]").setInputFiles({ name: "browser.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Завантажити / продовжити" }).click();
    await expect.poll(() => page.getByRole("status").innerText(), { timeout: 30000 }).toContain("Готово.");
    expect(errors).toEqual([]); expect((await tool("get_upload", { upload_id: slot.upload_id })).status).toBe("completed");
  } finally { await browser.close(); }
});

it("binds capabilities to their MCP grant, expires slots and recovers uncommitted bytes", async () => {
  const project = await tool("create_editor_project", { title: "Grant and expiry" });
  const privateDir = path.join(directory, "capability-test"); let enabled = true;
  const uploads = new MediaUploads(kit.store, privateDir, publicUrl, async owner => enabled && owner === "grant-a"); await uploads.init();
  const slot = await uploads.create("grant-a", { project_id: project.id, filename: "source.png", size_bytes: png.length });
  await expect(uploads.get(slot.upload_id, { owner: "grant-b" })).rejects.toThrow("access denied");
  enabled = false; await expect(uploads.get(slot.upload_id, { token: slot.upload_request.headers["x-upload-token"] })).rejects.toThrow("revoked");
  enabled = true;
  const recordFile = path.join(privateDir, slot.upload_id + ".json"), record = JSON.parse(await readFile(recordFile, "utf8"));
  record.expiresAt = Date.now() - 1; await writeFile(recordFile, JSON.stringify(record));
  await expect(uploads.get(slot.upload_id, { owner: "grant-a" })).rejects.toThrow("expired");
  await uploads.cleanup(); await expect(stat(path.join(privateDir, slot.upload_id + ".data"))).rejects.toThrow();
  // A connection ending mid-chunk must not advance the durable offset.
  const interrupted = await tool("create_upload_link", { project_id: project.id, filename: "interrupted.png", size_bytes: png.length });
  const file = path.join(directory, "private", "oauth.json.uploads", interrupted.upload_id + ".data");
  await writeFile(file, Buffer.from("uncommitted bytes from an interrupted request"));
  expect((await fetch(url(interrupted), { method: "HEAD", headers: headers(interrupted) })).headers.get("Upload-Offset")).toBe("0");
  expect((await chunk(interrupted, 0, png)).status).toBe(200); expect((await complete(interrupted)).status).toBe(200);
});

it("streams an actual 1 GiB MP4 through HTTP chunks and verifies the exact original without a whole-file Buffer", async () => {
  const source = path.join(directory, "client-only.mp4");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=128x128:r=24:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", source], { timeout: 20000 });
  const before = (await stat(source)).size, total = 1024 ** 3, handle = await open(source, "r+");
  const padding = Buffer.alloc(8); padding.writeUInt32BE(total - before, 0); padding.write("free", 4);
  await handle.write(padding, 0, 8, before); await handle.truncate(total); await handle.close();
  const digest = await hashFile(source), project = await tool("create_editor_project", { title: "One GiB client video" });
  const slot = await tool("create_upload_link", { project_id: project.id, filename: "podcast.mp4", size_bytes: total, sha256: digest });
  const input = await open(source, "r"), buffer = Buffer.alloc(8 * 1024 ** 2);
  const initial = process.memoryUsage().arrayBuffers; let peak = initial;
  try {
    for (let offset = 0; offset < total; offset += buffer.length) {
      const { bytesRead } = await input.read(buffer, 0, buffer.length, offset); expect(bytesRead).toBe(buffer.length);
      const response = await chunk(slot, offset, buffer); expect(response.status).toBe(200); await response.arrayBuffer();
      peak = Math.max(peak, process.memoryUsage().arrayBuffers);
    }
  } finally { await input.close(); }
  const result = await complete(slot); expect(result.status).toBe(200); const completeResult = await result.json();
  expect(completeResult.media.bytes).toBe(total); expect(completeResult.media.sha256).toBe(digest); expect(completeResult.media.kind).toBe("video");
  const saved = await kit.store.get(project.id); expect(await hashFile(await kit.store.assetPath(saved, completeResult.asset_id, true))).toBe(digest);
  expect(peak - initial).toBeLessThan(384 * 1024 ** 2);
  console.log(JSON.stringify({ transferredBytes: total, chunkBytes: buffer.length, peakExtraArrayBufferBytes: peak - initial, sha256Verified: true }));
}, 300000);
