import { getStartedGuide, type getStartedInputSchema } from "../core/agent-guide.js";
import type { z } from "zod";
import { doctor } from "./doctor.js";
import { listProductExamples } from "./product-examples.js";
import type { ProjectStore } from "./project-store.js";

export async function getLocalStarted(store: ProjectStore, input: z.input<typeof getStartedInputSchema> = {}) {
  const [health, projects, examples] = await Promise.all([doctor(), store.list(), listProductExamples()]);
  return { ...getStartedGuide(input, { kind: "local", renderReady: health.ok, projectCount: projects.length, captureAvailable: health.capture.available, phoneUploadAvailable: false, paidAnalysisAvailable: false, credits: null, galleryRecipeIds: examples.filter(e => e.kind === "recipes").map(e => e.id) }),
    checks: health.checks, engineVersion: health.engineVersion,
    account: "Local editing needs no account. A separately connected V4V server can report its actual balance and quote optional generation; this local server cannot infer that balance." };
}
