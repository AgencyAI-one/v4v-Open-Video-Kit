import { guideProgressSchema } from "./guide-progress.js";
import { techniqueIdSchema } from "./techniques.js";
import { productionDefaultsSchema, videoLanguageSchema } from "./production-defaults.js";
import { z } from "zod";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), text = z.string().trim().min(1).max(10000);
const ids = z.array(id).max(100).default([]);
export const FACTORY_STAGES = ["brief", "sources", "script", "facts", "storyboard", "assembly", "frame-review", "judgement", "release"] as const;
export function canRepairFactoryStage(current: typeof FACTORY_STAGES[number], target: typeof FACTORY_STAGES[number]) {
  const currentIndex = FACTORY_STAGES.indexOf(current);
  return currentIndex >= 5 || target === "brief" && currentIndex > 0;
}
export const FACTORY_ROLES = [
  { stage: "brief", role: "director", output: "brief.json" },
  { stage: "sources", role: "researcher", output: "sources.json" },
  { stage: "script", role: "writer", output: "script.json" },
  { stage: "facts", role: "fact-checker", output: "facts.json" },
  { stage: "storyboard", role: "storyboard-artist", output: "storyboard.json" },
  { stage: "assembly", role: "editor", output: "assembly.json" },
  { stage: "frame-review", role: "frame-critic", output: "review.json" },
  { stage: "judgement", role: "judge", output: "judgement.json" },
  { stage: "release", role: "release-qa", output: "release.json" },
] as const;
export const factoryBriefSchema = z.object({ purpose: text, audience: text, message: text, cta: text, language: videoLanguageSchema, aspect: z.enum(["9:16", "16:9", "1:1", "4:5"]), duration: z.number().positive().max(600), fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]), styles: z.array(id).min(1).max(3), assumptions: z.array(text).max(30).default([]), audio: z.enum(["silent", "supplied", "speech"]), maxCredits: z.number().nonnegative().default(0) }).strict();
export const factorySourcesSchema = z.object({ sources: z.array(z.object({ id, location: text, excerpt: text, observedAt: z.string().datetime(), rights: z.enum(["unknown", "owned", "licensed", "user-supplied"]), assetIds: z.array(z.string().max(100)).max(100).default([]) }).strict()).max(100), gaps: z.array(text).max(30).default([]) }).strict();
export const factoryScriptSchema = z.object({ title: text, scenes: z.array(z.object({ id, purpose: text, onScreen: z.string().max(10000), voiceover: z.string().max(10000), claimIds: ids, sourceIds: ids }).strict()).min(1).max(100) }).strict();
export const factoryFactsSchema = z.object({ claims: z.array(z.object({ id, statement: text, status: z.enum(["verified", "omitted"]), sourceIds: ids, evidence: text, checkedAt: z.string().datetime() }).strict()).max(200), approvedScript: factoryScriptSchema }).strict();
export const factoryStoryboardSchema = z.object({ styleId: id, scenes: z.array(z.object({ id, start: z.number().nonnegative(), duration: z.number().positive().max(600), visual: text, sourceIds: ids, techniqueIds: z.array(techniqueIdSchema).max(10), sound: z.string().max(2000) }).strict()).min(1).max(100) }).strict();
export const factoryAssemblySchema = z.object({ projectId: id, revision: z.number().int().nonnegative(), sceneClips: z.array(z.object({ sceneId: id, clipIds: z.array(id).min(1).max(100) }).strict()).min(1).max(100) }).strict();
export const factoryFindingSchema = z.object({ id, severity: z.enum(["P0", "P1"]), code: id, message: text, time: z.number().nonnegative(), clipId: id.optional() }).strict();
export const factoryFrameReviewSchema = z.object({ reviewer: text, inspectedTimes: z.array(z.number().nonnegative()).min(1).max(12), findings: z.array(factoryFindingSchema).max(100), notes: text }).strict();
export const factoryJudgementSchema = z.object({ reviewer: text, decision: z.enum(["accept", "repair", "draft"]), criteria: z.array(z.object({ criterion: text, passed: z.boolean(), evidence: text }).strict()).min(1).max(20), motionReviewed: z.boolean(), audioReviewed: z.boolean(), reviewEvidence: text, acceptedWarnings: z.array(z.object({ code: z.string().max(100), reason: text }).strict()).max(100) }).strict();
export const factorySubmissionSchema = z.discriminatedUnion("stage", [
  z.object({ stage: z.literal("brief"), artifact: factoryBriefSchema }).strict(),
  z.object({ stage: z.literal("sources"), artifact: factorySourcesSchema }).strict(),
  z.object({ stage: z.literal("script"), artifact: factoryScriptSchema }).strict(),
  z.object({ stage: z.literal("facts"), artifact: factoryFactsSchema }).strict(),
  z.object({ stage: z.literal("storyboard"), artifact: factoryStoryboardSchema }).strict(),
  z.object({ stage: z.literal("assembly"), artifact: factoryAssemblySchema }).strict(),
  z.object({ stage: z.literal("frame-review"), artifact: factoryFrameReviewSchema }).strict(),
  z.object({ stage: z.literal("judgement"), artifact: factoryJudgementSchema }).strict(),
]);
export type FactorySubmission = z.infer<typeof factorySubmissionSchema>;
export const factoryEvidenceSchema = z.object({ iteration: z.number().int().min(0).max(2), operationId: id, projectId: id, revision: z.number().int().nonnegative(), timelineHash: z.string(), frames: z.array(z.object({ time: z.number(), file: z.string(), sha256: z.string() }).strict()).min(1).max(12), contactSheet: z.string(), contactSheetSha256: z.string(), audio: z.object({ file: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/), duration: z.number().positive(), integratedLufs: z.number().finite().nullable(), truePeakDbtp: z.number().finite().nullable(), peakDbfs: z.number().finite().nullable(), rmsDbfs: z.number().finite().nullable(), silent: z.boolean() }).strict().optional(), checks: z.unknown() }).strict();
export const factoryRecordSchema = z.object({ stage: z.enum(FACTORY_STAGES), iteration: z.number().int().min(0).max(2), operationId: id, requestHash: z.string().regex(/^[a-f0-9]{64}$/), file: z.string().max(300), sha256: z.string().regex(/^[a-f0-9]{64}$/), createdAt: z.string().datetime(), additionalFiles: z.array(z.object({ file: z.string(), sha256: z.string() }).strict()).max(5).optional() }).strict();
export const factoryRunSchema = z.object({ format: z.literal("v4v-factory-run"), version: z.literal(1), id, request: text, revision: z.number().int().positive(), iteration: z.number().int().min(0).max(2), stage: z.enum(FACTORY_STAGES), status: z.enum(["active", "rendering", "completed", "draft"]), createdAt: z.string().datetime(), updatedAt: z.string().datetime(), records: z.array(factoryRecordSchema).max(30), active: z.partialRecord(z.enum(FACTORY_STAGES), id).default({}), repairReasons: z.array(text).max(2), onboarding: guideProgressSchema.optional(), brandKitId: id.optional(), productionDefaults: productionDefaultsSchema.optional(), evidence: factoryEvidenceSchema.optional(), exportId: id.optional() }).strict();
export type FactoryRun = z.infer<typeof factoryRunSchema>;
