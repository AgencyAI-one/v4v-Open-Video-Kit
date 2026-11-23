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
  loopToFit: z.boolean().default(false),
  crossfadeSeconds: z.number().min(.1).max(2).default(.65),
}).strict();
export function getMusicTrack(id: string) {
  musicTrackIdSchema.parse(id); return MUSIC_TRACKS.find(track => track.id === id)!;
}

/** Pure plan shared by local Studio and the hosted editor. Source bytes are verified by the host. */
export function planLibraryMusic(timeline: Timeline, musicId: string, assetId: string, raw: z.input<typeof addMusicInputSchema> = {}, sourceDuration?: number) {
  const input = addMusicInputSchema.parse(raw), music = getMusicTrack(musicId);
  const track = timeline.tracks.find(t => t.id === input.trackId);
  if (!track || track.kind !== "audio" || track.locked || track.hidden || track.muted) throw new Error("Choose an unlocked, visible, unmuted audio layer.");
  const end = timelineDuration(timeline), available = Math.min(music.duration, sourceDuration ?? music.duration);
  const length = input.duration ?? (input.loopToFit ? end - input.start : Math.min(available - input.sourceStart, end - input.start));
  if (length < .04 || input.start + length > end + .001 || available - input.sourceStart + 1e-8 < .04 || !input.loopToFit && input.sourceStart + length > available + .001) {
    throw new Error(input.loopToFit ? "Choose a music range inside the film and a valid starting point in the track." : "Choose a music excerpt inside both the film and the track. Enable loopToFit to repeat it with crossfades.");
  }
  const requested = input.loopToFit ? length : Math.min(length, available - input.sourceStart);
  if (timeline.clips.some(c => c.trackId === track.id && c.start < input.start + requested && c.start + c.duration > input.start)) throw new Error("This range already has music. Choose an empty audio layer or remove the old music explicitly.");

  const operations = [];
  let start = 0, trimStart = input.sourceStart, incoming = 0;
  while (requested - start > 1e-8) {
    const duration = Math.min(requested - start, available - trimStart);
    const seam = requested - start - duration > 1e-8 ? Math.min(input.crossfadeSeconds, duration / 3, available / 3) : 0;
    if (duration < .04) throw new Error("The remaining music excerpt is shorter than a renderable clip.");
    const clip = clipSchema.parse({
      id: newId(), kind: "audio", trackId: track.id, assetId, name: music.name.en, start: input.start + start,
      duration, trimStart, sourceDuration: sourceDuration ?? music.duration, volume: input.volume,
      fadeIn: incoming || Math.min(.08, duration / 4), fadeOut: seam || Math.min(.65, duration / 3),
    });
    operations.push({ type: "add_clip" as const, clip });
    if (operations.length > 100) throw new Error("Keep each music plan within 100 excerpts.");
    start += duration - seam;
    incoming = seam;
    trimStart = 0;
  }
  return { music: { id: music.id, name: music.name, bpm: music.bpm, license: music.license }, operations, timeline: applyEditorOperations(timeline, operations), musicClipId: operations[0].clip.id, musicClipIds: operations.map(op => op.clip.id),
    next_suggestions: [{ id: "duck-music", title: "Keep the voice clear", reason: "Choose the actual voice clips, measure the voice/music balance, then apply and listen to the proposed ducking.", tool: "propose_editor_audio_ducking", price: { kind: "free" as const, credits: 0 as const }, requiresUserChoice: true as const }] };
}
