import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ProjectStore } from "../local/project-store.js";
import { errorResult, KitError } from "../local/errors.js";
import { SpeechService } from "./service.js";
import { getSpeechGuide } from "./guide.js";
import { speechId, voiceRequestSchema, transcribeRequestSchema } from "./schema.js";
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const write = { ...read, readOnlyHint: false };
async function result(action: () => Promise<unknown>) { try { const data = await action() as Record<string, unknown>; return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; } catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; } }
export function registerSpeechTools(server: McpServer, store: ProjectStore) {
  const speech = new SpeechService(store.root), run = { run_id: speechId }, project = { project_id: speechId, revision: z.number().int().positive() };
  server.registerTool("get_speech_guide", { description: "Read optional local TTS/STT setup, model licenses, exact schemas, timing and quality limitations. No downloads or inference.", inputSchema: {}, annotations: read }, () => result(async () => getSpeechGuide()));
  server.registerTool("get_speech_capabilities", { description: "Verify installed speech model hashes and Python runtime. Does not install or download anything.", inputSchema: {}, annotations: read }, () => result(() => speech.status()));
  server.registerTool("synthesize_editor_voice", { description: "Start/resume a local Ukrainian or English voice WAV with a stable operation ID. Select an installed voice from get_speech_capabilities; model and language must match. Free local CPU, no model downloads. Read the speech guide first; poll get_speech_run every ≥5 seconds. No invented word timestamps.", inputSchema: voiceRequestSchema.shape, annotations: write }, args => result(() => speech.voice(args)));
  server.registerTool("transcribe_editor_media", { description: "Transcribe actual project audio/video using installed local Whisper. Source-time word estimates; no timeline write. Supports uk/en. Stable operation ID; poll get_speech_run every ≥5 seconds.", inputSchema: { ...transcribeRequestSchema.shape, project_id: speechId, asset_id: z.string().max(100) }, annotations: write }, args => result(async () => {
    const { project_id, asset_id, ...input } = args, p = await store.get(project_id), asset = p.assets.find(asset => asset.id === asset_id);
    if (!asset) throw new KitError("MISSING_ASSET", "Audio/video source is missing.");
    return speech.transcribe(input, { asset, file: await store.assetPath(p, asset_id, true) });
  }));
  server.registerTool("get_speech_run", { description: "Read durable local speech progress, WAV metadata or actual transcript/word probabilities. Never starts another inference.", inputSchema: run, annotations: read }, args => result(() => speech.get(args.run_id)));
  server.registerTool("cancel_speech_run", { description: "Cancel an active local speech operation when requested. Preserves terminal results.", inputSchema: run, annotations: write }, args => result(() => speech.cancel(args.run_id)));
  server.registerTool("import_editor_voice", { description: "Attach a completed, hash-verified WAV to the project at its current revision. Preserves the timeline; add the audio clip explicitly. Conflicts retain the result and need no new synthesis.", inputSchema: { ...run, ...project }, annotations: write }, args => result(() => speech.attach(store, args.run_id, args.project_id, args.revision)));
  server.registerTool("apply_speech_captions", { description: "Add genuine recognized word timestamps to the matching source clip. Verifies source hash and maps through current trim/speed. Requires current revision; review recognized words before publication.", inputSchema: { ...run, ...project, source_clip_id: z.string().max(100) }, annotations: { ...write, idempotentHint: false } }, args => result(() => speech.captions(store, args.run_id, args.project_id, args.revision, args.source_clip_id)));
  server.registerResource("speech-guide", "v4v://speech", { title: "Local speech and word timings", mimeType: "application/json" }, async uri => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(getSpeechGuide()) }] }));
}
