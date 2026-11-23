import { nextSuggestions } from "../core/agent-guide.js";
import { mkdir } from "node:fs/promises";
import { productRecipeSchema, recipeIdSchema, type ProductRecipe } from "../core/product-recipe.js";
import { getProductRecipe, PRODUCT_RECIPES } from "../core/product-recipes.js";
import { planRecipeRemix, type RecipeRemixInput } from "../core/recipe-remix.js";
import { referenceVideoReviewSchema, recipeFromVideoReview, referenceProvenanceUrlSchema } from "../core/reference-video.js";
import { ReferenceStyleStore, readReferenceBytes } from "./reference-style.js";
import { ProjectStore } from "./project-store.js";
import { atomicWrite, fileLock, hashBytes, inside, jsonBytes, readJson } from "./files.js";
import { KitError } from "./errors.js";

export class ProductRecipeStore {
  readonly references: ReferenceStyleStore;
  constructor(readonly root: string) { this.references = new ReferenceStyleStore(root); }
  list() { return PRODUCT_RECIPES.map(recipe => structuredClone(recipe)); }
  async get(id: string, referenceId?: string) {
    recipeIdSchema.parse(id);
    if (!referenceId) return getProductRecipe(id);
    const directory = await this.references.directory(referenceId), record = await readJson(await inside(directory, `recipes/${id}.json`), 1024 * 1024) as { recipe: unknown; sha256: string; reviewSha256: string };
    const recipe = productRecipeSchema.parse(record.recipe), analysis = await this.references.get(referenceId);
    if (recipe.id !== id || hashBytes(jsonBytes(recipe)) !== record.sha256 || recipe.origin.kind !== "reviewed-reference" || recipe.origin.analysisSha256 !== analysis.analysisSha256 || recipe.origin.referenceSha256 !== analysis.analysis.source.sha256) throw new KitError("INVALID_INPUT", "Saved recipe identity, content or provenance changed.");
    const review = await readJson(await inside(directory, `recipes/review-${record.reviewSha256}.json`), 4 * 1024 * 1024);
    if (record.reviewSha256 !== recipe.origin.reviewSha256 || hashBytes(jsonBytes(review)) !== record.reviewSha256) throw new KitError("INVALID_INPUT", "Saved recipe review changed.");
    const expected = recipeFromVideoReview(analysis.analysis, review, { analysisSha256: analysis.analysisSha256, reviewSha256: record.reviewSha256, reviewedAt: recipe.origin.reviewedAt });
    if (hashBytes(jsonBytes(expected)) !== record.sha256) throw new KitError("INVALID_INPUT", "Recipe differs from its reviewed structure.");
    return recipe;
  }
  async provenance(referenceId: string) {
    await this.references.get(referenceId);
    try {
      const value = await readJson(await inside(await this.references.directory(referenceId), "provenance.json"), 8192) as { sourceUrl: string; recordedAt: string };
      return { sourceUrl: referenceProvenanceUrlSchema.parse(value.sourceUrl), recordedAt: value.recordedAt };
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  }
  async privateReview(recipeId: string, referenceId: string) {
    const recipe = await this.get(recipeId, referenceId);
    if (recipe.origin.kind !== "reviewed-reference") throw new KitError("INVALID_INPUT", "Choose a reviewed reference recipe.");
    const file = await inside(await this.references.directory(referenceId), `recipes/review-${recipe.origin.reviewSha256}.json`);
    return { recipeId, referenceId, visibility: "private", review: referenceVideoReviewSchema.parse(await readJson(file, 4 * 1024 * 1024)), provenance: await this.provenance(referenceId) };
  }
  async analyze(id: string, source: Parameters<ReferenceStyleStore["analyze"]>[1], options?: Parameters<ReferenceStyleStore["analyze"]>[2], signal?: AbortSignal, provenanceUrl?: string) {
    const sourceUrl = provenanceUrl === undefined ? undefined : referenceProvenanceUrlSchema.parse(provenanceUrl);
    if (source.type === "page") throw new KitError("INVALID_INPUT", "Upload the reference video or use its direct media URL. A page screenshot is not a video reference.");
    if (source.type !== "file" && /(^|\.)(instagram\.com|tiktok\.com)$/i.test(new URL(source.url).hostname)) throw new KitError("INVALID_INPUT", "Upload the authorized video file; social-page downloading is not part of this workflow.", 422, { nextAction: "upload_reference" });
    const result = await this.references.analyze(id, source, options, signal);
    if (result.analysis.source.kind !== "video") throw new KitError("INVALID_INPUT", "Choose a complete reference video of at most 600 seconds.");
    if (sourceUrl) {
      const directory = await this.references.directory(id), file = await inside(directory, "provenance.json");
      await fileLock(`${file}.lock`, async () => {
        try { const saved = await readJson(file, 8192) as { sourceUrl: string }; if (saved.sourceUrl !== sourceUrl) throw new KitError("CONFLICT", "This reference already has a different provenance link.", 409); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; await atomicWrite(file, jsonBytes({ sourceUrl, recordedAt: new Date().toISOString() })); }
      });
    }
    return { ...result, provenance: await this.provenance(id), status: "needs_review" as const, next: result.analysis.source.duration < 3
      ? "Inspect the evidence frames. Saving a reusable product recipe requires a reference of at least three seconds."
      : "Inspect the evidence frames and submit review_reference_video. No semantic recipe has been inferred from pixel measurements." };
  }
  async review(id: string, input: unknown) {
    const review = referenceVideoReviewSchema.parse(input), { analysis, analysisSha256 } = await this.references.get(id);
    if (analysis.source.kind !== "video" || analysis.source.duration < 3) throw new KitError("INVALID_INPUT", "Saving a reusable product recipe requires a reference video of at least three seconds.", 422);
    for (const frame of review.inspectedFrames) if ((await this.references.frame(id, frame.time)).sha256 !== frame.sha256) throw new KitError("INVALID_INPUT", "The review cites a different reference frame.");
    const reviewSha256 = hashBytes(jsonBytes(review)), directory = await this.references.directory(id);
    if (hashBytes(await readReferenceBytes(await inside(directory, "source.bin"))) !== analysis.source.sha256) throw new KitError("INVALID_INPUT", "Reference source changed before review.");
    const recipeId = `reference-${reviewSha256.slice(0, 32)}`;
    return fileLock(await inside(directory, `recipes/${recipeId}.lock`), async () => {
      try { return await this.get(recipeId, id); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      const recipe = recipeFromVideoReview(analysis, review, { analysisSha256, reviewSha256, reviewedAt: new Date().toISOString() });
      await mkdir(await inside(directory, "recipes"), { recursive: true });
      await atomicWrite(await inside(directory, `recipes/review-${reviewSha256}.json`), jsonBytes(review));
      await atomicWrite(await inside(directory, `recipes/${recipe.id}.json`), jsonBytes({ recipe, sha256: hashBytes(jsonBytes(recipe)), reviewSha256 }));
      return recipe;
    });
  }
  async remix(projects: ProjectStore, id: string, projectId: string, revision: number, input: RecipeRemixInput, dryRun = true, referenceId?: string) {
    const recipe = await this.get(id, referenceId);
    return remixProjectFromRecipe(projects, projectId, revision, recipe, input, dryRun);
  }
}

export async function remixProjectFromRecipe(projects: ProjectStore, projectId: string, revision: number, recipe: ProductRecipe, input: RecipeRemixInput, dryRun = true) {
  const project = await projects.get(projectId);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Read the latest project revision before remixing.", 409);
  const plan = await planRecipeRemix(project.timeline, recipe, input, project.assets);
  return { projectId, revision, dryRun, ...plan, next_suggestions: nextSuggestions("assembled", input.language), ...(dryRun ? {} : { project: projects.view(await projects.edit(projectId, revision, plan.operations)) }) };
}
