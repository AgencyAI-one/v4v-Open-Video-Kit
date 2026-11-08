import { ensureVideoDecoder } from "./hevc-decoder.js";
import { loadEditorFonts } from "../core/fonts.js";
import { decodeImageBitmap } from "./image-bitmap.js";
import { audioEnvelopePoints } from "../core/audio-envelope.js";
import { HtmlRasterProxy } from "./html-raster.js";
import { drawKitFrame as drawEditorFrame } from "./frame-render.js";
export { drawEditorFrame };
import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  StreamTarget,
  type StreamTargetChunk,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
  type WrappedCanvas,
} from "mediabunny";
import { loadMediaBlob, type MediaResolver } from "./media-resolver.js";
import {
  clipGain,
  EDITOR_MAX_SECONDS,
  timelineDuration,
  timelineMediaIds,
  timelineSchema,
  type EditorClip,
  type EditorMedia,
  type Timeline,
} from "../core/schema.js";

type Resource = {
  image?: ImageBitmap;
  input?: Input;
  sink?: CanvasSink;
  audio?: AudioBuffer | null;
  duration: number;
};
export class EditorResources {
  private resources = new Map<string, Promise<Resource>>();
  private aborted = new AbortController();
  private audioWindows = new Map<string, { start: number; value: Promise<AudioBuffer | null> }>();
  private html = new Map<string, { key: string; proxy: Promise<HtmlRasterProxy> }>();
  private videoStreams = new Map<string, { assetId: string; time: number; iterator: AsyncGenerator<WrappedCanvas, void, unknown>; current?: WrappedCanvas; next?: WrappedCanvas }>();
  constructor(private media: EditorMedia[], private resolver: MediaResolver = loadMediaBlob) {}
  async htmlFrame(clip: EditorClip, timeline: Timeline, time: number, width: number, height: number) {
    if (this.aborted.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    const key = JSON.stringify([clip, timeline.style, timeline.brand]);
    let entry = this.html.get(clip.id);
    if (!entry || entry.key !== key) {
      if (entry) void entry.proxy.then(proxy => proxy.dispose()).catch(() => undefined);
      const proxy = new HtmlRasterProxy(clip, timeline, this);
      entry = { key, proxy: proxy.prepare().then(() => { if (this.aborted.signal.aborted) { proxy.dispose(); throw new DOMException("Cancelled", "AbortError"); } return proxy; }).catch(error => { proxy.dispose(); throw error; }) };
      this.html.delete(clip.id); this.html.set(clip.id, entry);
      while (this.html.size > 8) { const id = this.html.keys().next().value!; const removed = this.html.get(id)!; this.html.delete(id); void removed.proxy.then(proxy => proxy.dispose()).catch(() => undefined); }
    } else { this.html.delete(clip.id); this.html.set(clip.id, entry); }
    return (await entry.proxy).frame(time, width, height);
  }
  async get(id: string): Promise<Resource> {
    let pending = this.resources.get(id);
    if (!pending) {
      pending = this.load(id);
      this.resources.set(id, pending);
    }
    return pending;
  }
  /** Independent forward decoders for overlapping clips; a random seek starts a fresh stream. */
  async videoFrame(id: string, requestedTime: number, streamId = id) {
    const resource = await this.get(id);
    if (resource.image) return resource.image;
    const time = Math.max(0, Math.min(requestedTime, resource.duration - .001));
    let stream = this.videoStreams.get(streamId);
    if (stream && (stream.assetId !== id || time < stream.time - 1e-8 || time - stream.time > 2)) {
      void stream.iterator.return().catch(() => undefined); this.videoStreams.delete(streamId); stream = undefined;
    }
    if (!stream) {
      const track = await resource.input?.getPrimaryVideoTrack();
      if (!track) return;
      // Keep the current and next presentation frame in distinct canvases.
      const iterator = new CanvasSink(track, { poolSize: 2 }).canvases(time);
      stream = { assetId: id, time, iterator };
      this.videoStreams.set(streamId, stream);
      stream.current = (await iterator.next()).value || undefined;
      stream.next = (await iterator.next()).value || undefined;
    }
    this.videoStreams.delete(streamId); this.videoStreams.set(streamId, stream);
    while (this.videoStreams.size > 8) {
      const oldest = this.videoStreams.keys().next().value!, removed = this.videoStreams.get(oldest)!;
      this.videoStreams.delete(oldest); void removed.iterator.return().catch(() => undefined);
    }
    while (stream.next && stream.next.timestamp <= time) {
      stream.current = stream.next; stream.next = (await stream.iterator.next()).value || undefined;
    }
    stream.time = time;
    if (this.aborted.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    return stream.current && stream.current.timestamp <= time ? stream.current.canvas : undefined;
  }
  releaseVideoStreams(active: Set<string>) {
    for (const [id, stream] of this.videoStreams) if (!active.has(id)) {
      this.videoStreams.delete(id); void stream.iterator.return().catch(() => undefined);
    }
  }
  private async load(id: string): Promise<Resource> {
    const media = this.media.find((m) => m.id === id);
    if (!media)
      throw new Error("A clip's media is missing. Replace it from Library.");
    const blob = await this.resolver(media, this.aborted.signal);
    if (this.aborted.signal.aborted)
      throw new DOMException("Cancelled", "AbortError");
    if (media.kind === "image") {
      const image = await decodeImageBitmap(blob);
      if (this.aborted.signal.aborted) {
        image.close();
        throw new DOMException("Cancelled", "AbortError");
      }
      return { image, duration: 0 };
    }
    const input = new Input({
      source: new BlobSource(blob),
      formats: ALL_FORMATS,
    });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (track) await ensureVideoDecoder(track);
      const resource = {
        input,
        duration: await input.computeDuration(),
        ...(track ? { sink: new CanvasSink(track, { poolSize: 2 }) } : {}),
      };
      if (this.aborted.signal.aborted)
        throw new DOMException("Cancelled", "AbortError");
      return resource;
    } catch (error) {
      input.dispose();
      throw error;
    }
  }
  async audio(id: string, range?: { start: number; end: number }): Promise<AudioBuffer | null> {
    const resource = await this.get(id);
    if (!range && resource.audio !== undefined) return resource.audio;
    const track = await resource.input?.getPrimaryAudioTrack();
    if (!track) {
      resource.audio = null;
      return null;
    }
    const sampleRate = track.sampleRate;
    const channelCount = Math.min(8, track.numberOfChannels);
    // Decode in presentation order and retain timestamps, including leading silence.
    const from = range?.start || 0;
    const duration = range ? Math.max(0.001, Math.min(resource.duration, range.end) - from) : Math.min(resource.duration, 3600);
    if (!range && resource.duration > 3600)
      throw new Error("Use source media under one hour.");
    const buffer = new AudioBuffer({
      length: Math.max(1, Math.ceil(duration * sampleRate)),
      numberOfChannels: channelCount,
      sampleRate,
    });
    for await (const part of new AudioBufferSink(track).buffers(from, from + duration)) {
      if (this.aborted.signal.aborted)
        throw new DOMException("Cancelled", "AbortError");
      const offset = Math.round((part.timestamp - from) * sampleRate);
      const sourceStart = Math.max(0, -offset);
      const targetStart = Math.max(0, offset);
      const length = Math.min(
        part.buffer.length - sourceStart,
        buffer.length - targetStart,
      );
      if (length <= 0) continue;
      for (let c = 0; c < channelCount; c++)
        buffer
          .getChannelData(c)
          .set(
            part.buffer
              .getChannelData(Math.min(c, part.buffer.numberOfChannels - 1))
              .subarray(sourceStart, sourceStart + length),
            targetStart,
          );
    }
    if (!range) resource.audio = buffer;
    return buffer;
  }
  async audioWindow(id: string, time: number) {
    const start = Math.max(0, Math.floor(time / 4) * 4);
    let entry = this.audioWindows.get(id);
    if (!entry || entry.start !== start) {
      entry = { start, value: this.audio(id, { start, end: start + 4 }) };
      this.audioWindows.set(id, entry);
    }
    return { start, buffer: await entry.value };
  }
  releaseExcept(ids: Set<string>) {
    for (const [key, stream] of this.videoStreams) if (!ids.has(stream.assetId)) {
      this.videoStreams.delete(key); void stream.iterator.return().catch(() => undefined);
    }
    for (const [id, pending] of this.resources) {
      if (ids.has(id)) continue;
      this.resources.delete(id);
      this.audioWindows.delete(id);
      void pending.then(resource => { resource.input?.dispose(); resource.image?.close(); }).catch(() => undefined);
    }
  }
  dispose() {
    this.aborted.abort();
    this.releaseVideoStreams(new Set());
    this.audioWindows.clear();
    for (const entry of this.html.values()) void entry.proxy.then(proxy => proxy.dispose()).catch(() => undefined);
    this.html.clear();
    for (const resource of this.resources.values())
      void resource
        .then((r) => {
          r.input?.dispose();
          r.image?.close();
        })
        .catch(() => undefined);
    this.resources.clear();
  }
}

export async function scheduleEditorAudio(
  context: BaseAudioContext,
  destination: AudioNode,
  timeline: Timeline,
  resources: EditorResources,
  playhead: number,
  when: number,
  until = timelineDuration(timeline),
  ranged = false,
) {
  const scheduled: AudioBufferSourceNode[] = [];
  try {
    for (const clip of timeline.clips) {
      const track = timeline.tracks.find((t) => t.id === clip.trackId);
      const assetId = clip.assetId || clip.shot?.resultAssetId;
      if (
        !assetId ||
        !["video", "audio", "shot"].includes(clip.kind) ||
        track?.muted ||
        track?.hidden ||
        clip.volume === 0 ||
        clip.start + clip.duration <= playhead || clip.start >= until
      )
        continue;
      const resource = await resources.get(assetId);
      if (
        clip.trimStart + clip.duration * clip.speed >
        resource.duration + 0.06
      )
        throw new Error(
          `${clip.name} extends beyond its source. Shorten the clip.`,
        );
      const local = Math.max(0, playhead - clip.start);
      const length = Math.min(clip.duration, until - clip.start) - local;
      const sourceStart = clip.trimStart + local * clip.speed;
      const buffer = await resources.audio(assetId, ranged ? { start: sourceStart, end: sourceStart + length * clip.speed } : undefined);
      if (!buffer) {
        if (clip.kind === "audio")
          throw new Error(`No decodable audio in ${clip.name}.`);
        continue;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = clip.speed;
      const gain = context.createGain();
      source.connect(gain);
      const startAt = when + Math.max(0, clip.start - playhead);
      if (clip.audioEnvelope) {
        // Separate nodes preserve the exact product of the fade and automation ramps.
        const automation = context.createGain(), points = audioEnvelopePoints(clip.audioEnvelope, local, local + length);
        gain.connect(automation); automation.connect(destination);
        automation.gain.setValueAtTime(points[0].gain, startAt);
        for (const point of points.slice(1)) automation.gain.linearRampToValueAtTime(point.gain, startAt + point.time - local);
        source.addEventListener("ended", () => { gain.disconnect(); automation.disconnect(); }, { once: true });
      } else gain.connect(destination);
      gain.gain.setValueAtTime(clip.volume * clipGain(clip, local), startAt);
      for (const point of [
        clip.fadeIn,
        clip.duration - clip.fadeOut,
        clip.duration,
      ].sort((a, b) => a - b)) {
        if (point > local)
          gain.gain.linearRampToValueAtTime(
            clip.volume * clipGain(clip, point),
            startAt + point - local,
          );
      }
      source.start(
        startAt,
        ranged ? 0 : sourceStart,
        length * clip.speed,
      );
      source.stop(startAt + length);
      scheduled.push(source);
    }
    return scheduled;
  } catch (error) {
    scheduled.forEach((s) => {
      try {
        s.stop();
      } catch {}
    });
    throw error;
  }
}
export async function mixEditorAudio(
  timeline: Timeline,
  resources: EditorResources,
  range?: { start: number; end: number },
) {
  const context = new OfflineAudioContext(
    2,
    Math.max(1, Math.ceil((range ? range.end - range.start : timelineDuration(timeline)) * 48000)),
    48000,
  );
  const sources = await scheduleEditorAudio(
    context,
    context.destination,
    timeline,
    resources,
    range?.start || 0,
    0,
    range?.end,
    Boolean(range),
  );
  if (!sources.length) return null;
  return context.startRendering();
}
export type EditorExportOptions = {
  resolver?: MediaResolver;
  format?: "mp4" | "webm";
  bitrate?: number;
  onProgress?: (value: number) => void;
  signal?: AbortSignal;
};
/** Small exports can return a Blob. Long exports must write incrementally to disk. */
export async function exportEditorVideo(raw: Timeline, media: EditorMedia[], options: EditorExportOptions = {}) {
  if (timelineDuration(raw) > 600) throw new Error("For exports longer than ten minutes, use streaming export to a local file.");
  return (await renderVideo(raw, media, options))!;
}
export async function exportEditorVideoToStream(raw: Timeline, media: EditorMedia[], stream: WritableStream<StreamTargetChunk>, options: EditorExportOptions = {}) {
  await renderVideo(raw, media, options, stream);
}
async function renderVideo(raw: Timeline, media: EditorMedia[], options: EditorExportOptions, stream?: WritableStream<StreamTargetChunk>) {
  const timeline = timelineSchema.parse(raw), duration = timelineDuration(timeline);
  if (!duration || duration > EDITOR_MAX_SECONDS) throw new Error("Video exports require a timeline between one frame and one hour.");
  await loadEditorFonts(timeline.clips.filter(clip => clip.kind === "text" && !timeline.tracks.find(track => track.id === clip.trackId)?.hidden).map(clip => clip.fontFamily));
  const format = options.format || "mp4", codec = format === "mp4" ? "avc" : "vp9", audioCodec = format === "mp4" ? "aac" : "opus";
  if (!(await canEncodeVideo(codec, { width: timeline.width, height: timeline.height }))) throw new Error(`This browser cannot encode ${format.toUpperCase()}. Try another format or a browser with WebCodecs support.`);
  const resources = new EditorResources(media, options.resolver);
  let output: Output | undefined;
  const check = () => { if (options.signal?.aborted) throw new DOMException("Export cancelled", "AbortError"); };
  try {
    check();
    let hasAudio = false;
    for (const clip of timeline.clips.filter(clip => ["audio", "video", "shot"].includes(clip.kind) && clip.volume > 0 && !timeline.tracks.find(track => track.id === clip.trackId && (track.hidden || track.muted)))) {
      const resource = await resources.get(clip.assetId || clip.shot?.resultAssetId || "");
      if (await resource.input?.getPrimaryAudioTrack()) { hasAudio = true; break; }
    }
    if (hasAudio && audioCodec === "aac" && !(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000 }))) {
      // Some WebCodecs implementations decode AAC but cannot encode it. Load the
      // small software audio encoder only when needed; frames remain on device.
      const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
      registerAacEncoder();
    }
    if (hasAudio && !(await canEncodeAudio(audioCodec, { numberOfChannels: 2, sampleRate: 48000 }))) throw new Error(`This browser cannot encode ${audioCodec.toUpperCase()} audio. Choose WebM to preserve sound.`);
    const bufferTarget = stream ? undefined : new BufferTarget();
    output = new Output({ target: stream ? new StreamTarget(stream, { chunked: true, chunkSize: 1024 * 1024 }) : bufferTarget!, format: format === "mp4" ? new Mp4OutputFormat({ fastStart: stream ? "fragmented" : "in-memory" }) : new WebMOutputFormat() });
    const canvas = document.createElement("canvas"); canvas.width = timeline.width; canvas.height = timeline.height;
    const bitrate = Math.max(500_000, Math.min(30_000_000, options.bitrate || 6_000_000));
    const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 }); output.addVideoTrack(video, { frameRate: timeline.fps });
    const audioSource = hasAudio ? new AudioBufferSource({ codec: audioCodec, bitrate: 192_000 }) : null;
    if (audioSource) output.addAudioTrack(audioSource);
    await output.start();
    const frames = Math.ceil(duration * timeline.fps), blockFrames = timeline.fps * 4;
    for (let first = 0; first < frames; first += blockFrames) {
      check();
      const last = Math.min(frames, first + blockFrames), start = first / timeline.fps, end = Math.min(duration, last / timeline.fps);
      const keep = timelineMediaIds({ ...timeline, clips: timeline.clips.filter(clip => clip.start < end + 2 && clip.start + clip.duration > start - 2) });
      resources.releaseExcept(new Set(keep));
      if (audioSource) {
        const buffer = await mixEditorAudio(timeline, resources, { start, end }) || new AudioBuffer({ numberOfChannels: 2, sampleRate: 48000, length: Math.max(1, Math.round((end - start) * 48000)) });
        check(); await audioSource.add(buffer);
      }
      for (let i = first; i < last; i++) {
        check(); const timestamp = i / timeline.fps;
        await drawEditorFrame(canvas, timeline, timestamp, resources);
        await video.add(timestamp, Math.min(1 / timeline.fps, duration - timestamp));
        if (i % 5 === 0) { options.onProgress?.(.02 + .96 * i / frames); await new Promise(resolve => setTimeout(resolve, 0)); }
      }
    }
    video.close(); audioSource?.close(); await output.finalize(); check(); options.onProgress?.(1);
    if (bufferTarget) {
      if (!bufferTarget.buffer) throw new Error("The encoder produced no output.");
      return new Blob([bufferTarget.buffer], { type: `video/${format}` });
    }
  } catch (error) { await output?.cancel().catch(() => undefined); throw error; }
  finally { resources.dispose(); }
}
