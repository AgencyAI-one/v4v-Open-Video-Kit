import { libraryRecipe } from "../core/reviewed-libraries.js";
import { techniqueExampleTimeline } from "../core/technique-example.js";
import { TECHNIQUES, techniqueIdSchema } from "../core/techniques.js";
import { ENGINE_VERSION } from "../core/version.js";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { emptyTimeline, timelineMediaIds, timelineSchema } from "../core/schema.js";
import { creativeLibrary } from "../core/library.js";
import { CREATIVE_STYLES } from "../core/library.js";
import { createStyleExample } from "./style-packs.js";
import { ProjectStore, type DiskProject, type ResolvedAsset } from "./project-store.js";
import { packageRoot, serveFile } from "./render-host.js";
import { inside, hashBytes } from "./files.js";
import { errorResult, KitError } from "./errors.js";
import { cancelExport, getExport, startExport, startHookExport, LOCAL_EXPORT_FORMATS } from "./jobs.js";
import { buildHookVariants, getHookBatch, type HookBatch } from "./hook-variants.js";
import { hookVariantsInputSchema } from "../core/hook-variants.js";
import { localLibrary, importLibraryMedia } from "./library-store.js";
import { exportProjectArchive, importProjectArchive, MAX_BUNDLE_BYTES } from "./bundle.js";
import { captureOptionsSchema, type CapturePorts } from "./capture.js";
import { captureCapability } from "./capture-host.js";
import { captureProjectSources } from "./capture-project.js";
import { inspectProjectSilence } from "./silence.js";
import { silenceOptionsSchema } from "../core/silence.js";
import { duckingOptionsSchema, duckingSelectionSchema } from "../core/ducking.js";
import { MUSIC_TRACKS, musicTrackIdSchema, addMusicInputSchema } from "../core/music.js";
import { addLibraryMusic } from "./music.js";
import { listProductExamples, bundledProductExampleDirectory, PRODUCT_EXAMPLE_FILES, listReferencePairs, bundledReferencePairFile, REFERENCE_PAIR_FILES } from "./product-examples.js";
import { inspectProjectDucking } from "./ducking.js";
import { SpeechService } from "../speech/service.js";
import { voiceRequestSchema, speechId } from "../speech/schema.js";
import { studioCloud } from "../cloud/studio.js";
import type { V4VCloudClient } from "../cloud/client.js";

const json = (res: ServerResponse, data: unknown, status = 200) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }); res.end(JSON.stringify(data)); };
async function body(req: IncomingMessage, limit = 10 * 1024 ** 2) {
  if (Number(req.headers["content-length"] || 0) > limit) throw new KitError("INVALID_INPUT", "Request exceeds its size limit.", 413);
  const chunks: Buffer[] = []; let size = 0;
  for await (const part of req) { const chunk = Buffer.from(part); size += chunk.length; if (size > limit) throw new KitError("INVALID_INPUT", "Request exceeds its size limit.", 413); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
const inputJson = async (req: IncomingMessage): Promise<unknown> => JSON.parse((await body(req)).toString("utf8"));
export async function startStudio(root: string, options: { port?: number; capturePorts?: CapturePorts; cloudClient?: V4VCloudClient } = {}) {
  const store = await new ProjectStore(root).init(), library = await localLibrary(store.root);
  const secret = randomBytes(32).toString("hex"), namespace = hashBytes(store.root).slice(0, 16);
  const speech = new SpeechService(store.root);
  let port = 0;
  const allProjects = async () => [{ project: await library.get("media"), store: library }, ...(await store.list()).map(project => ({ project, store }))];
  async function resolveAsset(id: string, project?: DiskProject): Promise<ResolvedAsset> {
    if (project?.assets.some(a => a.id === id)) return { asset: project.assets.find(a => a.id === id)!, file: await store.assetPath(project, id) };
    const matches = (await allProjects()).flatMap(({ project, store }) => project.assets.filter(a => id.startsWith("sha:") ? a.sha256 === id.slice(4) : a.id === id).map(asset => ({ project, store, asset })));
    if (!matches.length) throw new KitError("MISSING_ASSET", `Asset ${id} was not found.`, 404);
    if (new Set(matches.map(m => m.asset.sha256)).size !== 1) throw new KitError("INVALID_INPUT", "Ambiguous asset ID. Use the content ID from Library.");
    const match = matches[0]; return { asset: { ...match.asset, id }, file: await match.store.assetPath(match.project, match.asset.id) };
  }
  const mediaView = (item: ResolvedAsset) => ({ id: item.asset.id, name: item.asset.name, kind: item.asset.kind, duration: item.asset.duration, width: item.asset.width, height: item.asset.height, url: `/api/assets/${item.asset.sha256}` });
  const projectView = (project: DiskProject) => ({ ...store.view(project), media: project.assets.map(asset => mediaView({ asset, file: "" })) });
  const cloud = studioCloud(store, projectView, options.cloudClient);
  const hookOutputs = z.array(z.object({ file: z.string(), hookId: z.string(), poster: z.string().optional() }));
  const exportView = (job: Awaited<ReturnType<typeof getExport>>) => {
    const outputs = job.hookBatchId ? hookOutputs.safeParse(job.report?.outputs) : undefined;
    return { ...job, ...(job.status === "completed" ? { savedToLibrary: Boolean(job.assetId), filename: path.basename(job.output), sizeBytes: job.report?.bytes, downloadUrl: `/api/exports/${job.export_id}?download=1`, playbackUrl: `/api/exports/${job.export_id}`,
      ...(outputs?.success ? { variants: outputs.data.map((output, index) => ({ hookId: output.hookId, ...(output.poster ? { posterUrl: `/api/exports/${job.export_id}?variant=${index}&poster=1` } : {}), playbackUrl: `/api/exports/${job.export_id}?variant=${index}`, downloadUrl: `/api/exports/${job.export_id}?variant=${index}&download=1` })) } : {}) } : {}) };
  };
  const hookView = (batch: HookBatch) => ({ id: batch.id, sourceProjectId: batch.source.projectId, sourceRevision: batch.source.revision, openingSeconds: batch.openingFrames / batch.source.timeline.fps, audio: batch.audio,
    variants: batch.variants.map(v => ({ hookId: v.hookId, title: v.title, projectId: v.projectId, revision: v.snapshot?.revision || 1 })) });
  const server = createServer(async (req, res) => {
    try {
      const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!allowedHosts.includes(req.headers.host || "")) throw new KitError("INVALID_INPUT", "Invalid local Host header.", 403);
      const url = new URL(req.url || "/", `http://${req.headers.host}`), route = decodeURIComponent(url.pathname), method = req.method || "GET";
      const isApi = route.startsWith("/api/");
      if (isApi) {
        if (!(req.headers.cookie || "").split(";").some(cookie => cookie.trim() === `v4v_kit_${namespace}=${secret}`)) throw new KitError("INVALID_INPUT", "Open Studio in your browser to establish a local session.", 403);
        if (!["GET", "HEAD"].includes(method) && req.headers.origin !== url.origin) throw new KitError("INVALID_INPUT", "Local mutations require the Studio origin.", 403);
      }
      if (route === "/api/kit/config" && method === "GET") { const status = await speech.status(); json(res, { namespace, engineVersion: ENGINE_VERSION, cloud: { configured: cloud.configured }, speech: { voice: status.voice, voices: status.voices, transcription: status.transcription }, capture: { ...captureCapability(), ...(options.capturePorts ? { available: true } : {}) }, capabilities: { sharing: false, generation: cloud.configured, transcription: status.transcription, audioExport: true, accountLibrary: true } }); return; }
      const cloudResult = await cloud.handle(route, method, url, () => inputJson(req));
      if (cloudResult) { json(res, cloudResult.data, cloudResult.status); return; }
      if (route === "/api/kit/speech" && method === "POST") { json(res, await speech.voice(voiceRequestSchema.parse(await inputJson(req))), 202); return; }
      const speechRoute = route.match(/^\/api\/kit\/speech\/([a-zA-Z0-9_-]+)(?:\/(audio|import))?$/);
      if (speechRoute) {
        const [, id, action] = speechRoute;
        if (!action && method === "GET") { json(res, await speech.get(id)); return; }
        if (!action && method === "DELETE") { json(res, await speech.cancel(id)); return; }
        if (action === "audio" && ["GET", "HEAD"].includes(method)) { const audio = await speech.audio(id); await serveFile(req, res, audio.file, "audio/wav"); return; }
        if (action === "import" && method === "POST") {
          const audio = await speech.audio(id), project = await library.get("media"), existing = project.assets.find(asset => asset.id === audio.asset.id);
          if (!existing) await library.updateResolved(project.id, project.revision, project.timeline, [audio]);
          else if (existing.sha256 !== audio.asset.sha256) throw new KitError("CONFLICT", "Voice Library ID already refers to a different file.", 409);
          json(res, { media: mediaView(audio) }); return;
        }
      }
      if (route === "/api/video-editor/captions") {
        if (method === "GET" && url.searchParams.has("runId")) { const job = await speech.get(url.searchParams.get("runId")!); json(res, { runId: job.id, status: job.status === "completed" ? "succeeded" : job.status === "cancelled" ? "failed" : job.status, error: job.error?.message, cues: job.result?.transcript?.cues, warnings: job.result?.warnings }); return; }
        if (method === "GET" && url.searchParams.has("assetId")) { const source = await resolveAsset(url.searchParams.get("assetId")!); if (!source.asset.hasAudio) throw new KitError("INVALID_INPUT", "Select media containing speech."); json(res, { credits: 0, local: true }); return; }
        if (method === "POST") { const input = z.object({ assetId: z.string().max(100), language: z.enum(["uk", "en"]), idempotencyKey: speechId }).strict().parse(await inputJson(req)); const source = await resolveAsset(input.assetId); const job = await speech.transcribe({ operation_id: input.idempotencyKey, language: input.language }, source); json(res, { runId: job.id }, 202); return; }
      }
      if (route === "/api/video-editor/capture" && method === "POST") {
        const input = captureOptionsSchema.extend({ url: z.string().url().max(8192) }).parse(await inputJson(req));
        const abort = new AbortController(), cancel = () => { if (!res.writableEnded) abort.abort(); }; res.once("close", cancel);
        try {
          const { url, ...captureOptions } = input, project = await library.get("media");
          const result = await captureProjectSources(library, "media", project.revision, url, path.join(store.root, "captures", randomUUID()), captureOptions, options.capturePorts, abort.signal);
          const imported = await library.get("media"), ids = [result.screen.assetId, ...result.images.map(item => item.assetId)];
          const { directory: _directory, ...capture } = result.capture;
          json(res, { capture, screen: result.screen, media: imported.assets.filter(asset => ids.includes(asset.id)).map(asset => mediaView({ asset, file: "" })) }, 201); return;
        } finally { res.off("close", cancel); }
      }
      if (route === "/api/kit/library" && method === "GET") { json(res, { items: creativeLibrary() }); return; }
      if (route === "/api/kit/product-examples" && method === "GET") { json(res, await listProductExamples()); return; }
      if (route === "/api/kit/reference-pairs" && method === "GET") { json(res, await listReferencePairs()); return; }
      if (route === "/api/kit/technique-example" && method === "POST") { const input = z.object({ techniqueId: techniqueIdSchema }).strict().parse(await inputJson(req)); json(res, store.view(await store.create(techniqueExampleTimeline(input.techniqueId))), 201); return; }
      if (route === "/api/kit/style-example" && method === "POST") { const input = z.object({ styleId: z.string().max(100) }).strict().parse(await inputJson(req)); json(res, store.view(await createStyleExample(store, input.styleId)), 201); return; }
      if (route === "/api/video-editor/bundle" && method === "POST") {
        json(res, projectView(await importProjectArchive(store, await body(req, MAX_BUNDLE_BYTES))), 201); return;
      }
      if (route === "/api/video-editor" && method === "GET") {
        const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0), list = url.searchParams.get("scope") === "shared" ? [] : await store.list();
        json(res, { projects: list.slice(offset, offset + 40).map(p => ({ id: p.id, title: p.timeline.title, revision: p.revision, updatedAt: p.updatedAt, access: "owner", openUrl: `/video-editor?project=${p.id}` })), nextOffset: list.length > offset + 40 ? offset + 40 : null }); return;
      }
      if (route === "/api/video-editor" && method === "POST") {
        const input = z.object({ timeline: timelineSchema }).strict().parse(await inputJson(req));
        const resolved = await Promise.all(timelineMediaIds(input.timeline).map(id => resolveAsset(id)));
        json(res, projectView(await store.create(input.timeline, undefined, resolved)), 201); return;
      }
      if (route === "/api/video-editor/media" && method === "GET") {
        const projectId = url.searchParams.get("project"), item = await resolveAsset(url.searchParams.get("id") || "", projectId ? await store.get(projectId) : undefined);
        json(res, { media: mediaView(item) }); return;
      }
      if (route === "/api/video-editor/media" && method === "POST") {
        const bytes = await body(req, 101 * 1024 ** 2), form = await new Request(url, { method: "POST", headers: { "Content-Type": req.headers["content-type"] || "" }, body: new Uint8Array(bytes) }).formData();
        const file = form.get("file"); if (!(file instanceof File) || !file.size || file.size > 100 * 1024 ** 2) throw new KitError("INVALID_INPUT", "Upload one media file up to 100 MiB.");
        const temporary = await mkdtemp(path.join(tmpdir(), "v4v-upload-"));
        try {
          const filePath = path.join(temporary, "media"); await writeFile(filePath, new Uint8Array(await file.arrayBuffer()));
          for (let attempt = 0; attempt < 5; attempt++) {
            try { const added = await library.addAsset("media", (await library.get("media")).revision, filePath, { name: file.name, provenance: { source: "User upload" } }); json(res, { media: mediaView({ asset: added.asset, file: filePath }) }, 201); return; }
            catch (error) { if (!(error instanceof KitError && error.code === "CONFLICT") || attempt === 4) throw error; }
          }
        } finally { await rm(temporary, { recursive: true, force: true }); }
      }
      if (route === "/api/workspace/assets" && method === "GET") {
        const kind = url.searchParams.get("kind"), q = (url.searchParams.get("q") || "").toLowerCase(), cursor = Math.max(0, Number(url.searchParams.get("cursor")) || 0);
        const unique = new Map<string, ReturnType<typeof mediaView>>();
        for (const { project } of await allProjects()) for (const asset of project.assets) if ((!kind || kind === "all" || kind === asset.kind) && asset.name.toLowerCase().includes(q)) unique.set(asset.sha256, mediaView({ asset: { ...asset, id: `sha:${asset.sha256}` }, file: "" }));
        const items = [...unique.values()]; json(res, { items: items.slice(cursor, cursor + 30).map(m => ({ id: m.id, assetKind: m.kind, displayName: m.name, url: m.url, playbackUrl: m.url, thumbnailUrl: m.kind === "image" ? m.url : undefined })), nextCursor: items.length > cursor + 30 ? String(cursor + 30) : "" }); return;
      }
      let match = route.match(/^\/api\/assets\/([a-f0-9]{64})$/);
      if (match && ["GET", "HEAD"].includes(method)) { const item = await resolveAsset(`sha:${match[1]}`); await serveFile(req, res, item.file, item.asset.mimeType); return; }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/silence$/);
      if (match && method === "POST") {
        const input = z.object({ revision: z.number().int().positive(), clipId: z.string().min(1).max(100), options: silenceOptionsSchema.optional() }).strict().parse(await inputJson(req));
        const abort = new AbortController(), cancel = () => { if (!res.writableEnded) abort.abort(); }; res.once("close", cancel);
        try { json(res, await inspectProjectSilence(store, match[1], input.revision, input.clipId, input.options, abort.signal)); return; }
        finally { res.off("close", cancel); }
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/music$/);
      if (match && method === "POST") {
        const input = z.object({ revision: z.number().int().positive(), musicId: musicTrackIdSchema, input: addMusicInputSchema.optional(), dryRun: z.boolean().default(true) }).strict().parse(await inputJson(req));
        const result = await addLibraryMusic(store, match[1], input.revision, input.musicId, input.input, input.dryRun, projectView);
        json(res, result); return;
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/ducking$/);
      if (match && method === "POST") {
        const input = z.object({ revision: z.number().int().positive(), ...duckingSelectionSchema.shape, options: duckingOptionsSchema.optional() }).strict().parse(await inputJson(req));
        const abort = new AbortController(), cancel = () => { if (!res.writableEnded) abort.abort(); }; res.once("close", cancel);
        try { json(res, await inspectProjectDucking(store, match[1], input.revision, { voiceClipIds: input.voiceClipIds, musicClipIds: input.musicClipIds }, input.options, abort.signal)); return; }
        finally { res.off("close", cancel); }
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/bundle$/);
      if (match && method === "GET") {
        const revision = z.coerce.number().int().positive().parse(url.searchParams.get("revision"));
        const bytes = await exportProjectArchive(store, match[1], revision);
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": bytes.length, "Content-Disposition": `attachment; filename="${match[1]}.v4v.zip"`, "Cache-Control": "no-store" }); res.end(bytes); return;
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)$/);
      if (match && method === "GET") { json(res, projectView(await store.get(match[1]))); return; }
      if (match && method === "PUT") {
        const input = z.object({ timeline: timelineSchema, revision: z.number().int().nonnegative() }).strict().parse(await inputJson(req)), project = await store.get(match[1]);
        const resolved = await Promise.all(timelineMediaIds(input.timeline).map(id => resolveAsset(id, project)));
        json(res, projectView(await store.updateResolved(project.id, input.revision, input.timeline, resolved))); return;
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/hooks$/);
      if (match && method === "POST") {
        const input = z.object({ revision: z.number().int().positive(), batchId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/), input: hookVariantsInputSchema, dryRun: z.boolean().default(true) }).strict().parse(await inputJson(req));
        const result = await buildHookVariants(store, match[1], input.revision, input.batchId, input.input, input.dryRun);
        json(res, result.dryRun ? result : hookView(result.batch)); return;
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/hooks\/([a-zA-Z0-9_-]+)(\/export)?$/);
      if (match && (method === "GET" && !match[3] || method === "POST" && match[3])) {
        const batch = await getHookBatch(store, match[2]);
        if (batch.source.projectId !== match[1]) throw new KitError("NOT_FOUND", "Hook batch is not part of this project.", 404);
        if (method === "GET") { json(res, hookView(batch)); return; }
        const input = z.object({ retryFailed: z.boolean().default(false) }).strict().parse(await inputJson(req));
        json(res, exportView(await startHookExport(store, batch.id, input.retryFailed)), 202); return;
      }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/render$/);
      if (match && method === "POST") { const input = z.object({ revision: z.number().int(), format: z.enum(LOCAL_EXPORT_FORMATS).default("mp4"), retryFailed: z.boolean().default(false) }).strict().parse(await inputJson(req)); json(res, exportView(await startExport(store, match[1], input.revision, input.format, input.retryFailed)), 202); return; }
      if (match && method === "GET") { const job = await getExport(store, url.searchParams.get("exportId") || ""); if (job.project_id !== match[1]) throw new KitError("NOT_FOUND", "Export is not part of this project.", 404); json(res, exportView(job)); return; }
      match = route.match(/^\/api\/video-editor\/([a-zA-Z0-9_-]+)\/export$/);
      if (match && method === "POST") {
        const bytes = await body(req, 301 * 1024 ** 2), form = await new Request(url, { method: "POST", headers: { "Content-Type": req.headers["content-type"] || "" }, body: new Uint8Array(bytes) }).formData();
        const project = await store.get(match[1]); if (project.revision !== Number(form.get("revision"))) throw new KitError("CONFLICT", "Project changed. Export its current revision before saving.", 409);
        const file = form.get("file"); if (!(file instanceof File) || !file.size || file.size > 300 * 1024 ** 2) throw new KitError("INVALID_INPUT", "Upload an export up to 300 MiB.");
        const temporary = await mkdtemp(path.join(tmpdir(), "v4v-save-export-"));
        try { const destination = path.join(temporary, "media"); await writeFile(destination, new Uint8Array(await file.arrayBuffer())); const added = await importLibraryMedia(store.root, destination, { name: file.name, provenance: { source: `Project ${project.id}, revision ${project.revision}` } }); json(res, { assetId: added.asset.id }); return; }
        finally { await rm(temporary, { recursive: true, force: true }); }
      }
      match = route.match(/^\/api\/exports\/([a-zA-Z0-9_-]+)$/);
      if (match && method === "DELETE") { json(res, await cancelExport(store, match[1])); return; }
      if (match && ["GET", "HEAD"].includes(method)) { const job = await getExport(store, match[1]); if (job.status !== "completed") throw new KitError("CONFLICT", "Export is not completed.", 409); let selected = job.output;
        if (url.searchParams.has("variant")) {
          const index = z.coerce.number().int().min(0).max(2).parse(url.searchParams.get("variant")), outputs = job.hookBatchId ? hookOutputs.safeParse(job.report?.outputs) : undefined;
          if (!outputs?.success || !outputs.data[index]) throw new KitError("NOT_FOUND", "Hook output not found.", 404);
          selected = outputs.data[index].file;
          if (url.searchParams.get("poster")) {
            if (!outputs.data[index].poster) throw new KitError("NOT_FOUND", "Hook poster not found.", 404);
            selected = outputs.data[index].poster!;
          }
        }
        const file = await inside(store.root, path.relative(store.root, selected)); if (url.searchParams.get("download")) res.setHeader("Content-Disposition", `attachment; filename="${path.basename(file)}"`); await serveFile(req, res, file, url.searchParams.get("poster") && url.searchParams.has("variant") ? "image/png" : job.format === "mp3" ? "audio/mpeg" : job.format === "webm" ? "video/webm" : "video/mp4"); return; }
      if (isApi) throw new KitError("NOT_FOUND", "API endpoint not found.", 404);
      if (!["GET", "HEAD"].includes(method)) throw new KitError("INVALID_INPUT", "Method not allowed.", 405);
      const referencePair = route.match(/^\/creative-assets\/remixes\/([a-z0-9-]+)\/([a-z0-9.-]+)$/);
      if (referencePair) {
        const [, id, name] = referencePair;
        if (!(REFERENCE_PAIR_FILES as readonly string[]).includes(name)) throw new KitError("NOT_FOUND", "Reference example file not found.", 404);
        await serveFile(req, res, bundledReferencePairFile(id, name), name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".png") ? "image/png" : name.endsWith(".zip") ? "application/zip" : "application/json"); return;
      }
      const productExample = route.match(/^\/creative-assets\/(hooks|recipes)\/([a-z0-9-]+)\/([a-z0-9.-]+)$/);
      if (productExample) {
        const [, kind, id, name] = productExample;
        if (!(PRODUCT_EXAMPLE_FILES as readonly string[]).includes(name)) throw new KitError("NOT_FOUND", "Example file not found.", 404);
        const directory = bundledProductExampleDirectory(kind as "hooks" | "recipes", id);
        await serveFile(req, res, path.join(directory, name), name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".png") ? "image/png" : name.endsWith(".zip") ? "application/zip" : "application/json"); return;
      }
      const reviewedAsset = route.match(/^\/creative-assets\/reviewed\/recipes\/([a-z0-9-]+)\/(poster\.png|preview\.mp4)$/);
      if (reviewedAsset && libraryRecipe(reviewedAsset[1])) { await serveFile(req, res, path.join(packageRoot, "library/reviewed/recipes", reviewedAsset[1], reviewedAsset[2]), reviewedAsset[2].endsWith(".png") ? "image/png" : "video/mp4"); return; }
      if (route === "/creative-assets/techniques/models.json") { await serveFile(req, res, path.join(packageRoot, "library/techniques/models.json"), "application/json"); return; }
      const music = route.match(/^\/creative-assets\/music\/([a-z0-9-]+)\/(track\.mp3|manifest\.json|LICENSE\.txt)$/);
      if (music && MUSIC_TRACKS.some(m => m.id === music[1])) { await serveFile(req, res, path.join(packageRoot, "library/music", music[1], music[2]), music[2].endsWith(".mp3") ? "audio/mpeg" : music[2].endsWith(".json") ? "application/json" : "text/plain; charset=utf-8"); return; }
      const study = route.match(/^\/creative-assets\/techniques\/([a-z0-9-]+)\/(preview\.mp4|poster\.png|contact-sheet\.png|manifest\.json|technique\.json|example\.json|review\.json|TECHNIQUE\.md|prompt\.md|rubric\.md)$/);
      if (study && TECHNIQUES.some(item => item.id === study[1])) { const file = await inside(path.join(packageRoot, "library/techniques"), `${study[1]}/${study[2]}`); await serveFile(req, res, file, study[2].endsWith(".mp4") ? "video/mp4" : study[2].endsWith(".png") ? "image/png" : study[2].endsWith(".json") ? "application/json" : "text/plain; charset=utf-8"); return; }
      const creative = route.match(/^\/creative-assets\/styles\/([a-z0-9-]+)\/(preview\.mp4|poster\.png|contact-sheet\.png|manifest\.json|style\.json|example\.json|props\.schema\.json|review\.json|STYLE\.md|prompt\.md|rubric\.md|assets\/illustration\.png|blocks\/(?:title|list|counter|browser|end-card|transition)\.json)$/);
      if (creative && CREATIVE_STYLES.some(s => s.id === creative[1])) { const file = await inside(path.join(packageRoot, "library/styles"), `${creative[1]}/${creative[2]}`); await serveFile(req, res, file, creative[2].endsWith(".mp4") ? "video/mp4" : creative[2].endsWith(".png") ? "image/png" : creative[2].endsWith(".json") ? "application/json" : "text/plain; charset=utf-8"); return; }
      if (["/studio.js", "/studio.css"].includes(route)) { await serveFile(req, res, path.join(packageRoot, "dist/browser", route.slice(1)), route.endsWith(".css") ? "text/css" : "text/javascript"); return; }
      if (/^\/hyperframes\/(runner\.html|runner\.js|runtime\.js)$/.test(route)) { await serveFile(req, res, path.join(packageRoot, "public", route.slice(1)), route.endsWith(".html") ? "text/html; charset=utf-8" : "text/javascript"); return; }
      if (/^\/codecs\/hevc-decode\.(js|wasm)$/.test(route)) { await serveFile(req, res, await inside(path.join(packageRoot, "public"), route.slice(1)), route.endsWith('.wasm') ? 'application/wasm' : 'application/javascript'); return; }
      if (/^\/fonts\/editor\/[a-z0-9-]+\.woff2$/.test(route)) { await serveFile(req, res, await inside(path.join(packageRoot, "public"), route.slice(1)), "font/woff2"); return; }
      if (["/", "/video-editor", "/mcp", "/assets", "/gallery", "/hooks", "/product-videos"].includes(route)) {
        res.setHeader("Set-Cookie", `v4v_kit_${namespace}=${secret}; HttpOnly; SameSite=Strict; Path=/`);
        res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'");
        res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open Video Kit Studio</title><link rel="stylesheet" href="/studio.css"></head><body><div id="root"></div><script type="module" src="/studio.js"></script></body></html>'); return;
      }
      throw new KitError("NOT_FOUND", "Page not found.", 404);
    } catch (error) { if (!res.headersSent) json(res, errorResult(error), error instanceof KitError ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 422 : 500); else res.destroy(); }
  });
  server.requestTimeout = 120000; server.headersTimeout = 15000;
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(options.port ?? 4242, "127.0.0.1", resolve); });
  const address = server.address(); if (!address || typeof address === "string") throw new KitError("IO_ERROR", "Cannot determine the Studio address."); port = address.port;
  return { url: `http://127.0.0.1:${port}`, store, close: async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); } };
}
