import { z } from "zod";

const tag = z.string().trim().max(300).refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value), "Tags cannot contain control characters.").default("");
export const audioMetadataSchema = z.object({
  title: tag,
  artist: tag,
  album: tag,
  albumArtist: tag,
  composer: tag,
  year: z.string().regex(/^(?:\d{4})?$/, "Use a four-digit year.").default(""),
  track: z.string().regex(/^(?:[1-9]\d{0,3}(?:\/[1-9]\d{0,3})?)?$/, "Use a track number such as 1 or 1/12.").default(""),
  genre: tag,
  comment: z.string().trim().max(2000).refine(value => !value.includes("\0"), "Comments cannot contain null characters.").default(""),
  copyright: tag,
}).strict();
export const audioSettingsSchema = z.object({
  metadata: audioMetadataSchema.prefault({}),
  coverAssetId: z.string().min(1).max(100).regex(/^[a-zA-Z0-9:_-]+$/).optional(),
  voiceMastering: z.object({ trackId: z.string().min(1).max(100) }).strict().optional(),
  bitrateKbps: z.union([z.literal(96), z.literal(128), z.literal(192), z.literal(256), z.literal(320)]).default(128),
}).strict();
export type AudioSettings = z.infer<typeof audioSettingsSchema>;
export type AudioMetadata = z.infer<typeof audioMetadataSchema>;
export const editorExportFormatSchema = z.enum(["webm", "mp3", "mp4-cover"]);
export type EditorExportFormat = z.infer<typeof editorExportFormatSchema>;
export type AudioExportFormat = Exclude<EditorExportFormat, "webm">;

export function audioExportFilename(title: string, format: AudioExportFormat) {
  return `${title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 100) || "audiobook"}.${format === "mp3" ? "mp3" : "mp4"}`;
}
