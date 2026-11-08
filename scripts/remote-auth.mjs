import express from "express";
import { randomBytes, createHash } from "node:crypto";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { InvalidClientMetadataError, InvalidGrantError, InvalidScopeError, InvalidTargetError, InvalidTokenError, TooManyRequestsError } from "@modelcontextprotocol/sdk/server/auth/errors.js";

const random = () => randomBytes(32).toString("base64url");
const hash = value => createHash("sha256").update(value).digest("hex");
const now = () => Math.floor(Date.now() / 1000);
const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
export const oauthPaths = new Set(["/authorize", "/consent", "/token", "/register", "/revoke", "/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource/mcp"]);

/** One owner, explicit browser consent, PKCE, opaque hashed tokens and persistent DCR clients. */
export async function createRemoteAuth(origin, stateFile) {
  const resource = `${origin}/mcp`, pending = new Map(), codes = new Map();
  let state = { clients: {}, tokens: {} }, saving = Promise.resolve();
  try { state = JSON.parse(await readFile(stateFile, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const save = () => {
    const operation = saving.catch(() => {}).then(async () => {
      await mkdir(path.dirname(stateFile), { recursive: true, mode: 0o700 });
      const temporary = `${stateFile}.tmp`;
      await writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
      await rename(temporary, stateFile);
    });
    saving = operation; return operation;
  };
  const prune = () => {
    for (const [key, value] of Object.entries(state.tokens)) if (value.expiresAt <= now()) delete state.tokens[key];
    for (const entries of [pending, codes]) for (const [key, value] of entries) if (value.expiresAt <= now()) entries.delete(key);
  };
  const validateResource = requested => { if (requested && requested.href !== resource) throw new InvalidTargetError("This grant is only for this Kit MCP."); };
  const validateScopes = scopes => { if (scopes?.some(scope => scope !== "video:edit")) throw new InvalidScopeError("Only video:edit is supported."); };
  const issue = async (clientId, grantId = random()) => {
    prune();
    if (Object.keys(state.tokens).length >= 2048) throw new TooManyRequestsError("Token capacity reached.");
    const access = random(), refresh = random();
    const common = { clientId, grantId, scopes: ["video:edit"] };
    state.tokens[hash(access)] = { ...common, type: "access", expiresAt: now() + 3600 };
    state.tokens[hash(refresh)] = { ...common, type: "refresh", expiresAt: now() + 7 * 86400 };
    await save();
    return { access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: refresh, scope: "video:edit" };
  };
  const getCode = (client, code) => {
    prune(); const record = codes.get(hash(code));
    if (!record || record.clientId !== client.client_id) throw new InvalidGrantError("Authorization code is invalid or expired.");
    return record;
  };
  const provider = {
    clientsStore: {
      getClient: async id => Object.hasOwn(state.clients, id) ? state.clients[id] : undefined,
      registerClient: async client => {
        if (Object.keys(state.clients).length >= 128) throw new TooManyRequestsError("Client capacity reached.");
        if (!client.redirect_uris?.length || client.redirect_uris.length > 8 || !["none", "client_secret_post", undefined].includes(client.token_endpoint_auth_method)) throw new InvalidClientMetadataError("Use a supported token method and 1–8 redirect URIs.");
        for (const target of client.redirect_uris) {
          const url = new URL(target);
          if (url.username || url.password || url.hash || (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))) throw new InvalidClientMetadataError("Redirects require HTTPS or a loopback client.");
        }
        const stored = { ...client, client_id: random(), client_id_issued_at: now() };
        state.clients[stored.client_id] = stored; await save(); return stored;
      },
    },
    authorize: async (client, params, res) => {
      validateResource(params.resource); validateScopes(params.scopes); prune();
      if (!/^[A-Za-z0-9_-]{43}$/.test(params.codeChallenge)) throw new InvalidGrantError("A SHA-256 PKCE challenge is required.");
      if (pending.size >= 128) throw new TooManyRequestsError("Too many pending consent requests.");
      const nonce = random(); pending.set(hash(nonce), { clientId: client.client_id, params, expiresAt: now() + 300 });
      res.setHeader("Cache-Control", "no-store");
      // Chromium also checks the final redirect of a form POST. Permit only the
      // validated client's callback origin in addition to this consent endpoint.
      res.setHeader("Content-Security-Policy", `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(params.redirectUri).origin}; frame-ancestors 'none'`);
      res.type("html").send(`<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Доступ до Open Video Kit</title><style>body{font:17px/1.5 system-ui;max-width:640px;margin:10vh auto;padding:24px;color:#142438}button{font:inherit;padding:12px 20px;cursor:pointer}code{overflow-wrap:anywhere}</style><h1>Підключити Open Video Kit</h1><p>Клієнт: <strong>${escape(client.client_name || "MCP client")}</strong></p><p>Повернення до: <code>${escape(new URL(params.redirectUri).origin)}</code></p><p>Доступ дозволяє читати й редагувати проєкти цього тестового простору, переглядати матеріали та запускати рендер.</p><form method="post" action="/consent"><input type="hidden" name="nonce" value="${nonce}"><button name="decision" value="allow">Дозволити доступ</button> <button name="decision" value="deny">Скасувати</button></form></html>`);
    },
    challengeForAuthorizationCode: async (client, code) => getCode(client, code).params.codeChallenge,
    exchangeAuthorizationCode: async (client, code, _verifier, redirectUri, requestedResource) => {
      const record = getCode(client, code); validateResource(requestedResource);
      if (redirectUri !== record.params.redirectUri) throw new InvalidGrantError("Redirect URI must match the authorized request.");
      codes.delete(hash(code));
      return issue(client.client_id);
    },
    exchangeRefreshToken: async (client, token, scopes, requestedResource) => {
      validateResource(requestedResource); validateScopes(scopes); prune();
      const record = state.tokens[hash(token)];
      if (!record || record.type !== "refresh" || record.clientId !== client.client_id) throw new InvalidGrantError("Refresh token is invalid or expired.");
      delete state.tokens[hash(token)];
      return issue(client.client_id, record.grantId);
    },
    verifyAccessToken: async token => {
      prune(); const record = state.tokens[hash(token)];
      if (!record || record.type !== "access") throw new InvalidTokenError("Access token is invalid or expired.");
      return { token, clientId: record.clientId, scopes: record.scopes, expiresAt: record.expiresAt, resource: new URL(resource), extra: { grantId: record.grantId } };
    },
    revokeToken: async (client, input) => {
      const record = state.tokens[hash(input.token)];
      if (record?.clientId === client.client_id) {
        for (const [key, value] of Object.entries(state.tokens)) if (value.grantId === record.grantId) delete state.tokens[key];
        await save();
      }
    },
  };
  const app = express(); app.disable("x-powered-by");
  app.post("/consent", express.urlencoded({ extended: false, limit: "2kb" }), (req, res) => {
    prune();
    const nonce = typeof req.body.nonce === "string" ? req.body.nonce : "", record = pending.get(hash(nonce));
    if (!record || !["allow", "deny"].includes(req.body.decision)) return res.status(400).send("Consent expired. Reconnect from your client.");
    pending.delete(hash(nonce));
    const target = new URL(record.params.redirectUri);
    if (req.body.decision === "allow") {
      if (codes.size >= 512) return res.status(429).send("Too many pending authorization codes.");
      const code = random(); codes.set(hash(code), { ...record, expiresAt: now() + 120 }); target.searchParams.set("code", code);
    } else target.searchParams.set("error", "access_denied");
    if (record.params.state !== undefined) target.searchParams.set("state", record.params.state);
    res.setHeader("Cache-Control", "no-store"); res.redirect(303, target.href);
  });
  app.use(mcpAuthRouter({ provider, issuerUrl: new URL(origin), resourceServerUrl: new URL(resource), scopesSupported: ["video:edit"], resourceName: "Open Video Kit — private test workspace" }));
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  return { app, verify: provider.verifyAccessToken, hasGrant: grantId => { prune(); return Object.values(state.tokens).some(record => record.grantId === grantId); } };
}
