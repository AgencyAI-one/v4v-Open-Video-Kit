import { CustomVideoDecoder, VideoSample, registerDecoder, type EncodedPacket, type VideoCodec, type InputVideoTrack } from 'mediabunny';
import { HEVCDecoder } from '@hevcjs/core/decoder';

function codecBase() { return new URL('/codecs/', location.origin).href; }

let glue: Promise<void> | undefined;
function loadWasmGlue() {
  if (typeof (globalThis as unknown as { HEVCDecoderModule?: unknown }).HEVCDecoderModule === 'function') return Promise.resolve();
  return glue ||= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script'); script.src = new URL('hevc-decode.js', codecBase()).href;
    script.onload = () => { if (typeof (globalThis as unknown as { HEVCDecoderModule?: unknown }).HEVCDecoderModule === 'function') resolve(); else { glue = undefined; reject(new Error('HEVC decoder module did not initialize.')); } };
    script.onerror = () => { script.remove(); glue = undefined; reject(new Error('Could not load the local HEVC decoder. Check the connection and retry.')); };
    document.head.append(script);
  });
}

type Picture = { cvsId: number; poc: number };
type Frame = ReturnType<HEVCDecoder['drain']>[number];
function annexB(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((sum, p) => sum + p.length + 4, 0));
  let offset = 0; for (const part of parts) { result[offset + 3] = 1; result.set(part, offset + 4); offset += part.length + 4; }
  return result;
}
function configRecord(config: VideoDecoderConfig) {
  const value = config.description;
  if (!value) throw new Error('HEVC source is missing its decoder configuration.');
  const record = ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(value);
  if (record.length < 23) throw new Error('Truncated HEVC configuration.');
  const parts: Uint8Array[] = []; let offset = 23;
  for (let i = 0; i < record[22]; i++) {
    if (offset + 3 > record.length) throw new Error('Truncated HEVC parameters.');
    const count = record[offset + 1] * 256 + record[offset + 2]; offset += 3;
    for (let n = 0; n < count; n++) {
      if (offset + 2 > record.length) throw new Error('Truncated HEVC parameter length.');
      const size = record[offset] * 256 + record[offset + 1]; offset += 2;
      if (offset + size > record.length) throw new Error('Truncated HEVC parameter data.');
      parts.push(record.subarray(offset, offset + size)); offset += size;
    }
  }
  return { length: (record[21] & 3) + 1, profile: record[1] & 31, chroma: record[16] & 3, depth: (record[17] & 7) + 8, parameters: annexB(parts) };
}
/** Bounded streaming fallback for Main/Main10 4:2:0. Uses the existing Mediabunny registry. */
class SoftwareHevcDecoder extends CustomVideoDecoder {
  private decoder?: HEVCDecoder;
  private length = 4;
  private pending: { timestamp: number; duration: number }[] = [];
  private suppressed: Picture[] = [];
  private lastYield = 0;
  static supports(codec: VideoCodec, config: VideoDecoderConfig) {
    if (codec !== 'hevc') return false;
    try { const info = configRecord(config); return [1, 2].includes(info.profile) && info.chroma === 1 && info.depth <= 10; } catch { return false; }
  }
  async init() {
    const config = configRecord(this.config); this.length = config.length;
    await loadWasmGlue();
    this.decoder = await HEVCDecoder.create({ wasmUrl: new URL('hevc-decode.js', codecBase()).href, wasmBinaryUrl: new URL('hevc-decode.wasm', codecBase()).href });
    this.decoder.feed(config.parameters); this.lastYield = performance.now();
  }
  async decode(packet: EncodedPacket) {
    this.pending.push({ timestamp: packet.timestamp, duration: packet.duration }); this.pending.sort((a, b) => a.timestamp - b.timestamp);
    const parts: Uint8Array[] = []; let offset = 0;
    while (offset + this.length <= packet.data.length) {
      let size = 0; for (let i = 0; i < this.length; i++) size = size * 256 + packet.data[offset++];
      if (size <= 0 || offset + size > packet.data.length) throw new Error('Invalid HEVC packet length.');
      parts.push(packet.data.subarray(offset, offset + size)); offset += size;
    }
    if (offset !== packet.data.length) throw new Error('Truncated HEVC packet.');
    this.decoder!.feed(annexB(parts)); this.suppressed.push(...this.decoder!.takeSuppressedPictures()); this.emit(this.decoder!.drain());
    if (performance.now() - this.lastYield > 12) { await new Promise(resolve => setTimeout(resolve, 0)); this.lastYield = performance.now(); }
  }
  private emit(frames: Frame[]) {
    for (const frame of frames) {
      for (let i = this.suppressed.length - 1; i >= 0; i--) {
        const picture = this.suppressed[i];
        if (picture.cvsId < frame.cvsId || picture.cvsId === frame.cvsId && picture.poc < frame.poc) { this.suppressed.splice(i, 1); this.pending.shift(); }
      }
      const slot = this.pending.shift(); if (!slot) continue;
      const data = new Uint8Array(frame.y.length + frame.cb.length + frame.cr.length), shift = Math.max(0, frame.bitDepth - 8);
      let offset = 0; for (const plane of [frame.y, frame.cb, frame.cr]) for (const value of plane) data[offset++] = value >> shift;
      this.onSample(new VideoSample(data, { format: 'I420', codedWidth: frame.width, codedHeight: frame.height, timestamp: slot.timestamp, duration: slot.duration }));
    }
  }
  flush() { if (this.decoder) this.emit(this.decoder.flush()); this.pending = []; this.suppressed = []; }
  close() { this.decoder?.destroy(); this.decoder = undefined; this.pending = []; this.suppressed = []; }
}
let registered = false;
export async function ensureVideoDecoder(track: InputVideoTrack) {
  if (await track.canDecode()) return;
  if (track.codec === 'hevc') {
    if (!registered) { registerDecoder(SoftwareHevcDecoder); registered = true; }
    if (await track.canDecode()) return;
  }
  throw new Error(`This browser cannot decode ${track.codec || 'this video codec'}. MOV is supported with H.264 and HEVC Main/Main10; other codecs such as ProRes need an H.264 MP4 copy or explicit server processing. The original was not uploaded.`);
}
