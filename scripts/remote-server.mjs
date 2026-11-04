import { createServer, request } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { startStudio } from "../dist/local/studio-server.js";
import { createLocalMcpServer } from "../dist/mcp-local/server.js";
import { getExport } from "../dist/local/jobs.js";
import { createRemoteAuth, oauthPaths } from "./remote-auth.mjs";

const same = (a, b) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
const reply = (res, status, value) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
};
const jsonResult = value => ({ content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value });
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

async function readJson(req) {
  const limit = 8 * 1024 ** 2;
  if (Number(req.headers["content-length"] || 0) > limit) throw Object.assign(new Error("MCP request exceeds 8 MiB."), { status: 413 });
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error("MCP request exceeds 8 MiB."), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Invalid JSON."), { status: 400 }); }
}

/** Single-owner test deployment. TLS is terminated by the configured reverse proxy. */
export async function startRemoteKit(options) {
  const origin = new URL(options.publicUrl);
  if (origin.protocol !== "https:" || origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) throw new Error("publicUrl must be an HTTPS origin.");
  if (![options.mcpToken, options.studioPassword].every(value => typeof value === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(value))) throw new Error("Use two random base64url secrets of at least 32 characters.");
  if (same(options.mcpToken, options.studioPassword)) throw new Error("Studio and MCP must use separate credentials.");
  if (!options.root) throw new Error("An explicit workspace root is required.");
  if (!options.authFile) throw new Error("An explicit private OAuth state file outside the workspace is required.");
  const relative = path.relative(path.resolve(options.root), path.resolve(options.authFile));
  if (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)) throw new Error("OAuth state must stay outside the media workspace.");
  const auth = await createRemoteAuth(origin.origin, options.authFile);
  const studio = await startStudio(options.root, { port: 0 });
  const upstream = new URL(studio.url), clients = new Set();
  let studioCookie;
  try {
    const response = await fetch(studio.url);
    studioCookie = response.headers.get("set-cookie")?.split(";")[0];
    await response.arrayBuffer();
    if (!studioCookie) throw new Error("Studio did not establish its loopback session.");
  } catch (error) { await studio.close(); throw error; }
  const browserAuth = `Basic ${Buffer.from(`kit:${options.studioPassword}`).toString("base64")}`;
  const tokenAuth = `Bearer ${options.mcpToken}`;
  const allowedOrigins = new Set([origin.origin, "https://claude.ai"]);
  let port = options.port ?? 5173, inFlight = 0;

  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Native same-origin consent forms need a non-null Origin. Cross-site redirects
    // still receive no Referer, including the authorization callback.
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    try {
      if (![origin.host, `127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host || "")) return reply(res, 403, { error: "Unexpected Host." });
      const authorization = req.headers.authorization || "";
      const url = new URL(req.url || "/", origin), browserHelp = url.pathname === "/mcp" && req.method === "GET" && same(authorization, browserAuth), isMcp = url.pathname === "/mcp" && !browserHelp;
      // Only the bundled composition runner can be embedded by this Studio.
      if (url.pathname === "/hyperframes/runner.html") res.setHeader("X-Frame-Options", "SAMEORIGIN");
      if (url.origin !== origin.origin || (isMcp && url.search)) return reply(res, 400, { error: "Use relative paths; MCP credentials are accepted only in headers." });
      if (oauthPaths.has(url.pathname)) {
        if (["/authorize", "/consent"].includes(url.pathname)) {
          if (!same(authorization, browserAuth)) {
            res.setHeader("WWW-Authenticate", 'Basic realm="Open Video Kit test", charset="UTF-8"');
            return reply(res, 401, { error: "Sign in to approve this MCP connection." });
          }
          if (req.method !== "GET" && req.headers.origin !== origin.origin) return reply(res, 403, { error: "Consent requires the configured HTTPS origin." });
        }
        // The front proxy is not an identity source. SDK rate limits use the socket peer.
        delete req.headers["x-forwarded-for"];
        auth.app(req, res); return;
      }
      if (isMcp) {
        let authorized = same(authorization, tokenAuth);
        if (!authorized && authorization.startsWith("Bearer ")) {
          try { await auth.verify(authorization.slice(7)); authorized = true; } catch { /* reject invalid token */ }
        }
        if (!authorized) {
          res.setHeader("WWW-Authenticate", `Bearer realm="Open Video Kit", resource_metadata="${origin.origin}/.well-known/oauth-protected-resource/mcp"`);
          return reply(res, 401, { error: "Connect using OAuth, or configure an Authorization Bearer key." });
        }
        if (req.headers.origin && !allowedOrigins.has(req.headers.origin)) return reply(res, 403, { error: "Unexpected Origin." });
        if (req.method !== "POST") { res.setHeader("Allow", "POST"); return reply(res, 405, { error: "Stateless Streamable HTTP accepts POST; no standalone SSE stream." }); }
        if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) return reply(res, 415, { error: "Use application/json." });
        if (inFlight >= 8) return reply(res, 429, { error: "Too many concurrent MCP requests." });
        inFlight++;
        let mcp;
        try {
          const input = await readJson(req);
          mcp = createLocalMcpServer(studio.store);
          mcp.registerTool("get_remote_workspace", {
            description: "Read this remote deployment's browser URL, upload and export workflow. No local folder is needed in Claude web.", inputSchema: {}, annotations: readOnly,
          }, async () => jsonResult({
            editorUrl: `${origin.origin}/video-editor`, mcpUrl: `${origin.origin}/mcp`, singleOwner: true,
            guide: "This Kit runs on a remote server. Read get_editor_guide for timeline operations. Create your own editable content; demo examples are opt-in. Studio and MCP share projects and revisions. Local path tools refer to the server's dedicated workspace, never the user's computer. Upload media in Studio and attach it to a project before editing that project via MCP. Use export_editor_project, poll get_remote_export every >=5 seconds, and return its editor/download URLs. The user opens these links using their Studio login. Do not put any credentials in URLs or project JSON. Cloud providers are optional and need separately configured credentials and budget.",
          }));
          mcp.registerTool("get_remote_export", {
            description: "Poll an existing export and return authenticated HTTPS playback/download links for the user. Does not start a render.",
            inputSchema: { export_id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) }, annotations: readOnly,
          }, async ({ export_id }) => {
            try {
              const job = await getExport(studio.store, export_id);
              return jsonResult({ export_id, project_id: job.project_id, revision: job.revision, status: job.status, stage: job.stage, progress: job.progress, error: job.error,
                editorUrl: `${origin.origin}/video-editor?project=${encodeURIComponent(job.project_id)}`,
                ...(job.status === "completed" ? { playbackUrl: `${origin.origin}/api/exports/${export_id}`, downloadUrl: `${origin.origin}/api/exports/${export_id}?download=1`, authentication: "Studio browser login" } : {}),
              });
            } catch { return { isError: true, content: [{ type: "text", text: "Export not found or unavailable. Read the export_id returned by export_editor_project." }] }; }
          });
          const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
          clients.add(mcp);
          // The SDK may finish handling before the asynchronous tool response is sent.
          const closed = new Promise(resolve => res.once("close", resolve));
          await mcp.connect(transport);
          await transport.handleRequest(req, res, input);
          await closed;
        } finally { if (mcp) { clients.delete(mcp); await mcp.close(); } inFlight--; }
        return;
      }
      if (!same(authorization, browserAuth)) {
        res.setHeader("WWW-Authenticate", 'Basic realm="Open Video Kit test", charset="UTF-8"');
        return reply(res, 401, { error: "Sign in to the private test workspace." });
      }
      if (!["GET", "HEAD"].includes(req.method || "") && req.headers.origin !== origin.origin) return reply(res, 403, { error: "Studio writes require the configured HTTPS origin." });
      if (browserHelp) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'self'; frame-ancestors 'none'" });
        res.end(`<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Claude web — Open Video Kit</title><link rel="stylesheet" href="/studio.css"><main class="kit-help"><a href="/video-editor">← До редактора</a><h1>Підключити Claude web</h1><p>У Claude відкрийте Customize → Connectors → Add custom connector.</p><p>Адреса MCP:</p><pre>${origin.origin}/mcp</pre><p>Виберіть вхід через OAuth і автоматичну реєстрацію клієнта (Register automatically), якщо Claude пропонує цей вибір. У вікні входу використайте логін kit і пароль редактора, потім підтвердьте доступ.</p><p>Папка та локальне встановлення Claude Code не потрібні. Агент і цей редактор змінюють ті самі проєкти.</p><p>Перше завдання: «Прочитай get_remote_workspace і get_editor_guide. Створи ролик із моїм текстом, покажи прев’ю та поверни MP4».</p></main></html>`); return;
      }
      // Only validated requests reach the unchanged loopback Studio. Never forward credentials.
      const headers = { ...req.headers, host: upstream.host, cookie: studioCookie };
      for (const key of ["authorization", "proxy-authorization", "forwarded", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-for", "connection"]) delete headers[key];
      if (req.headers.origin === origin.origin) headers.origin = upstream.origin;
      const proxy = request({ hostname: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers }, response => {
        const responseHeaders = { ...response.headers };
        if (responseHeaders["set-cookie"]) responseHeaders["set-cookie"] = responseHeaders["set-cookie"].map(cookie => `${cookie}; Secure`);
        res.writeHead(response.statusCode || 502, responseHeaders);
        response.pipe(res);
      });
      proxy.on("error", () => { if (!res.headersSent) reply(res, 502, { error: "Studio unavailable." }); else res.destroy(); });
      req.once("aborted", () => proxy.destroy());
      res.once("close", () => { if (!res.writableEnded) proxy.destroy(); });
      req.pipe(proxy);
    } catch (error) {
      if (!res.headersSent) reply(res, error.status || 500, { error: error.status ? error.message : "Request failed." });
      else res.destroy();
    }
  });
  server.requestTimeout = 120000; server.headersTimeout = 15000;
  try {
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, options.host || "127.0.0.1", resolve); });
    port = server.address().port;
  } catch (error) { await studio.close(); throw error; }
  return { port, store: studio.store, close: async () => {
    server.closeAllConnections();
    await Promise.allSettled([...clients].map(client => client.close()));
    await new Promise(resolve => server.close(resolve));
    await studio.close();
  } };
}
