import { access } from "node:fs/promises";
import path from "node:path";
import { getStartedGuide, type getStartedInputSchema } from "../core/agent-guide.js";
import { PRODUCT_RECIPES } from "../core/product-recipes.js";
import type { z } from "zod";
import { doctor } from "./doctor.js";
import { packageRoot } from "./render-host.js";
import type { ProjectStore } from "./project-store.js";

export async function getLocalStarted(store: ProjectStore, input: z.input<typeof getStartedInputSchema> = {}) {
  const [health, projects, examples] = await Promise.all([doctor(), store.list(), Promise.all(PRODUCT_RECIPES.map(async recipe => {
    try { await access(path.join(packageRoot, "library/recipes", recipe.id, "preview.mp4")); await access(path.join(packageRoot, "library/recipes", recipe.id, "example.json")); return recipe.id; }
    catch { return undefined; }
  }))]);
  return { ...getStartedGuide(input, { kind: "local", renderReady: health.ok, projectCount: projects.length, captureAvailable: health.capture.available, phoneUploadAvailable: false, paidAnalysisAvailable: false, credits: null, galleryRecipeIds: examples.filter((id): id is string => Boolean(id)) }),
    checks: health.checks, engineVersion: health.engineVersion,
    account: "Local editing needs no account. A separately connected V4V server can report its actual balance and quote optional generation; this local server cannot infer that balance." };
}
