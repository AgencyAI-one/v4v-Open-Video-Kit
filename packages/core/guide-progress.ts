import { z } from "zod";
import { startingPathSchema, type NextSuggestion } from "./agent-guide.js";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/);
export const improvementKinds = ["ui-crop", "text-layout", "hook-variants", "aspect-ratio", "library-music", "voice", "generated-music"] as const;
export const improvementProposalSchema = z.object({
  id, kind: z.enum(improvementKinds), title: z.string().trim().min(1).max(160), reason: z.string().trim().min(1).max(600),
  findingIds: z.array(id).min(1).max(20),
}).strict();
export const improvementProposalsSchema = z.array(improvementProposalSchema).min(1).max(3).refine(items => new Set(items.map(i => i.id)).size === items.length, "Suggestion IDs must be unique.");
export const guideProgressSchema = z.object({
  path: startingPathSchema, language: z.enum(["en", "uk"]),
  firstPreviewAt: z.string().datetime().optional(), firstExportAt: z.string().datetime().optional(), stoppedByUserAt: z.string().datetime().optional(),
  offers: z.array(z.object({
    iteration: z.number().int().min(0).max(1), operationId: id, requestHash: z.string().regex(/^[a-f0-9]{64}$/),
    timelineHash: z.string().regex(/^[a-f0-9]{64}$/), reviewHash: z.string().regex(/^[a-f0-9]{64}$/), createdAt: z.string().datetime(),
    suggestions: improvementProposalsSchema, chosenIds: z.array(id).max(3).optional(), chosenAt: z.string().datetime().optional(),
  }).strict()).max(2).default([]),
}).strict();
export type GuideProgress = z.infer<typeof guideProgressSchema>;
export type ImprovementProposal = z.infer<typeof improvementProposalSchema>;
export function pricedImprovement(proposal: ImprovementProposal): NextSuggestion {
  const tool = ({ "ui-crop": "edit_editor_project", "text-layout": "inspect_editor_text", "hook-variants": "build_hook_variants", "aspect-ratio": "edit_editor_project", "library-music": "add_library_music" } as Partial<Record<ImprovementProposal["kind"], string>>)[proposal.kind];
  return { id: proposal.id, title: proposal.title, reason: proposal.reason, ...(tool ? { tool } : {}),
    price: tool ? { kind: "free", credits: 0 } : { kind: "quote_required" }, requiresUserChoice: true };
}
type GuidedRun = { iteration: number; status: string; createdAt: string; onboarding?: GuideProgress };
export function guideProgressView(run: GuidedRun) {
  if (!run.onboarding) return undefined;
  const stopped = Boolean(run.onboarding.stoppedByUserAt) || run.iteration >= 2 || run.status === "completed";
  const offer = run.onboarding.offers.find(o => o.iteration === run.iteration);
  return { path: run.onboarding.path, reviewRound: run.iteration + 1, maxReviewRounds: 3, remainingRepairRounds: Math.max(0, 2 - run.iteration),
    stopReason: run.onboarding.stoppedByUserAt ? "user_done" : run.status === "completed" ? "delivered" : run.iteration >= 2 ? "round_limit" : null,
    next_suggestions: stopped ? [] : (offer?.suggestions || []).map(pricedImprovement), chosenIds: offer?.chosenIds || [],
    paidExecution: "Choosing a suggestion records intent only. Obtain an exact quote and spend authorization before executing a paid action." };
}

/** Aggregates contain no requests, account IDs, product copy, media or review notes. Runs are not people. */
export function guideCohortMetrics(runs: GuidedRun[]) {
  const cohort = runs.filter((run): run is GuidedRun & { onboarding: GuideProgress } => Boolean(run.onboarding));
  const median = (values: number[]) => { if (!values.length) return null; const sorted = values.sort((a, b) => a - b), middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; };
  const elapsed = (field: "firstPreviewAt" | "firstExportAt") => cohort.flatMap(run => { const at = run.onboarding[field], ms = at ? Date.parse(at) - Date.parse(run.createdAt) : -1; return ms >= 0 ? [ms] : []; });
  const offers = cohort.flatMap(run => run.onboarding.offers), offered = offers.reduce((n, o) => n + o.suggestions.length, 0), accepted = offers.reduce((n, o) => n + (o.chosenIds?.length || 0), 0);
  const previewTimes = elapsed("firstPreviewAt"), exportTimes = elapsed("firstExportAt");
  return { unit: "guided-runs", started: cohort.length, previewed: previewTimes.length, exported: exportTimes.length,
    exportRate: cohort.length ? exportTimes.length / cohort.length : null, medianTimeToFirstPreviewMs: median(previewTimes), medianTimeToFirstExportMs: median(exportTimes),
    suggestionsOffered: offered, suggestionsAccepted: accepted, suggestionAcceptanceRate: offered ? accepted / offered : null,
    stoppedByUser: cohort.filter(r => r.onboarding.stoppedByUserAt).length, reachedRoundLimit: cohort.filter(r => r.iteration === 2).length,
    limitation: "These are workflow runs, not unique humans or a completed beta. Recruit and evaluate actual participants separately." };
}
