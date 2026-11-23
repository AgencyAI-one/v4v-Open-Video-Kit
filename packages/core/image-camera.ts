export function projectImageCamera(props: Record<string, unknown>, width: number, height: number, sourceWidth: number, sourceHeight: number, progress: number) {
  const number = (key: string, fallback: number) => typeof props[key] === "number" ? props[key] as number : fallback;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const mix = (start: number, end: number) => start + (end - start) * progress;
  const x = number("safeX", 0), y = number("safeY", 0);
  const [sx, sy, sw, sh] = (props.backgroundCrop as number[] | undefined) || [x, y, number("safeWidth", 1 - x), number("safeHeight", 1 - y)];
  const zoom = mix(number("fromZoom", 1), number("zoom", 2.5));
  const scale = Math.max(width / (sourceWidth * sw), height / (sourceHeight * sh)) * zoom;
  const imageWidth = sourceWidth * scale, imageHeight = sourceHeight * scale;
  const left = clamp(width / 2 - mix(number("fromX", .5), number("targetX", .5)) * imageWidth, width - (sx + sw) * imageWidth, -sx * imageWidth);
  const top = clamp(height / 2 - mix(number("fromY", .5), number("targetY", .5)) * imageHeight, height - (sy + sh) * imageHeight, -sy * imageHeight);
  return { left, top, width: imageWidth, height: imageHeight };
}
