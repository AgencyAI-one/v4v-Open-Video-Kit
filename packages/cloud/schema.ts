import { z } from "zod";

const fields = z.record(z.string().max(200), z.unknown());
export const generationRequestSchema = z.object({ source: z.enum(["lab", "studio"]), model: z.string().min(1).max(200).optional(), input: fields, parameters: fields.optional() }).strict();
export const cloudBudgetId = z.string().regex(/^budget_[a-f\d]{24}$/);
export const cloudTaskId = z.string().regex(/^task_[a-f\d]{24}$/);
export const cloudOperationId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/);
export const cloudCredits = z.number().finite().positive().max(1_000_000).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 1e-7, "Use at most two decimal places.");
export const cloudBudgetSchema = z.object({ budget_id: cloudBudgetId, name: z.string(), max_credits: cloudCredits, credits_committed: z.number().nonnegative(), credits_used: z.number().nonnegative(), credits_available: z.number(), closed: z.boolean() }).passthrough();
export const cloudQuoteSchema = z.object({ source: z.enum(["lab", "studio"]), credits_estimated: z.number().finite().nonnegative(), credits_reserved: z.literal(0), generates: z.literal(false), budget_supported: z.boolean(), quote_token: z.string().max(2048).optional(), expires_at: z.string().datetime().optional() }).passthrough();
export const cloudResultSchema = z.object({ file_id: z.string().regex(/^[a-f\d]{24}$/), type: z.enum(["image", "video", "audio"]), url: z.string().url().max(8192), content_type: z.string().optional(), size: z.number().int().nonnegative().optional(), expires_at: z.string().optional() }).passthrough();
export const cloudTaskSchema = z.object({ task_id: cloudTaskId, project_id: z.string().regex(/^[a-f\d]{24}$/), status: z.enum(["queued", "processing", "completed", "failed", "cancelled"]), credits_reserved: z.number().nonnegative(), credits_used: z.number().nonnegative().optional(), budget_id: cloudBudgetId.optional(), max_credits: cloudCredits.optional(), hard_credit_ceiling: z.boolean().optional(), results: z.array(z.unknown()).optional(), error: fields.optional() }).passthrough();
export const shotSubmissionSchema = z.object({ project_id: z.string().min(1).max(100), revision: z.number().int().nonnegative(), clip_id: z.string().min(1).max(100), operation_id: cloudOperationId, request: generationRequestSchema, budget_id: cloudBudgetId, max_credits: cloudCredits, quote_token: z.string().min(1).max(2048) }).strict();
export type GenerationRequest = z.infer<typeof generationRequestSchema>;
export type CloudTask = z.infer<typeof cloudTaskSchema>;
export type CloudResult = z.infer<typeof cloudResultSchema>;
export type ShotSubmission = z.infer<typeof shotSubmissionSchema>;

export function getCloudGuide() {
  return {
    version: 1, configuration: { key: "V4V_API_KEY (environment only)", baseUrl: "V4V_CLOUD_BASE_URL (default https://v4v.ai)", credentialsInProjects: false },
    workflow: ["Discover enabled models and exact schemas.", "Quote the exact model, input and parameters; no generation starts.", "Create or reuse a server budget already approved by the user.", "Generate a planned shot with budget_id, max_credits, quote_token and a stable operation_id.", "On an uncertain network response, retry exactly the same operation. Do not create another paid attempt.", "Poll the recorded attempt at least five seconds apart; refresh completed results to renew signed URLs without generating.", "Resolve a selected result into the current local revision. Source bytes are downloaded/probed before one atomic timeline update."],
    payment: { explicitRequestRequired: true, keyIsApproval: false, cumulativeCeiling: "server account ledger, shared across clients", tokenPricedChat: false, automaticPaidRetry: false, automaticModelFallback: false },
    recovery: { offline: "Continue local edits/render with existing assets. Planned/failed shots remain labelled placeholders; use authorized local media as a fallback.", conflict: "Read the new revision; the recorded Cloud task and downloaded source survive. Resolve deliberately without generating again.", closedBudget: "Admitted tasks may finish; waiting tasks cannot reserve new credits.", terminalFailure: "Report actual credits_used and failure. A replacement is a separately requested paid attempt." },
    limits: { resultBytes: 100 * 1024 ** 2, minimumPollSeconds: 5, quoteSeconds: 300, resultTypes: ["image", "video"], importsSecrets: false },
    schemas: { request: z.toJSONSchema(generationRequestSchema), shotSubmission: z.toJSONSchema(shotSubmissionSchema) },
  };
}
