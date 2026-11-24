import { ease } from "../core/animation.js";
import { readableColor } from "../core/color.js";
import { editorialPhotoPlacement, visibleEditorialLine } from "../core/editorial-photo.js";
import { editorialSettingsSchema } from "../core/editorial-scenes.js";
import type { LibrarySceneProps } from "../core/library-scene-props.js";
import type { LibraryMediaFrame, LibraryTextWriter } from "./reviewed-scenes.js";
import { drawLessonIcon, iconPosition } from "./lesson-icons.js";

type Rectangle = [x: number, y: number, width: number, height: number];
type Point = [x: number, y: number];
const fullImage: Rectangle = [0, 0, 1, 1];
const TAU = 2 * Math.PI;
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const mix = (start: number, end: number, progress: number) => start + (end - start) * progress;

function rounded(c: CanvasRenderingContext2D, box: Rectangle, radius: number) {
  c.beginPath();
  c.roundRect(...box, Math.min(radius, box[2] / 2, box[3] / 2));
}

function fill(c: CanvasRenderingContext2D, box: Rectangle, color: string, radius = 0) {
  rounded(c, box, radius);
  c.fillStyle = color;
  c.fill();
}

function stroke(c: CanvasRenderingContext2D, a: Point, b: Point, amount = 1) {
  c.beginPath();
  c.moveTo(...a);
  c.lineTo(mix(a[0], b[0], amount), mix(a[1], b[1], amount));
  c.stroke();
}

function mediaWindow(c: CanvasRenderingContext2D, media: LibraryMediaFrame | undefined, box: Rectangle, crop: Rectangle, contain: boolean, radius: number, overlay?: (locate: (point: Point) => Point, size: number) => void) {
  if (!media) return;
  const [x, y, w, h] = box;
  const [sx, sy, sw, sh] = crop.map((value, i) => value * (i % 2 ? media.height : media.width));
  const scale = (contain ? Math.min : Math.max)(w / sw, h / sh);
  const width = sw * scale, height = sh * scale;
  c.save();
  rounded(c, box, radius);
  c.clip();
  const left = x + (w - width) / 2, top = y + (h - height) / 2;
  c.drawImage(media, sx, sy, sw, sh, left, top, width, height);
  overlay?.(([px, py]) => [left + (px - crop[0]) * media.width * scale, top + (py - crop[1]) * media.height * scale], Math.min(media.width, media.height) * scale);
  c.restore();
}

function kineticTitle(c: CanvasRenderingContext2D, title: string, box: Rectangle, size: number, font: (size: number) => string, color: string, accent: string, staticFrame: boolean, time: number, stagger: number, highlight?: number) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return;
  const [x, y, width, height] = box;
  let lines: { text: string; width: number; index: number }[][] = [], gap = 0;
  for (let attempt = 0; attempt < 24; attempt++) {
    c.font = font(size);
    gap = c.measureText(" ").width;
    lines = [[]];
    let advance = 0;
    words.forEach((text, index) => {
      const measured = c.measureText(text).width;
      if (advance && advance + gap + measured > width) { lines.push([]); advance = 0; }
      advance += (advance ? gap : 0) + measured;
      lines.at(-1)!.push({ text, width: measured, index });
    });
    if (lines.length * size * 1.18 <= height && lines.every(line => line.every(word => word.width <= width))) break;
    size *= .91;
  }
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  for (const [row, line] of lines.entries()) {
    const lineWidth = line.reduce((sum, word) => sum + word.width, 0) + gap * (line.length - 1);
    let left = x + Math.max(0, (width - lineWidth) / 2);
    for (const word of line) {
      const progress = staticFrame ? 1 : ease((time - word.index * stagger) / .28, "ease-out");
      c.save();
      c.globalAlpha *= progress;
      c.fillStyle = word.index === highlight ? accent : color;
      c.fillText(word.text, left, y + (row * 1.18 + .95 + (1 - progress) * .42) * size, width);
      c.restore();
      left += word.width + gap;
    }
  }
}

export function drawEditorialScene(
  c: CanvasRenderingContext2D, props: LibrarySceneProps, time: number, duration: number,
  w: number, h: number, media: readonly (LibraryMediaFrame | undefined)[], write: LibraryTextWriter,
  colors: { background: string; foreground: string; accent: string }, font: (size: number) => string,
) {
  const settings = props.editorial ?? editorialSettingsSchema.parse({});
  const { background: bg, foreground: fg, accent } = colors;
  const short = Math.min(w, h), still = props.intensity === 0;
  const enter = (at: number, seconds = .46, easing = "ease-out") => still ? 1 : ease((time - at) / seconds, easing);
  const themeInk = readableColor(accent, "#ffffff", "#171c23");
  const lightInk = readableColor(bg, fg, "#ffffff");
  const titlesOnPhoto = props.recipeId === "editorial-photo" || props.recipeId === "kinetic-words" && media[0];
  const titleInk = titlesOnPhoto || props.transparent ? "#ffffff" : lightInk;
  const image = media[0];

  if (!props.transparent) fill(c, [0, 0, w, h], props.recipeId === "media-cascade" ? accent : bg);

  function label(text: string, x: number, y: number, width: number, color = bg, chipInk = lightInk) {
    if (!text) return;
    const height = short * .089;
    fill(c, [x, y, width, height], color, height / 2);
    c.fillStyle = chipInk;
    write(text, x + width * .06, y + height * .13, width * .88, height * .74, short * .035, "center");
  }

  function check(x: number, y: number, amount: number) {
    const r = short * .027;
    c.strokeStyle = accent;
    c.lineWidth = short * .009;
    c.lineCap = "round";
    stroke(c, [x - r, y], [x - .21 * r, y + .65 * r], clamp(amount * 2));
    if (amount > .5) stroke(c, [x - .21 * r, y + .65 * r], [x + r, y - .8 * r], amount * 2 - 1);
  }

  function frame(box: Rectangle, color: string, amount: number) {
    if (amount <= 0) return;
    const [x, y, width, height] = box, perimeter = 2 * (width + height);
    c.save();
    c.strokeStyle = color;
    c.lineWidth = short * .008;
    c.setLineDash([perimeter * amount, perimeter * (1 - amount) + .01]);
    c.strokeRect(x, y, width, height);
    c.restore();
  }

  function markAt(x: number, y: number, kind: typeof settings.marks[number]["kind"], size: number, color: string, amount: number) {
    if (amount <= 0) return;
    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = short * .007;
    c.lineCap = "round";
    c.beginPath();
    switch (kind) {
      case "dot":
        c.arc(x, y, size * .32 * amount, 0, TAU);
        c.fill();
        break;
      case "pin":
        c.moveTo(x, y); c.lineTo(x - size * .32 * amount, y - size * .58 * amount);
        c.quadraticCurveTo(x, y - size * 1.4 * amount, x + size * .32 * amount, y - size * .58 * amount);
        c.closePath();
        c.fill();
        break;
      case "arrow":
        stroke(c, [x - size, y + size], [x, y], amount);
        if (amount >= 1) {
          stroke(c, [x - size * .44, y], [x, y]);
          stroke(c, [x, y + size * .44], [x, y]);
        }
        break;
      case "ring":
      case "double-ring":
        c.arc(x, y, size, -Math.PI / 2, -Math.PI / 2 + TAU * amount);
        c.stroke();
        if (kind === "double-ring") {
          c.beginPath();
          c.arc(x, y, size * 1.3, -Math.PI / 2, -Math.PI / 2 + TAU * amount);
          c.stroke();
        }
        break;
    }
    c.restore();
  }

  function drawMarks(locate: (point: Point) => Point, imageShort: number, appearAt = 0) {
    settings.marks.forEach(mark => {
      const amount = enter(mark.at ?? appearAt, mark.duration);
      const color = mark.color ?? accent;
      if (mark.kind === "frame" && mark.region) {
        const [left, top, width, height] = mark.region;
        const a = locate([left, top]), b = locate([left + width, top + height]);
        frame([...a, b[0] - a[0], b[1] - a[1]], color, amount);
      } else {
        markAt(...locate(mark.point), mark.kind, mark.size * imageShort, color, amount);
      }
    });
  }

  function photo(fit: "cover" | "contain") {
    if (!image) return;
    const { x, y, width: iw, height: ih, locate } = editorialPhotoPlacement(
      { width: w, height: h }, image, fit, settings.camera, still ? 0 : clamp(time / duration),
    );
    c.save();
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    c.drawImage(image, x, y, iw, ih);
    if (props.title && fit === "cover" && props.recipeId !== "kinetic-words") {
      const gradient = c.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, "#0b1026aa");
      gradient.addColorStop(.44, "#0b102600");
      gradient.addColorStop(1, "#0b1026a8");
      c.fillStyle = gradient;
      c.fillRect(0, 0, w, h);
    }
    drawMarks(locate, Math.min(iw, ih));
    settings.dimensions.forEach(line => {
      const progress = enter(line.at ?? 0, line.duration, "linear");
      if (progress <= 0) return;
      const a = locate(line.from), b = locate(line.to), tick = short * .016;
      const visible = visibleEditorialLine(a, b, { width: w, height: h });
      const end = Math.min(visible?.end ?? 0, progress);
      if (!visible || end <= visible.start) return;
      const along = (amount: number): Point => [mix(a[0], b[0], amount), mix(a[1], b[1], amount)];
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]), dx = Math.sin(angle) * tick, dy = Math.cos(angle) * tick;
      c.strokeStyle = accent;
      c.lineWidth = short * .007;
      stroke(c, along(visible.start), along(end));
      const ticks = [visible.start === 0 ? a : undefined, end === progress ? along(end) : undefined];
      for (const point of ticks) if (point) {
        const [cx, cy] = point;
        stroke(c, [cx - dx, cy + dy], [cx + dx, cy - dy]);
      }
      const counter = line.counter, number = counter ? mix(counter.from, counter.to, progress).toFixed(counter.decimals) + counter.suffix : "";
      const caption = counter ? line.label.includes("{value}") ? line.label.replace("{value}", number) : line.label + " · " + number : line.label;
      const captionWidth = w * .48;
      const [cx, cy] = along((visible.start + visible.end) / 2);
      label(caption, clamp(cx - captionWidth / 2, w * .03, w * .97 - captionWidth), clamp(cy - short * .113, h * .03, h - short * .13), captionWidth);
    });
    c.restore();
  }

  function cards(style: "swatches" | "checks" | "numbered" | "chips", startY: number) {
    const items = props.items.slice(0, style === "checks" ? 5 : 8);
    const columns = style === "checks" || style === "numbered" ? 1 : Math.min(3, items.length);
    const width = w * .86 / Math.max(1, columns), row = Math.min(short * .105, (h * .95 - startY) / Math.max(1, Math.ceil(items.length / Math.max(1, columns))));
    items.forEach((item, index) => {
      const progress = enter(settings.windows[index]?.at ?? index * .14, .42, "back-out");
      if (progress <= 0) return;
      const x = w * .07 + index % columns * width, y = startY + Math.floor(index / columns) * row + (1 - progress) * short * .04;
      const prefix = style === "numbered" ? String(index + 1).padStart(2, "0") + " · " : "";
      const paint = style === "swatches" ? settings.swatches[index] ?? bg : bg;
      label(prefix + item, x, y, width * .94, paint, readableColor(paint, fg, "#141821"));
      if (style === "checks") check(x + width * .072, y + short * .04, clamp(progress));
    });
  }

  function windowAt(input: LibraryMediaFrame | undefined, box: Rectangle, angle: number, crop: Rectangle, contain = false, outline = accent, aboutImage?: Parameters<typeof mediaWindow>[6]) {
    const radius = short * .043;
    c.save();
    c.translate(box[0] + box[2] / 2, box[1] + box[3] / 2);
    c.rotate(angle);
    const centered: Rectangle = [-box[2] / 2, -box[3] / 2, box[2], box[3]];
    fill(c, centered, bg, radius);
    mediaWindow(c, input, centered, crop, contain, radius, aboutImage);
    rounded(c, centered, radius);
    c.lineWidth = short * .012;
    c.strokeStyle = outline;
    c.stroke();
    c.restore();
  }

  function phone(input: LibraryMediaFrame | undefined, x: number, y: number, width: number, height: number, tilt: number) {
    windowAt(input, [x, y, width, height], tilt, fullImage, false, "#111722");
  }

  switch (props.recipeId) {
    case "editorial-photo":
    case "kinetic-words":
      photo("cover");
      if (settings.list) cards(settings.list, h * .63);
      break;
    case "progress-marks":
      photo("contain");
      break;
    case "phone-feature": {
      const rise = enter(0, .56, "back-out"), lift = enter(settings.windows[0]?.at ?? .24, .48, "back-out");
      const phoneWidth = Math.min(w * .69, h * .34);
      phone(image, (w - phoneWidth) / 2, h * (.23 + (1 - rise) * .64), phoneWidth, h * .66, -.12);
      if (lift > 0) {
        windowAt(image, [w * .09, h * (.48 + (1 - lift) * .19), w * .82, h * .16], .035, settings.detailCrop ?? fullImage,
          false, accent, (locate, size) => drawMarks(locate, size, .5));
      }
      break;
    }
    case "media-cascade": {
      const windowWidth = w * .66, windowHeight = h * (h > w ? .25 : .52);
      for (let i = 0; i < 3; i++) {
        const window = settings.windows[i];
        const stage = enter(window?.at ?? i * .19, .52, "back-out");
        if (stage <= 0) continue;
        const x = w * (.08 + i * .08), y = h * ((h > w ? .25 : .23) + i * .106 - (1 - stage) * .8);
        windowAt(media[i % media.length], [x, y, windowWidth, windowHeight], (i - 1) * .105, window?.crop ?? fullImage, false, window?.color ?? bg);
      }
      break;
    }
    case "phone-rows": {
      const phoneWidth = Math.min(w * .44, h * .32);
      phone(image, w * .083, h * (.23 + (1 - enter(0)) * .58), phoneWidth, h * .63, -.10);
      const count = Math.max(1, Math.min(3, Math.max(settings.windows.length, media.length - 1, props.items.length)));
      for (let i = 0; i < count; i++) {
        const window = settings.windows[i], stage = enter(window?.at ?? .19 + i * .2, .5, "back-out");
        if (stage <= 0) continue;
        const x = w * (.48 + (1 - stage) * .63), y = h * (.32 + i * .16);
        windowAt(media[i + 1] ?? image, [x, y, w * .43, h * .12], .035 * (i - 1), window?.crop ?? settings.detailCrop ?? fullImage, false, window?.color ?? accent);
      }
      break;
    }
    case "chart-chips":
      windowAt(image, [w * .09, h * (.30 + (1 - enter(0)) * .25), w * .82, h * .37], -.19 * (1 - enter(0)), settings.detailCrop ?? fullImage, true);
      cards("chips", h * .73);
      break;
    case "paired-phones": {
      const phoneWidth = Math.min(w * .37, h * .31), y = h * (.25 + (1 - enter(0)) * .67);
      phone(image, w * .085, y, phoneWidth, h * .59, .115);
      phone(media[1], w - w * .085 - phoneWidth, y, phoneWidth, h * .59, -.115);
      markAt(w * .5, h * .55, "dot", short * (.08 + (still ? 0 : .022 * Math.sin(time * TAU))), accent, enter(.33));
      label(props.items[0], w * .11, h * .84, w * .33);
      label(props.items[1], w * .56, h * .84, w * .33);
      break;
    }
    case "checked-cards": {
      const count = Math.max(2, Math.min(3, Math.max(media.length, props.items.length)));
      for (let i = 0; i < count; i++) {
        const cue = settings.windows[i]?.at ?? i * .21;
        const stage = enter(cue, .55, "back-out");
        if (stage <= 0) continue;
        const x = w * (.115 + (1 - stage) * (i % 2 ? 1 : -1)), y = h * (.26 + i * .20);
        const body: Rectangle = [x, y, w * .77, h * .17];
        fill(c, body, fg + (fg.length === 7 ? "26" : ""), short * .036);
        if (media[i]) mediaWindow(c, media[i], [x + w * .035, y + h * .012, w * .44, h * .146], settings.windows[i]?.crop ?? fullImage, false, short * .02);
        if (props.items[i]) {
          c.fillStyle = lightInk;
          write(props.items[i], x + w * (media[i] ? .49 : .04), y + h * .032, w * (media[i] ? .19 : .59), h * .10, short * .044);
        }
        check(x + w * .705, y + h * .085, enter(cue + .27, .30));
      }
      break;
    }
    case "crossed-grid": {
      c.strokeStyle = fg;
      c.lineWidth = short * .005;
      for (let i = 0; i < 5; i++) stroke(c, [w * .14, h * (.32 + i * .09)], [w * .86, h * (.32 + i * .09)], enter(i * .055));
      for (let i = 0; i < 4; i++) stroke(c, [w * (.14 + i * .24), h * .32], [w * (.14 + i * .24), h * .68], enter(.15 + i * .065));
      c.strokeStyle = "#e74354";
      c.lineWidth = short * .026;
      c.lineCap = "round";
      stroke(c, [w * .26, h * .37], [w * .74, h * .63], enter(.50, .25));
      stroke(c, [w * .74, h * .37], [w * .26, h * .63], enter(.73, .27));
      break;
    }
    case "kinetic-outro": {
      const glow = c.createRadialGradient(w * .5, h * .34, 0, w * .5, h * .34, short * .36);
      glow.addColorStop(0, accent.slice(0, 7) + "72");
      glow.addColorStop(1, accent.slice(0, 7) + "00");
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);
      mediaWindow(c, image, [w * .31, h * .19, w * .38, h * .29], fullImage, true, short * .05);
      c.save();
      c.globalAlpha *= enter(.4);
      label(props.items[0] ?? props.subtitle, w * .23, h * .75, w * .54, accent, themeInk);
      c.restore();
      break;
    }
    case "overview-lens": {
      if (!image) break;
      const crop = settings.detailCrop ?? fullImage;
      const area: Rectangle = [w * .08, h * .18, w * .84, h * .32];
      const scale = Math.min(area[2] / image.width, area[3] / image.height);
      const iw = image.width * scale, ih = image.height * scale, ix = area[0] + (area[2] - iw) / 2, iy = area[1] + (area[3] - ih) / 2;
      const region: Rectangle = [ix + crop[0] * iw, iy + crop[1] * ih, crop[2] * iw, crop[3] * ih];
      mediaWindow(c, image, area, fullImage, true, short * .027);
      c.save();
      c.beginPath();
      c.rect(ix, iy, iw, ih);
      c.rect(...region);
      c.fillStyle = "#00000080";
      c.fill("evenodd");
      c.restore();
      frame(region, accent, 1);
      mediaWindow(c, image, [w * .04, h * .54, w * .92, h * .29], crop, true, short * .027);
      c.fillStyle = lightInk;
      write(props.subtitle, w * .06, h * .86, w * .88, h * .10, short * .058, "center");
      break;
    }
    case "lesson-icons":
      for (const [i, icon] of settings.icons.entries()) {
        const progress = enter(icon.at ?? i * (settings.icons.length <= 3 ? .28 : .4), .5, "back-out");
        if (progress <= 0) continue;
        const [nx, ny] = iconPosition(icon.zone);
        const dx = icon.enter === "right" ? .86 : icon.enter === "left" ? -.86 : 0;
        const dy = icon.enter === "top" ? -.86 : 0;
        const scale = icon.enter === "pop" ? progress : 1;
        c.save();
        c.translate((nx + (1 - progress) * dx) * w, (ny + (1 - progress) * dy) * h);
        c.scale(short * .06 * scale, short * .06 * scale);
        drawLessonIcon(c, icon.icon, accent);
        c.restore();
      }
      break;
  }
  const position = settings.words?.position ?? (props.recipeId === "kinetic-outro" || props.recipeId === "kinetic-words" ? "center" : "top");
  const y = position === "center" ? h * (props.recipeId === "kinetic-outro" ? .54 : .43) : position === "bottom" ? h * .76 : h * .059;
  kineticTitle(c, props.title, [w * .055, y, w * .89, h * .22], short * .109, font,
    props.recipeId === "media-cascade" ? themeInk : titleInk, props.recipeId === "media-cascade" ? bg : accent,
    still, time, settings.words?.stagger ?? .1, settings.words?.highlightWord);
}
