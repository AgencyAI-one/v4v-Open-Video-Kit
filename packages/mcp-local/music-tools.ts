import { checkTimeline } from "../core/check.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MUSIC_TRACKS, addMusicInputSchema, musicTrackIdSchema } from "../core/music.js";
import { addLibraryMusic } from "../local/music.js";
import type { ProjectStore } from "../local/project-store.js";
import { errorResult } from "../local/errors.js";

export function registerMusicTools(server: McpServer, store: ProjectStore) {
  const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  server.registerTool("list_music_tracks", { description: "Three original V4V instrumental tracks, included under Apache-2.0 for free. Returns BPM, mood, finite duration, file hash and license. Preview before choosing; these tracks are not seamless loops.", inputSchema: {}, annotations: read }, async () => ({ content: [{ type: "text", text: JSON.stringify({ tracks: MUSIC_TRACKS }) }], structuredContent: { tracks: MUSIC_TRACKS } }));
  server.registerTool("add_library_music", { description: "Propose a licensed bundled music excerpt on an empty audio layer. Defaults to dry_run; apply imports the real audio and updates the saved revision atomically. No credits. Keep the voice clear with propose_editor_audio_ducking, then listen before applying that proposal.", inputSchema: { project_id: z.string().min(1).max(100), revision: z.number().int().positive(), music_id: musicTrackIdSchema, input: addMusicInputSchema.optional(), dry_run: z.boolean().default(true), return: z.enum(["full", "summary"]).default("full") }, annotations: { ...read, readOnlyHint: false } }, async args => {
    try { const value = await addLibraryMusic(store, args.project_id, args.revision, args.music_id, args.input, args.dry_run);
      const data = args.return === "summary" ? { projectId: value.projectId, revision: value.project?.revision ?? value.revision, dryRun: value.dryRun, createdClipIds: [value.musicClipId], changedClipIds: [], issues: value.project ? checkTimeline(value.project.timeline, value.project.media.map(media => media.id)).issues : [] } : value;
      return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data }; }
    catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data }; }
  });
}
