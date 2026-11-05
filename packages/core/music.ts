import { z } from "zod";
import { clipSchema, newId, timelineDuration, type Timeline } from "./schema.js";
import { applyEditorOperations } from "./operations.js";
import { MUSIC_TRACKS } from "./music-manifest.js";
export { MUSIC_TRACKS };
export const musicTrackIdSchema = z.enum(["clear-step", "pocket-circuit", "open-lane"]);
export const addMusicInputSchema = z.object({
  trackId: z.string().min(1).max(100).default("music"), start: z.number().min(0).max(600).default(0),
  duration: z.number().min(.04).max(600).optional(), sourceStart: z.number().min(0).max(600).default(0),
  volume: z.number().min(.01).max(1).default(.25),
}).strict();
export function getMusicTrack(id: string) {
  musicTrackIdSchema.parse(id); return MUSIC_TRACKS.find(track => track.id === id)!;
}

/** Pure plan shared by local Studio and the hosted editor. Source bytes are verified by the host. */
export function planLibraryMusic(timeline: Timeline, musicId: string, assetId: string, raw: z.input<typeof addMusicInputSchema> = {}, sourceDuration?: number) {
  const input = addMusicInputSchema.parse(raw), music = getMusicTrack(musicId);
  const track = timeline.tracks.find(t => t.id === input.trackId);
  if (!track || track.kind !== "audio" || track.locked || track.hidden || track.muted) throw new Error("Choose an unlocked, visible, unmuted audio layer.");
  const duration = input.duration ?? Math.min(music.duration - input.sourceStart, timelineDuration(timeline) - input.start);
  if (duration < .04 || input.start + duration > timelineDuration(timeline) + .001 || input.sourceStart + duration > music.duration + .001) throw new Error("Choose a music excerpt inside both the film and the track. These finite tracks are not seamless loops.");
  if (timeline.clips.some(c => c.trackId === track.id && c.start < input.start + duration && c.start + c.duration > input.start)) throw new Error("This range already has music. Choose an empty audio layer or remove the old music explicitly.");
  const clip = clipSchema.parse({ id: newId(), kind: "audio", trackId: track.id, assetId, name: music.name.en, start: input.start, duration, trimStart: input.sourceStart, sourceDuration: sourceDuration ?? music.duration, volume: input.volume, fadeIn: Math.min(.08, duration / 4), fadeOut: Math.min(.65, duration / 3) });
  const operations = [{ type: "add_clip" as const, clip }];
  return { music: { id: music.id, name: music.name, bpm: music.bpm, license: music.license }, operations, timeline: applyEditorOperations(timeline, operations), musicClipId: clip.id,
    next_suggestions: [{ id: "duck-music", title: "Keep the voice clear", reason: "Choose the actual voice clips, measure the voice/music balance, then apply and listen to the proposed ducking.", tool: "propose_editor_audio_ducking", price: { kind: "free" as const, credits: 0 as const }, requiresUserChoice: true as const }] };
}
