import { runProcess } from "./process.js";
import { KitError } from "./errors.js";
import { probeSvg } from "./svg-probe.js";

export const SAFE_MEDIA_INPUT = ["-protocol_whitelist", "file,pipe", "-format_whitelist", "mov,matroska,webm,mp3,wav,ogg,aac,flac,image2,png_pipe,jpeg_pipe,webp_pipe,bmp_pipe,gif"];
export type MediaProbe = { kind: "video" | "image" | "audio"; duration: number; videoDuration?: number; width?: number; height?: number; hasAudio: boolean; codec: string; mimeType: string; fps?: number };
type Stream = { codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string; avg_frame_rate?: string; nb_frames?: string; disposition?: { attached_pic?: number } };
export async function probeMedia(file: string): Promise<MediaProbe> {
  const svg = await probeSvg(file); if (svg) return svg;
  const { stdout } = await runProcess(process.env.V4V_FFPROBE || "ffprobe", ["-v", "error", ...SAFE_MEDIA_INPUT, "-show_entries", "format=format_name,duration:stream=codec_type,codec_name,width,height,duration,avg_frame_rate,nb_frames:stream_disposition=attached_pic", "-of", "json", file], { timeout: 20000, maxBytes: 131072 });
  const info = JSON.parse(stdout) as { format?: { duration?: string; format_name?: string }; streams?: Stream[] };
  const video = info.streams?.find(s => s.codec_type === "video" && !s.disposition?.attached_pic), audio = info.streams?.find(s => s.codec_type === "audio");
  const format = info.format?.format_name || "", image = /image2|_pipe/.test(format);
  if (!video && !audio) throw new KitError("INVALID_INPUT", "File has no readable image, video or audio stream.");
  const duration = image ? 0 : Number(info.format?.duration || video?.duration || audio?.duration);
  if (!image && (!Number.isFinite(duration) || duration <= 0 || duration > 86400)) throw new KitError("INVALID_INPUT", "Media duration must be positive and at most 24 hours.");
  if (video?.width && video.height && video.width * video.height > 40_000_000) throw new KitError("INVALID_INPUT", "Media exceeds 40 megapixels.");
  const [n, d] = (video?.avg_frame_rate || "0/1").split("/").map(Number);
  const mimeType = image ? ({ png: "image/png", mjpeg: "image/jpeg", webp: "image/webp", bmp: "image/bmp" }[video?.codec_name || ""] || "application/octet-stream") : video ? (/matroska|webm/.test(format) ? "video/webm" : "video/mp4") : /mp3/.test(format) ? "audio/mpeg" : /wav/.test(format) ? "audio/wav" : /ogg/.test(format) ? "audio/ogg" : /flac/.test(format) ? "audio/flac" : "audio/mp4";
  const videoDuration = Number(video?.duration);
  return { kind: image ? "image" : video ? "video" : "audio", duration,
    ...(video ? { width: video.width, height: video.height, fps: d ? n / d : 0 } : {}),
    ...(!image && Number.isFinite(videoDuration) && videoDuration > 0 ? { videoDuration } : {}),
    hasAudio: Boolean(audio), codec: video?.codec_name || audio?.codec_name || "unknown", mimeType };
}
