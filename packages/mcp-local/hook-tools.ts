import { nextSuggestions } from "../core/agent-guide.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PRODUCT_TYPES } from "../core/product-recipe.js";
import { PRODUCT_HOOKS, HOOK_CATEGORIES, getProductHook } from "../core/product-hooks.js";
import { hookVariantsInputSchema } from "../core/hook-variants.js";
import { buildHookVariants, getHookBatch } from "../local/hook-variants.js";
import { startHookExport } from "../local/jobs.js";
import type { ProjectStore } from "../local/project-store.js";
import { errorResult } from "../local/errors.js";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
async function result(action: () => Promise<unknown>) {
  try { const data = await action() as Record<string, unknown>; return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
  catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
}
export function registerHookTools(server: McpServer, store: ProjectStore) {
  server.registerTool("list_product_hooks", { description: "Find original bilingual hook formulas, first-frame direction and bad examples. Filter by product and category; verify every supplied claim. No credits.", inputSchema: { product_type: z.enum(PRODUCT_TYPES).optional(), category: z.enum(HOOK_CATEGORIES).optional() }, annotations: read }, args => result(async () => ({ hooks: PRODUCT_HOOKS.filter(h => (!args.product_type || h.productTypes.includes(args.product_type)) && (!args.category || h.category === args.category)) })));
  server.registerTool("get_product_hook", { description: "Read one original hook formula, timing, first-frame settings, product fit and evidence requirements.", inputSchema: { hook_id: id }, annotations: read }, args => result(async () => getProductHook(args.hook_id)));
  server.registerTool("build_hook_variants", { description: "Propose three editable on-screen openings using owned media and verified copy. Defaults to dry_run. Apply creates three new projects with an identical body and original audio; it does not rewrite narration. Stable batch_id makes retries safe. Review the actual openings before export.", inputSchema: { project_id: id, revision: z.number().int().positive(), batch_id: id, input: hookVariantsInputSchema, dry_run: z.boolean().default(true) }, annotations: { ...read, readOnlyHint: false } }, args => result(async () => ({ ...await buildHookVariants(store, args.project_id, args.revision, args.batch_id, args.input, args.dry_run), next_suggestions: nextSuggestions("hooks", args.input.language) })));
  server.registerTool("get_hook_variants", { description: "Read the three editable projects and immutable snapshots in a saved hook batch. Later manual edits require a new batch or an ordinary project export.", inputSchema: { batch_id: id }, annotations: read }, args => result(() => getHookBatch(store, args.batch_id)));
  server.registerTool("export_hook_variants", { description: "Start a background export of a saved hook batch: encode the unchanged body once, reuse it for all three MP4s, and keep the original audio identical. Poll get_editor_export for all output paths. No credits.", inputSchema: { batch_id: id, retry_failed: z.boolean().default(false) }, annotations: { ...read, readOnlyHint: false } }, args => result(() => startHookExport(store, args.batch_id, args.retry_failed)));
}
