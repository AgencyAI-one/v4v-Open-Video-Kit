import { productionDefaultsSchema } from "../core/production-defaults.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { agentPrompt, getStartedInputSchema, startingPathSchema } from "../core/agent-guide.js";
import { improvementProposalsSchema } from "../core/guide-progress.js";
import { brandKitSchema } from "../core/brand-kit.js";
import { BrandKitStore } from "../local/brand-kits.js";
import { FactoryStore } from "../local/factory.js";
import { getLocalStarted } from "../local/agent-guide.js";
import type { ProjectStore } from "../local/project-store.js";
import { errorResult } from "../local/errors.js";

async function result(action: () => Promise<unknown>) {
  try { const data = await action() as Record<string, unknown>; return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
  catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
}
export function registerAgentTools(server: McpServer, store: ProjectStore) {
  const factory = new FactoryStore(store), id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), mutation = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  server.registerTool("begin_video_guide", { description: "Begin or recover a guided first film with a stable run_id. Uses the existing original factory for facts, assembly, real frame/audio review and delivery. At most three review rounds (initial review plus two repairs). No paid call. Read get_factory_guide and carry the stages for the user.", inputSchema: { run_id: id, request: z.string().min(1).max(10000), path: startingPathSchema.default("product"), language: z.enum(["en", "uk"]).default("en") }, annotations: mutation }, args => result(async () => { await factory.beginGuide(args.request, args.run_id, { path: args.path, language: args.language }); return factory.get(args.run_id); }));
  server.registerTool("offer_video_improvements", { description: "Record 1–3 concrete improvements citing the current critic's findings and verified frame/audio evidence. Prices come from action kinds: local edits free, generated speech/music require a fresh quote. No execution. Stops after the third review or user done.", inputSchema: { run_id: id, revision: z.number().int().positive(), operation_id: id, suggestions: improvementProposalsSchema }, annotations: mutation }, args => result(async () => { await factory.offerImprovements(args.run_id, args.revision, args.operation_id, args.suggestions); return factory.get(args.run_id); }));
  server.registerTool("choose_video_improvements", { description: "Record the user's chosen suggestion IDs or done=true. Does not edit or buy anything. An accepted paid suggestion still requires an exact quote and authorized spend. Respect current run revision; use repair_factory_run for an authorized next montage pass.", inputSchema: { run_id: id, revision: z.number().int().positive(), chosen_ids: z.array(id).max(3).default([]), done: z.boolean().default(false) }, annotations: mutation }, args => result(async () => { await factory.chooseImprovements(args.run_id, args.revision, args.chosen_ids, args.done); return factory.get(args.run_id); }));
  server.registerTool("get_video_guide_metrics", { description: "Read aggregate guided-run funnel, preview/export latency and suggestion acceptance. Contains no product copy/media or user identifiers. Runs are not unique humans; this is not evidence of a completed beta.", inputSchema: {}, annotations: { ...mutation, readOnlyHint: true } }, () => result(() => factory.metrics()));
  const brands = new BrandKitStore(store);
  server.registerTool("save_brand_kit", { description: "Save reusable project brand defaults, logo and licensed font bytes in a portable private brand kit. Exact revision required; stable kit_id preserves existing kits. Local storage only.", inputSchema: { project_id: id, revision: z.number().int().positive(), kit_id: id, name: z.string().min(1).max(160).optional(), defaults: productionDefaultsSchema.optional() }, annotations: mutation }, args => result(() => brands.save(args.project_id, args.revision, args.kit_id, args.name, args.defaults)));
  server.registerTool("list_brand_kits", { description: "List saved private brand kits for the next film without returning embedded logo/font bytes.", inputSchema: {}, annotations: { ...mutation, readOnlyHint: true } }, () => result(async () => ({ kits: await brands.list() })));
  server.registerTool("get_brand_kit", { description: "Read a portable brand kit, including hash-verified logo/font bytes and attribution. Keep account-owned brand assets private unless the user asks to share them.", inputSchema: { kit_id: id }, annotations: { ...mutation, readOnlyHint: true } }, args => result(() => brands.get(args.kit_id)));
  server.registerTool("import_brand_kit", { description: "Import a portable brand kit after verifying embedded logo/font hashes. An existing ID cannot silently replace a different kit.", inputSchema: { kit: brandKitSchema }, annotations: mutation }, args => result(() => brands.import(args.kit)));
  server.registerTool("apply_brand_kit", { description: "Propose saved brand defaults for another project; dry_run=true by default. Imports the logo atomically on apply, preserves locked styles and source timing. Inspect the changed typography/colours at the same revision before accepting.", inputSchema: { kit_id: id, project_id: id, revision: z.number().int().positive(), dry_run: z.boolean().default(true) }, annotations: mutation }, args => result(() => brands.apply(args.kit_id, args.project_id, args.revision, args.dry_run)));
  server.registerTool("get_started", {
    description: "Start from a product, reference video or owned recording. Check actual local rendering capabilities, show available examples and three original directions, ask only missing questions, and explain free vs quoted steps. No generation or credits.",
    inputSchema: getStartedInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async args => {
    try { const data = await getLocalStarted(store, args); return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
    catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
  });
  for (const name of ["make-video", "remix", "hooks", "improve"] as const) server.registerPrompt(name, {
    title: { "make-video": "Make your first product film", remix: "Make an original film from a reference structure", hooks: "Compare three hook openings", improve: "Review and improve your film" }[name],
    argsSchema: { brief: z.string().max(10000).optional() },
  }, args => ({ messages: [{ role: "user", content: { type: "text", text: agentPrompt(name, args.brief) } }] }));
}
