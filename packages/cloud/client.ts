import { z } from "zod";
import { KitError } from "../local/errors.js";
import { requestPublicResource } from "../local/public-network.js";
import { cloudBudgetId, cloudBudgetSchema, cloudCredits, cloudQuoteSchema, cloudTaskId, cloudTaskSchema, generationRequestSchema, type GenerationRequest, type CloudResult } from "./schema.js";

export const MAX_CLOUD_RESULT_BYTES = 100 * 1024 ** 2;
async function boundedBody(response: Response, limit: number) {
  if (Number(response.headers.get("content-length")) > limit) { await response.body?.cancel(); throw new KitError("INVALID_INPUT", "Cloud response exceeds the size limit.", 413); }
  const chunks: Uint8Array[] = []; let size = 0;
  const reader = response.body?.getReader(); if (!reader) return Buffer.alloc(0);
  try { for (;;) { const result = await reader.read(); if (result.done) break; size += result.value.length; if (size > limit) throw new KitError("INVALID_INPUT", "Cloud response exceeds the size limit.", 413); chunks.push(result.value); } }
  finally { await reader.cancel().catch(() => undefined); }
  return Buffer.concat(chunks);
}
/** Optional, explicit Cloud boundary. Credentials never enter a timeline or request log. */
export class V4VCloudClient {
  readonly origin: string;
  readonly #apiKey: string;
  private readonly allowLoopback: boolean;
  constructor(options: { apiKey: string; baseUrl?: string; allowLoopback?: boolean }) {
    let url: URL; try { url = new URL(options.baseUrl || "https://v4v.ai"); } catch { throw new KitError("INVALID_INPUT", "V4V Cloud base URL is invalid."); }
    const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/" || url.protocol !== "https:" && !(options.allowLoopback && loopback && url.protocol === "http:")) throw new KitError("INVALID_INPUT", "Configure an HTTPS Cloud origin without credentials or a path.");
    if (!options.apiKey || options.apiKey.length > 500 || /[\s\r\n]/.test(options.apiKey)) throw new KitError("UNSUPPORTED_CAPABILITY", "Configure V4V_API_KEY in the environment. Local editing and rendering remain available.");
    this.origin = url.origin; this.#apiKey = options.apiKey; this.allowLoopback = Boolean(options.allowLoopback && loopback);
  }
  static fromEnvironment() { return new V4VCloudClient({ apiKey: process.env.V4V_API_KEY || "", baseUrl: process.env.V4V_CLOUD_BASE_URL }); }
  private async request(endpoint: string, body?: unknown, key?: string) {
    if (key !== undefined && (!key.trim() || key.length > 200)) throw new KitError("INVALID_INPUT", "Use an idempotency key of 1–200 characters.");
    const data = body === undefined ? undefined : JSON.stringify(body);
    if (data && Buffer.byteLength(data) > 1_048_576) throw new KitError("INVALID_INPUT", "Cloud request exceeds 1 MiB.");
    let response: Response;
    try {
      response = await fetch(`${this.origin}/api/v1/${endpoint}`, { method: body === undefined ? "GET" : "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
        headers: { Authorization: `Bearer ${this.#apiKey}`, ...(data ? { "Content-Type": "application/json" } : {}), ...(key ? { "Idempotency-Key": key } : {}) }, body: data });
    } catch { throw new KitError("IO_ERROR", "Cloud request did not return a confirmed response. Retry the same operation and idempotency key; do not start a replacement."); }
    const bytes = await boundedBody(response, 2 * 1024 ** 2);
    let value: unknown; try { value = JSON.parse(bytes.toString("utf8")); } catch { throw new KitError("IO_ERROR", "Cloud returned an invalid JSON response."); }
    if (!response.ok) {
      const error = z.object({ error: z.object({ code: z.string().max(100), message: z.string().max(2000), retry_after_seconds: z.number().optional() }).passthrough() }).safeParse(value);
      const remote = error.success ? error.data.error : undefined;
      throw new KitError("CLOUD_ERROR", (remote?.message || `Cloud request failed (${response.status}).`).replaceAll(this.#apiKey, "[redacted]"), response.status, { remoteCode: remote?.code, retryAfterSeconds: remote?.retry_after_seconds,
        taskId: typeof remote?.task_id === "string" && /^task_[a-f\d]{24}$/.test(remote.task_id) ? remote.task_id : undefined,
        creditsUsed: typeof remote?.credits_used === "number" && Number.isFinite(remote.credits_used) && remote.credits_used >= 0 ? remote.credits_used : undefined });
    }
    return value;
  }
  models(model?: string) { return this.request(`models${model ? `/${encodeURIComponent(z.string().min(1).max(200).parse(model))}` : ""}`); }
  balance() { return this.request("balance"); }
  async quote(request: GenerationRequest) { return cloudQuoteSchema.parse(await this.request("generation/quote", generationRequestSchema.parse(request))); }
  async createBudget(name: string, maxCredits: number, operationId: string) { return cloudBudgetSchema.parse(await this.request("generation/budgets", { name: z.string().trim().min(1).max(200).parse(name), max_credits: cloudCredits.parse(maxCredits) }, operationId)); }
  async budget(id: string) { return cloudBudgetSchema.parse(await this.request(`generation/budgets/${cloudBudgetId.parse(id)}`)); }
  async closeBudget(id: string) { return cloudBudgetSchema.parse(await this.request(`generation/budgets/${cloudBudgetId.parse(id)}/close`, {})); }
  async generate(request: GenerationRequest, approval: { budgetId: string; maxCredits: number; quoteToken: string; operationId: string }) {
    const input = generationRequestSchema.parse(request), { source, ...body } = input;
    const result = cloudTaskSchema.parse(await this.request(source, { ...body, budget_id: cloudBudgetId.parse(approval.budgetId), max_credits: cloudCredits.parse(approval.maxCredits), quote_token: z.string().min(1).max(2048).parse(approval.quoteToken) }, approval.operationId));
    if (result.hard_credit_ceiling !== true || result.budget_id !== approval.budgetId || result.max_credits !== approval.maxCredits) throw new KitError("UNSUPPORTED_CAPABILITY", "Cloud did not confirm the required credit ceiling. Preserve this attempt and inspect its task; do not submit another generation.");
    return result;
  }
  async task(id: string) { return cloudTaskSchema.parse(await this.request(`tasks/${cloudTaskId.parse(id)}`)); }
  async download(result: CloudResult) {
    if (result.size && result.size > MAX_CLOUD_RESULT_BYTES) throw new KitError("INVALID_INPUT", "Generated media exceeds the 100 MiB local import limit.", 413);
    const url = new URL(result.url);
    // The loopback exception is constructor-only for controlled tests/development;
    // tool input cannot enable it. No Authorization is sent to media origins.
    if (this.allowLoopback && url.origin === this.origin && !url.username && !url.password) {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new KitError("IO_ERROR", "Result download failed. Refresh the same task's signed URL.");
      return boundedBody(response, MAX_CLOUD_RESULT_BYTES);
    }
    if (url.protocol !== "https:") throw new KitError("INVALID_INPUT", "Cloud media requires a public HTTPS URL.");
    let location = url.href;
    for (let redirects = 0; redirects <= 5; redirects++) {
      if (new URL(location).protocol !== "https:") throw new KitError("INVALID_INPUT", "Cloud result redirects must preserve HTTPS.");
      const response = await requestPublicResource(location, { maxBytes: MAX_CLOUD_RESULT_BYTES, timeoutMs: 30000, followRedirects: false });
      if (response.status >= 300 && response.status < 400 && response.headers.location) { location = response.headers.location; continue; }
      if (response.status !== 200) throw new KitError("IO_ERROR", "Result download failed. Refresh the same task's signed URL.");
      return response.body;
    }
    throw new KitError("IO_ERROR", "Too many Cloud result redirects.");
  }
}
