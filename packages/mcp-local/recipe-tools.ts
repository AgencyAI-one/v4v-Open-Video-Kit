import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PRODUCT_TYPES, recipeIdSchema } from "../core/product-recipe.js";
import { recipeRemixInputSchema } from "../core/recipe-remix.js";
import { referenceOptionsSchema } from "../core/reference-style.js";
import { referenceVideoReviewSchema, getReferenceVideoGuide } from "../core/reference-video.js";
import { ProductRecipeStore } from "../local/product-recipes.js";
import type { ProjectStore } from "../local/project-store.js";
import { inside } from "../local/files.js";
import { errorResult } from "../local/errors.js";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }, edit = { ...read, readOnlyHint: false };
async function result(action: () => Promise<unknown>) {
  try { const data = await action() as Record<string, unknown>; return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
  catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
}
export function registerRecipeTools(server: McpServer, projects: ProjectStore) {
  const recipes = new ProductRecipeStore(projects.root);
  server.registerTool("list_product_recipes", { description: "Discover original product film structures for an idea or product without a reference. These are editable recipes, not finished user films. No generation or credits.", inputSchema: { product_type: z.enum(PRODUCT_TYPES).optional() }, annotations: read }, args => result(async () => ({ recipes: recipes.list().filter(r => !args.product_type || r.productTypes.includes(args.product_type)) })));
  server.registerTool("get_reference_video_guide", { description: "Read the semantic reference review contract, evidence requirements, private OCR/transcript boundary and original remix workflow.", inputSchema: {}, annotations: read }, () => result(async () => getReferenceVideoGuide()));
  server.registerTool("analyze_reference_video", { description: "Measure an authorized video and collect actual frame evidence for a FREE agent-reviewed recipe. Returns needs_review, not invented semantic understanding. Inspect every frame with get_reference_frame, listen to audio, then submit review_reference_video. Social page URLs require an uploaded file. Stable reference_id makes retries idempotent.", inputSchema: { reference_id: id, source: z.discriminatedUnion("type", [z.object({ type: z.literal("file"), file: z.string().min(1).max(2000) }).strict(), z.object({ type: z.literal("video"), url: z.string().url().max(4000) }).strict()]), options: referenceOptionsSchema.optional() }, annotations: { ...edit, openWorldHint: true } }, (args, extra) => result(async () => {
    const source = args.source.type === "file" ? { type: "file" as const, file: await inside(projects.root, args.source.file) } : args.source;
    return recipes.analyze(args.reference_id, source, args.options, extra.signal);
  }));
  server.registerTool("review_reference_video", { description: "Save an evidence-cited semantic review and derive a reusable recipe. Every shot needs an inspected frame; OCR/transcript remain private. Use registered technique IDs, original template choices and explicit unknowns for unheard speech or unmeasured BPM. No model call or credits.", inputSchema: { reference_id: id, review: referenceVideoReviewSchema }, annotations: edit }, args => result(() => recipes.review(args.reference_id, args.review)));
  server.registerTool("get_reference_recipe", { description: "Read an original library recipe or a reviewed private reference recipe. Contains structure and abstract style, no source footage, OCR, transcript or music. Omit reference_id for a library recipe.", inputSchema: { recipe_id: recipeIdSchema, reference_id: id.optional() }, annotations: read }, args => result(() => recipes.get(args.recipe_id, args.reference_id)));
  server.registerTool("remix_from_recipe", { description: "Propose an editable product film using the user's original copy, verified facts and owned media. Preserves manual edits and narration; genuine word times align cuts when supplied. Defaults to dry_run=true. Review operations and actual frames before applying at the same revision. No paid generation.", inputSchema: { project_id: id, revision: z.number().int().positive(), recipe_id: recipeIdSchema, reference_id: id.optional(), input: recipeRemixInputSchema, dry_run: z.boolean().default(true) }, annotations: edit }, args => result(() => recipes.remix(projects, args.recipe_id, args.project_id, args.revision, args.input, args.dry_run, args.reference_id)));
  server.registerResource("reference-video-guide", "v4v://reference-video", { title: "Reference recipes and original remixes", mimeType: "application/json" }, async uri => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(getReferenceVideoGuide()) }] }));
}
