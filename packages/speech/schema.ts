import { z } from "zod";
import { captionSchema } from "../core/schema.js";
export const speechId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/);
export const voiceRequestSchema = z.object({
  operation_id: speechId,
  text: z.string().trim().min(1).max(3000),
  language: z.enum(["uk", "en"]),
  model: z.enum(["piper-lada-uk", "piper-tetiana-uk", "piper-ljspeech-en"]).optional().describe("Must match language. If omitted: uk uses piper-lada-uk for compatibility; en uses piper-ljspeech-en. Install the selected model explicitly."),
}).strict().superRefine((input, ctx) => {
  if (input.model && (input.model === "piper-ljspeech-en") !== (input.language === "en")) ctx.addIssue({ code: "custom", path: ["model"], message: "The selected voice model does not support the requested language." });
});
/** Keep the legacy Ukrainian receipt's field order/default exactly unchanged. */
export function parseVoiceRequest(raw: unknown) {
  const input = voiceRequestSchema.parse(raw);
  return { ...input, model: input.model || (input.language === "en" ? "piper-ljspeech-en" : "piper-lada-uk") };
}
export const transcribeRequestSchema = z.object({ operation_id: speechId, language: z.enum(["uk", "en"]), model: z.literal("whisper-small").default("whisper-small"), reference_text: z.string().max(10000).optional() }).strict();
export const transcriptSchema = z.object({ language: z.enum(["uk", "en"]), text: z.string().max(50000), cues: z.array(captionSchema).max(400), words: z.array(z.object({ text: z.string().min(1).max(1000), start: z.number().nonnegative(), end: z.number().nonnegative(), probability: z.number().min(0).max(1) }).strict().refine(w => w.end > w.start)).max(10000), warnings: z.array(z.string().max(1000)).max(100), inference_seconds: z.number().nonnegative() }).strict();
export type SpeechTranscript = z.infer<typeof transcriptSchema>;
export const speechJobSchema = z.object({ id: speechId, requestHash: z.string(), kind: z.enum(["voice", "transcribe"]), model: z.string(), language: z.enum(["uk", "en"]), status: z.enum(["queued", "running", "completed", "failed", "cancelled"]), createdAt: z.string(), updatedAt: z.string(), pid: z.number().optional(), cancelRequested: z.boolean().optional(), source: z.object({ sha256: z.string(), duration: z.number(), assetId: z.string() }).strict().optional(), result: z.object({ file: z.string(), sha256: z.string(), bytes: z.number(), duration: z.number(), warnings: z.array(z.string()), transcript: transcriptSchema.optional(), comparison: z.object({ referenceWords: z.number(), errors: z.number(), wer: z.number() }).optional() }).strict().optional(), error: z.object({ code: z.string(), message: z.string() }).strict().optional() }).strict();
export type SpeechJob = z.infer<typeof speechJobSchema>;
export function compareTranscript(reference: string, actual: string) {
  const words = (text: string) => text.toLocaleLowerCase("uk").normalize("NFC").match(/[\p{L}\p{N}]+(?:[’'][\p{L}\p{N}]+)*/gu) || [];
  const a = words(reference), b = words(actual); if (!a.length || a.length > 2000 || b.length > 3000) return undefined;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  a.forEach((word, i) => { const next = [i + 1]; b.forEach((other, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(word !== other)))); row = next; });
  return { referenceWords: a.length, errors: row[b.length], wer: row[b.length] / a.length };
}
