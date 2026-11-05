/** Chromium cannot reliably createImageBitmap directly from an SVG Blob. */
export async function decodeImageBitmap(blob: Blob, svgResolution = 2048): Promise<ImageBitmap> {
  if (!/^image\/svg\+xml(?:;|$)/i.test(blob.type)) return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image(); image.src = url; await image.decode();
    if (!(image.naturalWidth > 0 && image.naturalHeight > 0) || image.naturalWidth * image.naturalHeight > 40_000_000) throw new Error("SVG dimensions must be positive and at most 40 megapixels.");
    const scale = svgResolution ? svgResolution / Math.max(image.naturalWidth, image.naturalHeight) : 1;
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return createImageBitmap(canvas);
  } finally { URL.revokeObjectURL(url); }
}
