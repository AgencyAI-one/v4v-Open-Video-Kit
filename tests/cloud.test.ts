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
import { startStudio } from "../packages/local/studio-server.js";
import { chromium } from "playwright";

const budgetId = "budget_169000000000000000000001", taskId = "task_169000000000000000000002", fileId = "169000000000000000000003", key = "test-only-cloud-credential";
let directory: string, server: Server, origin: string, client: V4VCloudClient, store: ProjectStore, attempts: CloudAttempts, image: Buffer;
let budgetClosed = false, quoteCalls = 0, lastQuote: unknown, paidCalls = 0, taskReads = 0, dropFirstResponse = false, submitted = new Map<string, string>(), terminal: "completed" | "failed" = "completed", onSubmit: (() => Promise<void>) | undefined, media: Buffer, mediaType: "image" | "video", mediaAuthorization: string | undefined;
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
    if (url.pathname === "/api/v1/generation/quote") { quoteCalls++; lastQuote = body; return respond({ source: body.source, credits_estimated: 10, credits_reserved: 0, generates: false, budget_supported: true, quote_token: "test-quote", expires_at: new Date(Date.now() + 300000).toISOString() }); }
    if (url.pathname === "/api/v1/models") return respond({ models: [{ id: "video.fixture", name: "Fixture scene", type: "video", enabled: true, input_schema: { prompt: { type: "string", required: true } }, parameters_schema: { references: { type: "array" }, duration: { type: "number", default: 2, minimum: 1, maximum: 10 } } }] });
    if (url.pathname === "/api/v1/balance") return respond({ credits: 100 });
    if (url.pathname.startsWith("/api/v1/generation/budgets")) { if (url.pathname.endsWith("/close")) budgetClosed = true; return respond({ budget_id: budgetId, name: "Approved", max_credits: 20, credits_committed: paidCalls * 10, credits_used: 0, credits_available: 20 - paidCalls * 10, closed: budgetClosed }); }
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
  budgetClosed = false; quoteCalls = 0; lastQuote = undefined; paidCalls = 0; taskReads = 0; dropFirstResponse = false; submitted = new Map(); terminal = "completed"; onSubmit = undefined; media = image; mediaType = "image"; mediaAuthorization = undefined;
  store = await new ProjectStore(await mkdtemp(path.join(directory, "workspace-"))).init(); attempts = new CloudAttempts(store, client);
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(directory, { recursive: true, force: true }); });
async function fixture(id = "one-shot", duration = 2): Promise<ShotSubmission> {
  const project = await store.create({ ...emptyTimeline(), version: 2, width: 320, height: 180, clips: [clipSchema.parse({ id: "shot", trackId: "visual", kind: "shot", start: 0, duration, shot: { prompt: "An original workshop scene", model: "video.fixture" } })] });
  const request = { source: "lab" as const, model: "video.fixture", input: { prompt: "An original workshop scene" } }, quote = await client.quote(request);
  return { project_id: project.id, revision: project.revision, clip_id: "shot", operation_id: id, request, budget_id: budgetId, max_credits: 10, quote_token: quote.quote_token! };
}

describe("optional Cloud with durable, bounded media attempts", () => {
  it("stores a new budget under the saved project and explicitly prepares a failed queued take without charging", async () => {
    const studio = await startStudio(store.root, { port: 0, cloudClient: client });
    const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.goto(`${studio.url}/video-editor`); await page.getByRole("button", { name: "Generate", exact: true }).click();
      await page.getByText("Generation budget", { exact: true }).click();
      const budgetButton = page.getByRole("button", { name: "Set credit ceiling · no charge", exact: true });
      expect(await budgetButton.isDisabled()).toBe(true);
      await page.getByRole("button", { name: "Add a planned shot", exact: true }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get("project")).toBeTruthy();
      const projectId = new URL(page.url()).searchParams.get("project")!;
      await page.getByText("Generation budget", { exact: true }).click();
      await expect.poll(() => budgetButton.isEnabled()).toBe(true); await budgetButton.click();
      await page.getByText(/Approved: 0 used/).waitFor();
      const storage = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("cloud:")));
      expect(storage.some(key => key.endsWith(`:${projectId}:budget`))).toBe(true); expect(storage.some(key => key.includes(":new:"))).toBe(false); expect(paidCalls).toBe(0);
      const input = await fixture("failed-queued-ui"), receipt = await attempts.submit(input);
      await page.route("**/api/kit/cloud/shots?*", route => route.fulfill({ json: { attempts: [{ ...receipt, status: "failed", creditsUsed: 0, error: { message: "Controlled failure" } }] } }));
      await page.goto(`${studio.url}/video-editor?project=${input.project_id}`); await page.getByRole("button", { name: "Generate", exact: true }).click();
      await page.getByText(/Take: failed/).waitFor();
      expect((await store.get(input.project_id)).timeline.clips[0].shot!.status).toBe("queued");
      await page.getByRole("button", { name: "Save scene and estimate · no charge", exact: true }).click();
      await page.getByText(/Estimated 10 credits/).waitFor();
      expect((await store.get(input.project_id)).timeline.clips[0].shot).toMatchObject({ status: "failed" });
      expect((await store.get(input.project_id)).timeline.clips[0].shot!.taskId).toBeUndefined(); expect(paidCalls).toBe(1);
    } finally { await browser.close(); await studio.close(); }
  }, 60000);
  it("reviews a price in Studio, recovers a lost paid acknowledgement after reload and attaches the real result", async () => {
    const input = await fixture("browser-receipt"), studio = await startStudio(store.root, { port: 0, cloudClient: client });
    const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${studio.url}/video-editor?project=${input.project_id}`);
      await page.getByRole("button", { name: "Generate", exact: true }).click();
      try { await page.getByLabel("Cloud model", { exact: true }).waitFor({ timeout: 10000 }); }
      catch (error) { if (process.env.TEST_CLOUD_STUDIO_SCREENSHOT) await page.screenshot({ path: `${process.env.TEST_CLOUD_STUDIO_SCREENSHOT}.failure.png` }); throw new Error(`${String(error)}\n${await page.locator("body").innerText()}\n${errors.join("\n")}`); }
      await page.getByLabel("Cloud model", { exact: true }).selectOption("video.fixture");
      await page.getByLabel("Scene prompt", { exact: true }).fill("An original blue workshop illustration");
      await page.getByText("Model settings and references", { exact: true }).click();
      await page.getByText("References · advanced references", { exact: true }).click();
      await page.getByLabel("References JSON", { exact: true }).fill("[invalid-json");
      const beforeQuote = quoteCalls;
      await page.getByRole("button", { name: "Save scene and estimate · no charge", exact: true }).click();
      expect(await page.getByLabel("References JSON", { exact: true }).evaluate((element: HTMLTextAreaElement) => element.validity.valid)).toBe(false);
      expect(quoteCalls).toBe(beforeQuote); expect(paidCalls).toBe(0);
      await page.getByLabel("References JSON", { exact: true }).fill('[{"description":"original reference"}]');
      await page.getByRole("button", { name: "Save scene and estimate · no charge", exact: true }).click();
      await page.getByText(/Estimated 10 credits/).waitFor(); expect(paidCalls).toBe(0);
      expect(lastQuote).toMatchObject({ input: { prompt: "An original blue workshop illustration" }, parameters: { duration: 2, references: [{ description: "original reference" }] } });
      await page.getByLabel("Total credit ceiling", { exact: true }).fill("20");
      await page.getByRole("button", { name: "Set credit ceiling · no charge", exact: true }).click();
      const generate = page.getByRole("button", { name: "Generate · up to 10 credits", exact: true });
      await expect.poll(() => generate.isEnabled()).toBe(true); expect(paidCalls).toBe(0);
      dropFirstResponse = true; await generate.click();
      const recovery = page.getByRole("button", { name: "Recover take · ceiling 10 credits", exact: true });
      await recovery.waitFor(); await expect.poll(() => recovery.isEnabled()).toBe(true); expect(paidCalls).toBe(1);
      await page.reload(); await page.getByRole("button", { name: "Generate", exact: true }).click();
      await page.getByRole("button", { name: "Recover take · ceiling 10 credits", exact: true }).click();
      await expect.poll(async () => (await attempts.forProject(input.project_id))[0]?.status, { timeout: 10000 }).not.toBe("submitting");
      await page.getByRole("button", { name: "Use image 1 in this scene", exact: true }).waitFor({ timeout: 15000 });
      await page.getByRole("button", { name: "Use image 1 in this scene", exact: true }).click();
      await page.getByText("This take is attached to the saved scene.", { exact: true }).waitFor({ timeout: 15000 });
      const saved = await store.get(input.project_id);
      expect(saved.timeline.clips[0].shot).toMatchObject({ prompt: "An original blue workshop illustration", status: "completed", resultAssetId: `cloud-${fileId}` });
      expect(saved.assets[0].sha256).toBe(hashBytes(image)); expect(paidCalls).toBe(1);
      await page.getByText("Generation budget", { exact: true }).click();
      await page.getByRole("button", { name: "Close to new charges", exact: true }).click();
      await page.getByText(/Approved: .*Closed\./).waitFor();
      if (process.env.TEST_CLOUD_STUDIO_SCREENSHOT) await page.screenshot({ path: process.env.TEST_CLOUD_STUDIO_SCREENSHOT });
      expect(errors).toEqual([]);
      await page.getByRole("button", { name: "Add a planned shot", exact: true }).click();
      await expect.poll(async () => (await store.get(input.project_id)).timeline.clips.length).toBe(2);
      expect(paidCalls).toBe(1);
    } finally { await browser.close(); await studio.close(); }
  }, 90000);
  it("serves Cloud controls behind Studio session and Origin checks and recovers exact paid intent", async () => {
    const input = await fixture("studio-receipt"), studio = await startStudio(store.root, { port: 0, cloudClient: client });
    try {
      expect((await fetch(`${studio.url}/api/kit/cloud/balance`)).status).toBe(403);
      const page = await fetch(studio.url), cookie = page.headers.get("set-cookie")!.split(";")[0];
      const call = async (route: string, body?: unknown, withOrigin = true) => {
        const response = await fetch(`${studio.url}/api/kit/${route}`, { method: body === undefined ? "GET" : "POST", headers: { Cookie: cookie, ...(withOrigin ? { Origin: studio.url } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
      };
      expect((await call("config")).body.cloud).toEqual({ configured: true });
      expect((await call("cloud/models")).body).toMatchObject({ models: [{ id: "video.fixture" }] });
      expect((await call("cloud/balance")).body).toEqual({ credits: 100 });
      expect((await call("cloud/quote", input.request)).body).toMatchObject({ generates: false, credits_estimated: 10 });
      expect((await call("cloud/budgets", { name: "Approved test", max_credits: 20, operation_id: "studio-budget" })).body).toMatchObject({ budget_id: budgetId });
      expect((await call("cloud/shots", input, false)).status).toBe(403); expect(paidCalls).toBe(0);
      dropFirstResponse = true;
      expect((await call("cloud/shots", input)).status).toBe(422);
      const recovered = await call(`cloud/shots?project=${input.project_id}`);
      expect(recovered.body.attempts).toMatchObject([{ operationId: input.operation_id, status: "submitting" }]);
      expect(JSON.stringify(recovered.body)).not.toContain(key); expect(JSON.stringify(recovered.body)).not.toContain("quote_token");
      expect((await call(`cloud/shots/${input.operation_id}/retry`, {})).body).toMatchObject({ taskId, status: "queued" });
      expect(paidCalls).toBe(1);
      const saved = await studio.store.get(input.project_id);
      const resolved = await call(`cloud/shots/${input.operation_id}/resolve`, { revision: saved.revision });
      expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
      expect(resolved.body.project.timeline.clips[0].shot.status).toBe("completed");
      expect(resolved.body.project.media[0].url).toMatch(/^\/api\/assets\//);
      expect((await call(`cloud/shots?project=${input.project_id}`)).body.attempts[0].resolved.assetId).toBe(`cloud-${fileId}`);
      expect((await call(`cloud/budgets/${budgetId}/close`, {})).body.closed).toBe(true);
      expect(paidCalls).toBe(1);
    } finally { await studio.close(); }
  }, 30000);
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
