import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { atomicWrite, fileLock, hashBytes, hashFile, jsonBytes, readJson } from "./files.js";
import { KitError } from "./errors.js";
import { assetSchema, type ProjectStore } from "./project-store.js";

export const MAX_UPLOAD_BYTES = 1024 ** 3;
export const UPLOAD_CHUNK_BYTES = 8 * 1024 ** 2;
export const uploadInputSchema = z.object({
  project_id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/),
  filename: z.string().min(1).max(255).regex(/^[^/\\\x00-\x1f]+$/),
  size_bytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();
const recordSchema = uploadInputSchema.extend({
  id: z.string().uuid(), owner: z.string(), tokenHash: z.string(), expiresAt: z.number(),
  offset: z.number().int().nonnegative(), status: z.enum(["waiting", "completed", "cancelled"]),
  asset: assetSchema.optional(), revision: z.number().optional(),
}).strict();
type UploadRecord = z.infer<typeof recordSchema>;

/** Opaque capabilities and partial bytes live outside the editable workspace. */
export class MediaUploads {
  private active = new Set<string>();
  constructor(private store: ProjectStore, private directory: string, private origin: string, private authorized: (owner: string) => Promise<boolean>) {}
  async init() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    // A crashed uploader may leave its short transaction lock, but never steal a live writer's lock.
    for (const name of await readdir(this.directory)) if (name.endsWith(".lock")) {
      const file = path.join(this.directory, name), pid = Number(await readFile(file, "utf8"));
      if (!Number.isSafeInteger(pid) || pid < 1) continue;
      try { process.kill(pid, 0); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") await rm(file, { force: true }); }
    }
    await this.cleanup();
  }
  private file(id: string, suffix: string) {
    if (!z.string().uuid().safeParse(id).success) throw new KitError("NOT_FOUND", "Upload not found.", 404);
    return path.join(this.directory, `${id}.${suffix}`);
  }
  private async read(id: string) {
    try { return recordSchema.parse(await readJson(this.file(id, "json"), 16384)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new KitError("NOT_FOUND", "Upload not found.", 404); throw error; }
  }
  private save(record: UploadRecord) { return atomicWrite(this.file(record.id, "json"), jsonBytes(record)); }
  private async permitted(id: string, credential: { owner: string } | { token: string }) {
    const record = await this.read(id);
    if ("owner" in credential ? record.owner !== credential.owner : !/^[a-f0-9]{64}$/.test(credential.token) || hashBytes(credential.token) !== record.tokenHash)
      throw new KitError("INVALID_INPUT", "Upload access denied.", 403);
    if (!await this.authorized(record.owner)) throw new KitError("INVALID_INPUT", "Upload access was revoked. Reconnect the MCP client.", 403);
    if (record.expiresAt <= Date.now() && record.status !== "completed") throw new KitError("INVALID_INPUT", "Upload expired. Create a new upload link.", 410);
    if (record.status === "cancelled") throw new KitError("INVALID_INPUT", "Upload was cancelled.", 410);
    return record;
  }
  private view(record: UploadRecord) {
    return { upload_id: record.id, project_id: record.project_id, filename: record.filename, size_bytes: record.size_bytes,
      uploaded_bytes: record.offset, status: record.status, expires_at: new Date(record.expiresAt).toISOString(),
      max_bytes: MAX_UPLOAD_BYTES, chunk_bytes: UPLOAD_CHUNK_BYTES,
      ...(record.asset ? { asset_id: record.asset.id, assetId: record.asset.id, revision: record.revision, media: { ...record.asset, url: `${this.origin}/api/assets/${record.asset.sha256}` } } : {}) };
  }
  async create(owner: string, raw: unknown) {
    const input = uploadInputSchema.parse(raw);
    if (!await this.authorized(owner)) throw new KitError("INVALID_INPUT", "MCP access revoked.", 403);
    await this.store.get(input.project_id);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await this.cleanup();
    return fileLock(path.join(this.directory, ".create.lock"), async () => {
      const records = await Promise.all((await readdir(this.directory)).filter(name => name.endsWith(".json")).map(name => this.read(name.slice(0, -5))));
      if (records.filter(record => record.status === "waiting" && record.expiresAt > Date.now()).length >= 8 || records.length >= 256)
        throw new KitError("CONFLICT", "Upload capacity reached. Finish or cancel existing uploads first.", 429);
      const token = randomBytes(32).toString("hex"), id = randomUUID();
      const record: UploadRecord = { ...input, id, owner, tokenHash: hashBytes(token), offset: 0, status: "waiting", expiresAt: Date.now() + 3600000 };
      const handle = await open(this.file(id, "data"), "wx", 0o600); await handle.close();
      await this.save(record);
      const url = `${this.origin}/api/mcp/uploads/${id}`, headers = { "x-upload-token": token };
      return { ...this.view(record), upload_url: `${url}#${token}`,
        upload_request: { method: "PATCH", url, headers: { ...headers, "Content-Type": "application/octet-stream" }, offset_header: "Upload-Offset", encoding: "raw binary chunks", max_chunk_bytes: UPLOAD_CHUNK_BYTES },
        status_request: { method: "HEAD", url, headers }, complete_request: { method: "POST", url: `${url}/complete`, headers },
        next_step: "Transfer the ORIGINAL file from your execution environment: HEAD for Upload-Offset, PATCH raw chunks of at most 8 MiB with Upload-Offset, then POST complete_request and call get_upload. Run the byte loop in one script, never through model/base64 tool arguments. No main API key is needed. If a response is lost, HEAD and resume from the returned offset; retry completion safely. Reuse the returned asset_id directly in this project's clips; do NOT call path import. If your sandbox cannot reach this host, ask for network access or give the user upload_url for browser upload. A preview or local path alone is not transferable bytes. Uploading spends no generation credits." };
    });
  }
  async get(id: string, credential: { owner: string } | { token: string }) { return this.view(await this.permitted(id, credential)); }
  async receive(id: string, token: string, request: IncomingMessage) {
    await this.permitted(id, { token });
    if (this.active.size >= 2) throw new KitError("CONFLICT", "Two uploads are already active. Retry shortly.", 429);
    if (this.active.has(id)) throw new KitError("CONFLICT", "This upload already has an active writer.", 409);
    this.active.add(id);
    try { return await fileLock(this.file(id, "lock"), async () => {
      const record = await this.permitted(id, { token });
      if (record.status !== "waiting") throw new KitError("CONFLICT", "This upload is already complete.", 409);
      const rawOffset = request.headers["upload-offset"], offset = Number(rawOffset);
      if (typeof rawOffset !== "string" || !/^\d+$/.test(rawOffset) || !Number.isSafeInteger(offset) || offset !== record.offset)
        throw new KitError("CONFLICT", "Upload offset changed. HEAD this slot and resume at Upload-Offset.", 409);
      if (request.headers["content-type"] !== "application/octet-stream" || request.headers["content-encoding"])
        throw new KitError("INVALID_INPUT", "Send original binary bytes as application/octet-stream, without compression.", 415);
      const remaining = record.size_bytes - offset, limit = Math.min(UPLOAD_CHUNK_BYTES, remaining);
      if (!limit || Number(request.headers["content-length"] || 0) > limit) throw new KitError("INVALID_INPUT", "Chunk exceeds the 8 MiB chunk limit or declared file size.", 413);
      const handle = await open(this.file(id, "data"), "r+");
      let bytes = 0;
      try {
        await handle.truncate(offset); // Also recovers bytes written before an interrupted metadata commit.
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
          bytes += chunk.length;
          if (bytes > limit) throw new KitError("INVALID_INPUT", "Chunk exceeds the upload limit.", 413);
          let written = 0;
          while (written < chunk.length) written += (await handle.write(chunk, written, chunk.length - written, offset + bytes - chunk.length + written)).bytesWritten;
        }
        if (!bytes || !request.complete) throw new KitError("INVALID_INPUT", "Upload chunk was incomplete.", 400);
        await handle.sync();
        record.offset += bytes; await this.save(record);
      } catch (error) { await handle.truncate(offset); throw error; }
      finally { await handle.close(); }
      return this.view(record);
    }); } finally { this.active.delete(id); }
  }
  async complete(id: string, token: string) {
    await this.permitted(id, { token });
    if (this.active.size >= 2 || this.active.has(id)) throw new KitError("CONFLICT", "Upload verification is busy. Retry shortly.", 429);
    this.active.add(id);
    try { return await fileLock(this.file(id, "lock"), async () => {
      const record = await this.permitted(id, { token });
      if (record.status === "completed") return this.view(record);
      const file = this.file(id, "data"), assetId = `upload-${id}`;
      if (record.offset !== record.size_bytes || (await stat(file)).size !== record.size_bytes) throw new KitError("CONFLICT", "Upload is incomplete. Resume the remaining bytes before completing.", 409);
      if (record.sha256 && await hashFile(file) !== record.sha256) throw new KitError("INVALID_INPUT", "SHA-256 mismatch. Cancel this upload and transfer the original file again.", 422);
      for (let attempt = 0; attempt < 4; attempt++) {
        const project = await this.store.get(record.project_id), existing = project.assets.find(asset => asset.id === assetId);
        if (existing) { record.asset = existing; record.revision = project.revision; break; }
        try {
          const added = await this.store.addAsset(project.id, project.revision, file, { id: assetId, name: record.filename, provenance: { source: "Original file uploaded through remote MCP" } });
          record.asset = added.asset; record.revision = added.project.revision; break;
        } catch (error) {
          if (error instanceof KitError && error.code === "RENDER_FAILED") throw new KitError("INVALID_INPUT", "The uploaded file is not readable image, video or audio. Upload the original supported media file.", 422);
          if (!(error instanceof KitError && error.code === "CONFLICT") || attempt === 3) throw error;
        }
      }
      record.status = "completed"; await this.save(record); await rm(file, { force: true });
      return this.view(record);
    }); } finally { this.active.delete(id); }
  }
  async cancel(id: string, owner: string) {
    return fileLock(this.file(id, "lock"), async () => {
      const record = await this.permitted(id, { owner });
      if (record.status === "completed") throw new KitError("CONFLICT", "Completed media remains in the project; cancelling does not delete it.", 409);
      record.status = "cancelled"; await this.save(record); await rm(this.file(id, "data"), { force: true });
      return this.view(record);
    });
  }
  async cleanup() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    for (const name of await readdir(this.directory)) {
      if (!name.endsWith(".json")) continue;
      const id = name.slice(0, -5), record = await this.read(id);
      if (this.active.has(id) || record.expiresAt > Date.now() && record.status !== "cancelled") continue;
      try { await fileLock(this.file(id, "lock"), async () => {
        await rm(this.file(id, "data"), { force: true });
        if (record.expiresAt + 86400000 <= Date.now() || record.status === "cancelled") await rm(this.file(id, "json"), { force: true });
      }); } catch (error) { if (!(error instanceof KitError && error.code === "CONFLICT")) throw error; }
    }
  }
}
