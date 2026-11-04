import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { request } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startRemoteKit } from "../scripts/remote-server.mjs";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { chromium } from "playwright";

const publicUrl = "https://kit.example", mcpToken = "m".repeat(43), studioPassword = "s".repeat(43);
const basic = `Basic ${Buffer.from(`kit:${studioPassword}`).toString("base64")}`;
let root: string, base: string, kit: Awaited<ReturnType<typeof startRemoteKit>>;
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "kit-remote-"));
  kit = await startRemoteKit({ root: path.join(root, "workspace"), authFile: path.join(root, "auth.json"), publicUrl, mcpToken, studioPassword, port: 0 });
  base = `http://127.0.0.1:${kit.port}`;
});
afterAll(async () => { await kit?.close(); if (root) await rm(root, { recursive: true, force: true }); });

it("requires separate credentials, checks Host/Origin and never treats a query secret as authentication", async () => {
  for (const route of ["/", "/studio.js", "/api/video-editor", "/mcp"]) expect((await fetch(base + route)).status).toBe(401);
  expect((await fetch(base + "/mcp?token=" + mcpToken)).status).toBe(400);
  expect((await fetch(base + "/mcp", { method: "POST", headers: { Authorization: basic } })).status).toBe(401);
  expect((await fetch(base + "/", { headers: { Authorization: `Bearer ${mcpToken}` } })).status).toBe(401);
  const wrongHost = await new Promise(resolve => { const req = request(base + "/", { headers: { Authorization: basic, Host: "evil.example" } }, res => { res.resume(); resolve(res.statusCode); }); req.on("error", error => { throw error; }); req.end(); });
  expect(wrongHost).toBe(403);
  expect((await fetch(base + "/mcp", { method: "POST", headers: { Authorization: `Bearer ${mcpToken}`, Origin: "https://evil.example" } })).status).toBe(403);
  expect((await fetch(base + "/mcp", { headers: { Authorization: `Bearer ${mcpToken}` } })).status).toBe(405);
  const headers = { Authorization: basic, "Content-Type": "application/json" };
  for (const origin of [undefined, "https://evil.example", "null"]) {
    const response = await fetch(base + "/api/video-editor", { method: "POST", headers: { ...headers, ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify({ timeline: emptyTimeline() }) });
    expect(response.status).toBe(403);
  }
  expect(await kit.store.list()).toEqual([]);
});

it("rejects invalid or oversized MCP bodies and remains available", async () => {
  const headers = { Authorization: `Bearer ${mcpToken}`, "Content-Type": "application/json" };
  expect((await fetch(base + "/mcp", { method: "POST", headers, body: "{" })).status).toBe(400);
  expect((await fetch(base + "/mcp", { method: "POST", headers, body: " ".repeat(8 * 1024 ** 2 + 1) })).status).toBe(413);
  expect((await fetch(base + "/", { headers: { Authorization: basic } })).status).toBe(200);
});

it("shares revisions between actual remote MCP and authenticated Studio, and renders the browser UI", async () => {
  const client = new Client({ name: "remote-acceptance", version: "1" });
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${mcpToken}` } } }));
    const tools = await client.listTools(); expect(tools.tools.some(tool => tool.name === "get_remote_export")).toBe(true);
    const guide = await client.callTool({ name: "get_remote_workspace", arguments: {} }); expect(guide.isError).not.toBe(true);
    expect(guide.structuredContent?.editorUrl).toBe(publicUrl + "/video-editor");
    const result = await client.callTool({ name: "create_editor_project", arguments: { title: "Remote own film" } });
    expect(result.isError).not.toBe(true);
    const project = result.structuredContent as { id: string; revision: number; timeline: ReturnType<typeof emptyTimeline> };
    expect(project.timeline.clips).toEqual([]);
    const response = await fetch(`${base}/api/video-editor/${project.id}`, { headers: { Authorization: basic } });
    expect(response.status).toBe(200); expect((await response.json()).id).toBe(project.id);
    const updated = await fetch(`${base}/api/video-editor/${project.id}`, { method: "PUT", headers: { Authorization: basic, Origin: publicUrl, "Content-Type": "application/json" }, body: JSON.stringify({ revision: project.revision, timeline: { ...project.timeline, title: "Browser edit" } }) });
    expect(updated.status).toBe(200);
    const latest = await client.callTool({ name: "get_editor_project", arguments: { project_id: project.id } });
    expect((latest.structuredContent?.timeline as { title: string }).title).toBe("Browser edit");
    const conflict = await client.callTool({ name: "update_editor_project", arguments: { project_id: project.id, revision: project.revision, timeline: project.timeline } }); expect(conflict.isError).toBe(true);
    const context = await browser.newContext({ httpCredentials: { username: "kit", password: studioPassword } });
    const page = await context.newPage();
    await page.goto(`${base}/video-editor?project=${project.id}`);
    await expect.poll(() => page.getByRole("button", { name: "Design", exact: true }).count()).toBe(1);
    expect((await page.request.get(`${base}/api/video-editor?scope=all`)).status()).toBe(200);
    const failedExport = await client.callTool({ name: "get_remote_export", arguments: { export_id: "missing-export" } }); expect(failedExport.isError).toBe(true);
    const scene = await client.callTool({ name: "create_editor_project", arguments: { timeline: { ...emptyTimeline(), version: 2, clips: [clipSchema.parse({ id: "remote-hf", name: "Remote HyperFrames", trackId: "visual", kind: "motion", start: 0, duration: 3, motion: { blockId: "title", htmlPackageId: "hf-type-reveal", props: { title: "Own remote scene" } } })] } } });
    expect(scene.isError).not.toBe(true);
    expect((await page.request.get(`${base}/hyperframes/runner.html`)).headers()["x-frame-options"]).toBe("SAMEORIGIN");
    expect((await page.request.get(`${base}/video-editor`)).headers()["x-frame-options"]).toBe("DENY");
    await page.goto(`${base}/video-editor?project=${scene.structuredContent!.id}`);
    await page.getByRole("button", { name: /^Remote HyperFrames, / }).press("Enter");
    const seek = page.getByRole("slider", { name: "Seek video", exact: true }); await seek.press("End"); await seek.press("ArrowLeft");
    await expect.poll(async () => {
      const frame = page.frames().find(item => item.url().endsWith("/hyperframes/runner.html"));
      return frame ? frame.evaluate(() => { const title = document.getElementById("hf-title"); return title ? { text: title.textContent, opacity: getComputedStyle(title).opacity } : null; }) : null;
    }, { timeout: 20000 }).toEqual({ text: "Own remote scene", opacity: "1" });
    await writeFile(path.join(root, "one.txt"), "owned workspace");
  } finally { await client.close(); await browser.close(); }
}, 30000);

it("fails closed on insecure deployment configuration", async () => {
  await expect(startRemoteKit({ root, publicUrl: "http://kit.example", mcpToken, studioPassword })).rejects.toThrow(/HTTPS/);
  await expect(startRemoteKit({ root, publicUrl, mcpToken: "short", studioPassword })).rejects.toThrow(/random/);
  await expect(startRemoteKit({ root, publicUrl, mcpToken, studioPassword: mcpToken })).rejects.toThrow(/separate/);
});

it("completes OAuth discovery, explicit consent and PKCE; binds, rotates, persists and revokes tokens", async () => {
  const metadata = await (await fetch(base + "/.well-known/oauth-protected-resource/mcp")).json();
  expect(metadata.resource).toBe(publicUrl + "/mcp");
  const authMetadata = await (await fetch(base + "/.well-known/oauth-authorization-server")).json();
  expect(authMetadata.code_challenge_methods_supported).toEqual(["S256"]);
  const registration = await fetch(base + "/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude acceptance", redirect_uris: ["https://kit-callback.invalid/return"], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) });
  expect(registration.status).toBe(201); const client = await registration.json();
  const verifier = randomBytes(32).toString("base64url"), challenge = createHash("sha256").update(verifier).digest("base64url");
  const params = new URLSearchParams({ client_id: client.client_id, redirect_uri: client.redirect_uris[0], response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "expected-state", resource: publicUrl + "/mcp", scope: "video:edit" });
  expect((await fetch(base + "/authorize?" + params)).status).toBe(401);
  const consent = await fetch(base + "/authorize?" + params, { headers: { Authorization: basic }, redirect: "manual" });
  expect(consent.status).toBe(200); const html = await consent.text(); expect(html).toContain("Дозволити доступ");
  const nonce = html.match(/name="nonce" value="([^"]+)"/)![1];
  const consentBody = new URLSearchParams({ nonce, decision: "allow" });
  expect((await fetch(base + "/consent", { method: "POST", headers: { Authorization: basic, Origin: "https://evil.example" }, body: consentBody })).status).toBe(403);
  // Exercise native form Origin/CSP and callback redirects in a real browser.
  // Only the HTTPS transport is forwarded to loopback; browser security stays on.
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  let target: URL;
  try {
    const context = await browser.newContext({ extraHTTPHeaders: { Authorization: basic } });
    await context.route(publicUrl + "/**", async route => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: base + url.pathname + url.search, maxRedirects: 0 });
      await route.fulfill({ response });
    });
    await context.route(url => url.hostname === "kit-callback.invalid", route => route.fulfill({ status: 200, body: "Local callback interception; no request to Claude." }));
    const page = await context.newPage();
    await page.goto(publicUrl + "/authorize?" + params);
    const callback = page.waitForRequest(req => req.url().startsWith("https://kit-callback.invalid/return?"), { timeout: 8000 });
    await page.getByRole("button", { name: "Дозволити доступ", exact: true }).click({ noWaitAfter: true });
    target = new URL((await callback).url());
  } finally { await browser.close(); }
  expect(target.searchParams.get("state")).toBe("expected-state");
  const code = target.searchParams.get("code")!;
  const exchange = (extra = {}) => fetch(base + "/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", client_id: client.client_id, code, code_verifier: verifier, redirect_uri: client.redirect_uris[0], resource: publicUrl + "/mcp", ...extra }) });
  expect((await exchange({ code_verifier: "wrong" })).status).toBe(400);
  expect((await exchange({ redirect_uri: "https://evil.example/callback" })).status).toBe(400);
  expect((await exchange({ resource: "https://evil.example/mcp" })).status).toBe(400);
  const exchanged = await exchange(); expect(exchanged.status).toBe(200); const tokens = await exchanged.json();
  expect((await exchange()).status).toBe(400);
  const oauthClient = new Client({ name: "oauth-only", version: "1" });
  await oauthClient.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${tokens.access_token}` } } }));
  expect((await oauthClient.callTool({ name: "get_remote_workspace", arguments: {} })).isError).not.toBe(true);
  await oauthClient.close();
  await kit.close();
  kit = await startRemoteKit({ root: path.join(root, "workspace"), authFile: path.join(root, "auth.json"), publicUrl, mcpToken, studioPassword, port: 0 });
  base = `http://127.0.0.1:${kit.port}`;
  expect((await fetch(base + "/mcp", { headers: { Authorization: `Bearer ${tokens.access_token}` } })).status).toBe(405);
  const refreshBody = new URLSearchParams({ grant_type: "refresh_token", client_id: client.client_id, refresh_token: tokens.refresh_token });
  const refreshed = await fetch(base + "/token", { method: "POST", body: refreshBody }); expect(refreshed.status).toBe(200);
  const fresh = await refreshed.json(); expect(fresh.refresh_token).not.toBe(tokens.refresh_token);
  expect((await fetch(base + "/token", { method: "POST", body: refreshBody })).status).toBe(400);
  const revoke = await fetch(base + "/revoke", { method: "POST", body: new URLSearchParams({ client_id: client.client_id, token: fresh.refresh_token }) }); expect(revoke.status).toBe(200);
  expect((await fetch(base + "/mcp", { headers: { Authorization: `Bearer ${fresh.access_token}` } })).status).toBe(401);
  expect((await fetch(base + "/mcp", { headers: { Authorization: `Bearer ${tokens.access_token}` } })).status).toBe(401);
});
