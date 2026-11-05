import { decodeImageBitmap } from "../renderer/image-bitmap.js";

export async function editorRequest<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(
      typeof data.error === "string"
        ? data.error
        : data.error?.message || "Request failed.",
    );
    Object.assign(error, { status: response.status });
    throw error;
  }
  return data as T;
}
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function probeLocalMedia(
  file: Blob,
  kind: "video" | "image" | "audio",
) {
  if (kind === "image") {
    const bitmap = await decodeImageBitmap(file, 0);
    const dimensions = {
      duration: 0,
      width: bitmap.width,
      height: bitmap.height,
    };
    bitmap.close();
    return dimensions;
  }
  const { Input, BlobSource, ALL_FORMATS } = await import("mediabunny");
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    return {
      duration: await input.computeDuration(),
      width: track?.displayWidth,
      height: track?.displayHeight,
    };
  } finally {
    input.dispose();
  }
}
