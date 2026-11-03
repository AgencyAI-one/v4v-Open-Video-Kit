import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CloudAttempts, V4VCloudClient, getCloudGuide, type ShotSubmission } from "../packages/cloud/index.js";
import { registerCloudTools } from "../packages/cloud/mcp.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { hashBytes } from "../packages/local/files.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { runProcess } from "../packages/local/process.js";
import { openFrameSession } from "../packages/local/render-host.js";

const budgetId = "budget_169000000000000000000001", taskId = "task_169000000000000000000002", fileId = "169000000000000000000003", key = "test-only-cloud-credential";
let directory: string, server: Server, origin: string, client: V4VCloudClient, store: ProjectStore, attempts: CloudAttempts, image: Buffer;
let paidCalls = 0, taskReads = 0, dropFirstResponse = false, submitted = new Map<string, string>(), terminal: "completed" | "failed" = "completed", onSubmit: (() => Promise<void>) | undefined, media: Buffer, mediaType: "image" | "video", mediaAuthorization: string | undefined;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-cloud-test-"));
  image = await readFile("library/styles/paper-notes/assets/illustration.png");
  server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost");
    if (url.pathname === "/media") { mediaAuthorization = req.headers.authorization; res.writeHead(200, { "Content-Type": mediaType === "image" ? "image/png" : "video/mp4", "Content-Length": media.length }); res.end(media); return; }
    if (req.headers.authorization !== `Bearer ${key}`) { res.writeHead(401); res.end('{}'); return; }
    const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const raw = Buffer.concat(chunks).toString(), body = raw ? JSON.parse(raw) : {};
    const respond = (data: unknown, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
    const task = { task_id: taskId, project_id: "169000000000000000000004", budget_id: budgetId, max_credits: 10, hard_credit_ceiling: true, credits_reserved: 10 };
    if (url.pathname === "/api/v1/generation/quote") return respond({ source: body.source, credits_estimated: 10, credits_reserved: 0, generates: false, budget_supported: true, quote_token: "test-quote", expires_at: new Date(Date.now() + 300000).toISOString() });
    if (url.pathname === "/api/v1/models") return respond({ models: [{ id: "video.fixture", type: "video", enabled: true }] });
    if (url.pathname === "/api/v1/balance") return respond({ credits: 100 });
    if (url.pathname.startsWith("/api/v1/generation/budgets")) return respond({ budget_id: budgetId, name: "Approved", max_credits: 20, credits_committed: paidCalls * 10, credits_used: 0, credits_available: 20 - paidCalls * 10, closed: url.pathname.endsWith("/close") });
    if (url.pathname === "/api/v1/lab") {
      const id = req.headers["idempotency-key"] as string;
      if (submitted.has(id) && submitted.get(id) !== raw) return respond({ error: { code: "IDEMPOTENCY_CONFLICT", message: "Changed request" } }, 409);
      if (!submitted.has(id)) { submitted.set(id, raw); paidCalls++; }
      await onSubmit?.();
      if (dropFirstResponse) { dropFirstResponse = false; req.socket.destroy(); return; }
      return respond({ ...task, status: "queued" }, 202);
    }
    if (url.pathname === `/api/v1/tasks/${taskId}`) { taskReads++; return respond({ ...task, status: terminal, credits_used: terminal === "completed" ? 8 : 0, ...(terminal === "completed" ? { results: [{ file_id: fileId, type: mediaType, url: `${origin}/media?sig=temporary-secret`, size: media.length }] } : { error: { code: "PROVIDER_FAILED", message: "Controlled failure" } }) }); }
    return respond({ error: { code: "NOT_FOUND", message: "Fixture endpoint missing" } }, 404);
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  client = new V4VCloudClient({ apiKey: key, baseUrl: origin, allowLoopback: true });
});
beforeEach(async () => {
  paidCalls = 0; taskReads = 0; dropFirstResponse = false; submitted = new Map(); terminal = "completed"; onSubmit = undefined; media = image; mediaType = "image"; mediaAuthorization = undefined;
  store = await new ProjectStore(await mkdtemp(path.join(directory, "workspace-"))).init(); attempts = new CloudAttempts(store, client);
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(directory, { recursive: true, force: true }); });
async function fixture(id = "one-shot", duration = 2): Promise<ShotSubmission> {
  const project = await store.create({ ...emptyTimeline(), version: 2, width: 320, height: 180, clips: [clipSchema.parse({ id: "shot", trackId: "visual", kind: "shot", start: 0, duration, shot: { prompt: "An original workshop scene", model: "video.fixture" } })] });
  const request = { source: "lab" as const, model: "video.fixture", input: { prompt: "An original workshop scene" } }, quote = await client.quote(request);
  return { project_id: project.id, revision: project.revision, clip_id: "shot", operation_id: id, request, budget_id: budgetId, max_credits: 10, quote_token: quote.quote_token! };
}

describe("optional Cloud with durable, bounded media attempts", () => {
  it("keeps discovery and quote separate from paid submission and rejects unsafe configuration", async () => {
    expect(() => new V4VCloudClient({ apiKey: key, baseUrl: "http://example.com" })).toThrow(/HTTPS/);
    expect(() => new V4VCloudClient({ apiKey: key, baseUrl: "https://user:password@example.com" })).toThrow();
    expect(() => new V4VCloudClient({ apiKey: "" })).toThrow(/V4V_API_KEY/);
    expect(JSON.stringify(client)).not.toContain(key);
    expect(await client.models()).toMatchObject({ models: [{ id: "video.fixture" }] }); expect(await client.balance()).toEqual({ credits: 100 });
    await fixture(); expect(await client.createBudget("Approved", 20, "budget-one")).toMatchObject({ max_credits: 20 });
    expect(await client.budget(budgetId)).toMatchObject({ credits_committed: 0 }); expect(paidCalls).toBe(0);
    await expect(client.download({ file_id: fileId, type: "image", url: "http://169.254.169.254/latest/meta-data" })).rejects.toThrow(/HTTPS/);
    await expect(client.download({ file_id: fileId, type: "image", url: "https://127.0.0.1/private" })).rejects.toThrow(/Internal/);
  });
  it("recovers a lost paid response using one exact key, then imports real editable source bytes", async () => {
    const input = await fixture(); dropFirstResponse = true;
    await expect(attempts.submit(input)).rejects.toThrow(/same operation/);
    expect(paidCalls).toBe(1); expect((await attempts.get(input.operation_id, false)).status).toBe("submitting");
    await expect(attempts.submit({ ...input, operation_id: "unsafe-replacement" })).rejects.toMatchObject({ code: "CONFLICT" }); expect(paidCalls).toBe(1);
    await expect(attempts.submit({ ...input, max_credits: 11 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await new CloudAttempts(store, client).submit(input)).toMatchObject({ taskId, timelineApplied: true, status: "queued" });
    expect(paidCalls).toBe(1);
    let project = await store.get(input.project_id); expect(project.timeline.clips[0].shot?.taskId).toBe(taskId);
    const resolved = await attempts.resolve(input.operation_id, project.revision); project = await store.get(input.project_id);
    expect(resolved.project.timeline.clips[0].shot).toMatchObject({ status: "completed", resultAssetId: `cloud-${fileId}` });
    expect(project.assets[0].sha256).toBe(hashBytes(image)); expect(mediaAuthorization).toBeUndefined();
    const again = await attempts.resolve(input.operation_id, project.revision); expect(again.project.revision).toBe(project.revision);
    const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try { expect((await session.frame(.7)).length).toBeGreaterThan(2000); } finally { await session.close(); }
    const archive = await exportProjectArchive(store, project.id, project.revision), reopened = await importProjectArchive(store, archive);
    expect(reopened.assets[0].sha256).toBe(hashBytes(image));
    const receipt = await readFile(path.join(store.root, `cloud/attempts/${input.operation_id}.json`), "utf8");
    expect(receipt).not.toContain(key); expect(receipt).not.toContain("temporary-secret"); expect(JSON.stringify(reopened)).not.toContain("quote_token");
    expect(paidCalls).toBe(1);
  }, 30000);
  it("preserves concurrent local edits and resolves the confirmed task at the new revision", async () => {
    const input = await fixture("concurrent");
    onSubmit = async () => { const p = await store.get(input.project_id); await store.update(p.id, p.revision, { ...p.timeline, title: "Edited while generation submits" }); };
    const accepted = await attempts.submit(input); expect(accepted).toMatchObject({ timelineApplied: false, taskId });
    await expect(attempts.resolve(input.operation_id, input.revision)).rejects.toMatchObject({ code: "CONFLICT" });
    const current = await store.get(input.project_id), resolved = await attempts.resolve(input.operation_id, current.revision);
    expect(resolved.project.timeline.title).toBe("Edited while generation submits"); expect(resolved.project.timeline.clips[0].duration).toBe(2); expect(paidCalls).toBe(1);
  });
  it("admits only one concurrent local operation for the same shot", async () => {
    const input = await fixture("race-one"), other = { ...input, operation_id: "race-two" };
    const results = await Promise.allSettled([attempts.submit(input), new CloudAttempts(store, client).submit(other)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(r => r.status === "rejected")).toHaveLength(1); expect(paidCalls).toBe(1);
  });
  it("throttles status reads, preserves failures and never submits an automatic replacement", async () => {
    const input = await fixture("failed"); await attempts.submit(input); terminal = "failed";
    expect(await attempts.get(input.operation_id)).toMatchObject({ status: "failed", creditsUsed: 0 });
    expect((await store.get(input.project_id)).timeline.clips[0].shot?.status).toBe("failed");
    expect(await attempts.get(input.operation_id)).toMatchObject({ status: "failed" }); expect(taskReads).toBe(1);
    const project = await store.get(input.project_id);
    await expect(attempts.resolve(input.operation_id, project.revision)).rejects.toThrow(/failed/);
    expect(paidCalls).toBe(1); expect((await store.get(project.id)).assets).toHaveLength(0);
    const otherOrigin = new V4VCloudClient({ apiKey: key, baseUrl: "https://different.example" });
    await expect(new CloudAttempts(store, otherOrigin).get(input.operation_id, false)).rejects.toMatchObject({ code: "CONFLICT" });
  }, 15000);
  it("rejects too-short footage without retiming or discarding its actual downloaded file", async () => {
    const source = path.join(directory, "short.mp4");
    await runProcess("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=navy:s=320x180:r=30:d=0.5", "-c:v", "libx264", "-pix_fmt", "yuv420p", source]);
    media = await readFile(source); mediaType = "video";
    const input = await fixture("short", 2); await attempts.submit(input); const current = await store.get(input.project_id);
    await expect(attempts.resolve(input.operation_id, current.revision)).rejects.toThrow(/shorter/);
    expect((await stat(path.join(store.root, `cloud/results/${fileId}`))).size).toBe(media.length);
    expect((await store.get(current.id)).revision).toBe(current.revision); expect(paidCalls).toBe(1);
  });
  it("exposes the same Cloud guide, quote and shot operations through real MCP transport", async () => {
    const mcp = new McpServer({ name: "cloud-test", version: "1" }), connected = new Client({ name: "test", version: "1" });
    registerCloudTools(mcp, store, () => client); const [a, b] = InMemoryTransport.createLinkedPair(); await mcp.connect(a); await connected.connect(b);
    try {
      expect((await connected.callTool({ name: "get_cloud_guide", arguments: {} })).structuredContent).toEqual(getCloudGuide());
      const input = await fixture("mcp");
      expect((await connected.callTool({ name: "generate_shot", arguments: input })).structuredContent).toMatchObject({ taskId, status: "queued" });
      expect((await connected.listTools()).tools.find(t => t.name === "generate_shot")?.annotations?.destructiveHint).toBe(true);
      expect((await connected.callTool({ name: "generate_shot", arguments: input })).structuredContent).toMatchObject({ taskId }); expect(paidCalls).toBe(1);
      expect((await connected.callTool({ name: "get_shot_generation", arguments: { operation_id: "mcp" } })).structuredContent).toMatchObject({ status: "completed" });
    } finally { await connected.close(); await mcp.close(); }
  });
});
