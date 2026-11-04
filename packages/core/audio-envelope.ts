import { z } from "zod";

const pointSchema = z.object({ time: z.number().finite().min(0).max(7200), gain: z.number().finite().min(0).max(1) }).strict();
export const audioEnvelopeSchema = z.object({
  version: z.literal(1),
  sourceDuration: z.number().finite().min(.04).max(7200),
  timeOffset: z.number().finite().min(0).max(7200).default(0),
  purpose: z.enum(["manual", "ducking"]).optional(),
  points: z.array(pointSchema).min(2).max(2000),
}).strict().superRefine((envelope, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  if (envelope.points[0].time !== 0 || Math.abs(envelope.points.at(-1)!.time - envelope.sourceDuration) > 1e-6) fail("Audio automation must span its original duration, starting at zero.");
  if (envelope.timeOffset >= envelope.sourceDuration) fail("Audio automation offset must be inside its original duration.");
  if (envelope.points.some((p, i) => p.time > envelope.sourceDuration + 1e-6 || i > 0 && p.time <= envelope.points[i - 1].time)) fail("Audio automation points must be ordered and unique within their duration.");
});
export type AudioEnvelope = z.infer<typeof audioEnvelopeSchema>;

/** Linear gain only. Visual fades and opacity must never use audio automation. */
export function audioEnvelopeGain(envelope: AudioEnvelope | undefined, localTime: number) {
  if (!envelope) return 1;
  const time = localTime + envelope.timeOffset, points = envelope.points;
  if (time <= points[0].time) return points[0].gain;
  if (time >= points.at(-1)!.time) return points.at(-1)!.gain;
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >>> 1; if (points[mid].time <= time) lo = mid; else hi = mid; }
  const a = points[lo], b = points[hi];
  return a.gain + (b.gain - a.gain) * (time - a.time) / (b.time - a.time);
}
export function sliceAudioEnvelope(envelope: AudioEnvelope | undefined, offset: number) {
  return envelope ? { ...envelope, timeOffset: envelope.timeOffset + offset } : undefined;
}
/** Exact knots in clip-local time, including the new boundaries after a seek/slice. */
export function audioEnvelopePoints(envelope: AudioEnvelope, from: number, until: number) {
  return [{ time: from, gain: audioEnvelopeGain(envelope, from) },
    ...envelope.points.filter(p => p.time - envelope.timeOffset > from && p.time - envelope.timeOffset < until).map(p => ({ time: p.time - envelope.timeOffset, gain: p.gain })),
    { time: until, gain: audioEnvelopeGain(envelope, until) }];
}
/** Mono PCM gain samples for multiplication by the native mixer; bounded by its 30-second window. */
export function sampleAudioEnvelope(envelope: AudioEnvelope, from: number, frames: number, sampleRate: number) {
  if (!Number.isFinite(from) || from < 0 || !Number.isSafeInteger(frames) || frames < 1 || frames > 30 * 48000 || sampleRate !== 48000) throw new Error("Audio gain sampling requires a bounded 48 kHz window.");
  const points = audioEnvelopePoints(envelope, from, from + frames / sampleRate), result = new Float32Array(frames);
  let index = 0;
  for (let i = 0; i < frames; i++) {
    const time = from + i / sampleRate;
    while (index + 1 < points.length - 1 && points[index + 1].time <= time) index++;
    const a = points[index], b = points[index + 1]; result[i] = a.gain + (b.gain - a.gain) * (time - a.time) / (b.time - a.time);
  }
  return result;
}
