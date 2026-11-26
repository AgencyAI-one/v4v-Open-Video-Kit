import { ease } from "../core/animation.js";
import { legibleInk } from "../core/product-style.js";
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

function cropAspect(media: LibraryMediaFrame, crop: Rectangle) {
  return media.width * crop[2] / (media.height * crop[3]);
}

function dimensionText(line: NonNullable<LibrarySceneProps["editorial"]>["dimensions"][number], progress: number) {
  if (!line.counter) return line.label;
  const { from, to, decimals, suffix } = line.counter;
  const match = /^([+-]?\d+(?:[.,]\d+)?)([^\d]*)$/u.exec(line.label);
  const current = mix(from, to, progress).toFixed(decimals);
  const normalize = (value: string) => value.trim().replace(/[″”]/gu, '"').replace(/[′’]/gu, "'");
  const repeated = match && Number(match[1].replace(",", ".")) === Number(to.toFixed(decimals))
    && (!suffix || normalize(match[2]) === normalize(suffix));
  if (repeated) return current + (match[2] || suffix);
  const number = current + suffix;
  return line.label.includes("{value}") ? line.label.replaceAll("{value}", number) : line.label + " · " + number;
}

function kineticTitle(c: CanvasRenderingContext2D, title: string, box: Rectangle, size: number, font: (size: number) => string, color: string, accent: string, staticFrame: boolean, time: number, stagger: number, highlight?: number, outline = false) {
  if (!title.trim()) return;
  const paragraphs = title.trim().split("\n").map(line => line.trim().split(/\s+/).filter(Boolean));
  const [x, y, width, height] = box;
  let lines: { text: string; width: number; index: number }[][] = [], gap = 0;
  for (let attempt = 0; attempt < 24; attempt++) {
    c.font = font(size);
    gap = c.measureText(" ").width;
    lines = [];
    let index = 0;
    for (const paragraph of paragraphs) {
      let line: typeof lines[number] = [], advance = 0;
      for (const text of paragraph) {
        const measured = c.measureText(text).width;
        if (advance && advance + gap + measured > width) {
          lines.push(line);
          line = [];
          advance = 0;
        }
        advance += (advance ? gap : 0) + measured;
        line.push({ text, width: measured, index: index++ });
      }
      if (line.length) lines.push(line);
    }
    if ((lines.length * 1.18 + .42) * size <= height && lines.every(line => line.every(word => word.width <= width))) break;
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
      const baseline = y + (row * 1.18 + .95 + (1 - progress) * .42) * size;
      if (outline) {
        c.lineWidth = size * .085;
        c.lineJoin = "round";
        c.strokeStyle = "#171923";
        c.strokeText(word.text, left, baseline, width);
      }
      c.fillText(word.text, left, baseline, width);
      c.restore();
      left += word.width + gap;
    }
  }
}

export function drawEditorialScene(
  c: CanvasRenderingContext2D, props: LibrarySceneProps, time: number, duration: number,
  w: number, h: number, media: readonly (LibraryMediaFrame | undefined)[], write: LibraryTextWriter,
  colors: { background: string; foreground: string; accent: string; titleSurface?: string }, font: (size: number) => string,
) {
  const settings = props.editorial ?? editorialSettingsSchema.parse({});
  const { background: bg, foreground: fg, accent } = colors;
  const short = Math.min(w, h), still = props.intensity === 0;
  const wide = w / h >= 1.35, portrait = h > w * 1.12;
  const image = media[0];
  const recipe = props.recipeId;
  const hasTitle = Boolean(props.title.trim());
  const photoTitle = Boolean(image && (recipe === "editorial-photo" || recipe === "kinetic-words"));
  const headerLocked = ["progress-marks", "overview-lens", "lesson-icons", "media-cascade", "phone-feature", "phone-rows", "checked-cards", "paired-phones", "chart-chips", "crossed-grid"].includes(recipe);
  const position = settings.words?.position ?? (recipe === "kinetic-outro" || recipe === "kinetic-words" ? "center" : "top");
  const titleY = position === "center" ? h * (recipe === "kinetic-outro" && image ? .53 : .34) : position === "bottom" ? h * (recipe === "editorial-photo" && props.subtitle ? .67 : .746) : h * .045;
  const titleHeight = h * (recipe === "paired-phones" ? .152 : headerLocked ? .18 : .22);
  const contentTop = hasTitle && headerLocked ? h * (recipe === "paired-phones" ? .218 : .265) : h * .09;
  const enter = (at: number, seconds = .46, easing = "ease-out") => still ? 1 : ease((time - at) / seconds, easing);
  const themeInk = legibleInk(accent, "#ffffff");
  const lightInk = legibleInk(bg, fg);
  const titleSurface = colors.titleSurface ?? "#171923";

  if (!props.transparent) fill(c, [0, 0, w, h], props.recipeId === "media-cascade" ? accent : bg);

  const chipSize = short * .044, chipHeight = short * .089, chipTextWidth = .88;
  function rowLabelSize(items: string[], width: number) {
    const labels = items.map(item => item.replace(/\s+/g, " ").trim());
    let size = chipSize;
    c.save();
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    while (size > 8) {
      c.font = font(size);
      const fits = labels.every(item => {
        const metrics = c.measureText(item);
        return metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight <= width * chipTextWidth
          && metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent <= chipHeight;
      });
      if (fits) break;
      size = Math.max(8, size * .9);
    }
    c.restore();
    return size;
  }

  function label(text: string, x: number, y: number, width: number, color = bg, chipInk = lightInk, size = chipSize) {
    if (!text) return;
    fill(c, [x, y, width, chipHeight], color, chipHeight / 2);
    c.fillStyle = chipInk;
    write(text, x + width * (1 - chipTextWidth) / 2, y, width * chipTextWidth, chipHeight, size, "center",
      { verticalAlign: "middle", singleLine: true });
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

  function drawMarks(locate: (point: Point) => Point, imageShort: number, appearAt = 0, include: (mark: typeof settings.marks[number]) => boolean = () => true) {
    settings.marks.forEach(mark => {
      if (!include(mark)) return;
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

  function photo(fit: "cover" | "contain", area: Rectangle = [0, 0, w, h]) {
    if (!image) return;
    const [left, top, width, height] = area;
    const placement = editorialPhotoPlacement({ width, height }, image, fit, settings.camera, still ? 0 : clamp(time / duration));
    const { width: iw, height: ih } = placement;
    const locate = (point: Point): Point => {
      const [x, y] = placement.locate(point);
      return [x + left, y + top];
    };
    c.save();
    c.beginPath();
    c.rect(left, top, width, height);
    c.clip();
    c.drawImage(image, left + placement.x, top + placement.y, iw, ih);
    drawMarks(locate, Math.min(iw, ih));
    settings.dimensions.forEach(line => {
      const progress = enter(line.at ?? 0, line.duration, "linear");
      if (progress <= 0) return;
      const a = locate(line.from), b = locate(line.to), tick = short * .016;
      const visible = visibleEditorialLine([a[0] - left, a[1] - top], [b[0] - left, b[1] - top], { width, height });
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
      const caption = dimensionText(line, progress);
      c.font = font(short * .044);
      const pillHeight = chipHeight;
      const captionWidth = Math.min(width * .66, Math.max(short * .105, c.measureText(caption).width * 1.08 + short * .04));
      const [cx, cy] = along((visible.start + visible.end) / 2);
      const vertical = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
      const side = cx < w / 2 ? 1 : -1;
      const gap = short * .022;
      const preferredX = vertical ? cx + side * gap - (side < 0 ? captionWidth : 0) : cx - captionWidth / 2;
      const preferredY = vertical ? cy - pillHeight / 2 : cy - pillHeight - gap;
      const margin = Math.min(width, height) * .022;
      let labelY = clamp(preferredY, top + margin, top + height - pillHeight - margin);
      const titleGuardEnd = titleY + titleHeight + (props.subtitle ? h * .081 : 0);
      if ((hasTitle || props.subtitle) && labelY < titleGuardEnd + gap && labelY + pillHeight > titleY - gap) {
        const below = titleGuardEnd + gap, above = titleY - gap - pillHeight;
        labelY = below + pillHeight <= top + height - margin ? below : Math.max(top + margin, above);
      }
      label(caption, clamp(preferredX, left + margin, left + width - captionWidth - margin), labelY, captionWidth);

    });
    c.restore();
  }

  function cards(style: "swatches" | "checks" | "numbered" | "chips", startY: number) {
    const items = props.items.slice(0, style === "checks" ? 5 : 8);
    const columns = style === "checks" || style === "numbered" ? 1 : Math.min(3, items.length);
    const width = w * .86 / Math.max(1, columns), row = Math.min(short * .105, (h * .95 - startY) / Math.max(1, Math.ceil(items.length / Math.max(1, columns))));
    const labelWidth = width * .94;
    const rowSizes = Array.from({ length: Math.ceil(items.length / Math.max(1, columns)) }, (_, rowIndex) =>
      columns > 1 ? rowLabelSize(items.slice(rowIndex * columns, (rowIndex + 1) * columns), labelWidth) : chipSize);
    items.forEach((item, index) => {
      const progress = enter(settings.windows[index]?.at ?? index * .14, .42, "back-out");
      if (progress <= 0) return;
      const rowIndex = Math.floor(index / columns);
      const x = w * .07 + index % columns * width, y = startY + rowIndex * row + (1 - progress) * short * .04;
      const prefix = style === "numbered" ? String(index + 1).padStart(2, "0") + " · " : "";
      const paint = style === "swatches" ? settings.swatches[index] ?? bg : bg;
      label(prefix + item, x, y, labelWidth, paint, legibleInk(paint, fg), rowSizes[rowIndex]);
      if (style === "checks") check(x + width * .072, y + chipHeight / 2, clamp(progress));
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

  function phone(input: LibraryMediaFrame | undefined, box: Rectangle, tilt: number, aboutImage?: Parameters<typeof mediaWindow>[6]) {
    windowAt(input, box, tilt, fullImage, true, "#111722", aboutImage);
  }

  function rowWindow(input: LibraryMediaFrame, [x, y, width, height]: Rectangle, crop: Rectangle, color: string) {
    const aspect = cropAspect(input, crop);
    const rowHeight = Math.min(height, width / aspect);
    const rowWidth = Math.min(width, height * aspect);
    windowAt(input, [x + (width - rowWidth) / 2, y + (height - rowHeight) / 2, rowWidth, rowHeight], 0, crop, true, color);
  }

  c.save();
  if (headerLocked && hasTitle && position === "bottom") c.translate(0, h * .038 - contentTop);
  switch (props.recipeId) {
    case "editorial-photo":
    case "kinetic-words":
      photo("cover");
      if (settings.list) cards(settings.list, h * .63);
      break;
    case "progress-marks":
      if (image && portrait && image.width > image.height) {
        const backdrop = editorialPhotoPlacement({ width: w, height: h }, image, "cover", { focal: [.5, .5], hold: true, zoom: 1 }, 0);
        c.save();
        c.globalAlpha *= .24;
        c.filter = `blur(${short * .035}px)`;
        c.drawImage(image, backdrop.x, backdrop.y, backdrop.width, backdrop.height);
        c.restore();
      }
      photo("contain", [w * .025, contentTop, w * .95, h * .95 - contentTop]);
      break;
    case "phone-feature": {
      const rise = enter(0, .56, "ease-out"), lift = enter(settings.windows[0]?.at ?? .24, .48, "ease-out");
      const crop = settings.detailCrop ?? fullImage;
      const [cx, cy, cw, ch] = crop;
      const inDetail = (mark: typeof settings.marks[number]) => {
        const [x, y] = mark.kind === "frame" && mark.region ? mark.region : mark.point;
        const rw = mark.kind === "frame" && mark.region ? mark.region[2] : 0;
        const rh = mark.kind === "frame" && mark.region ? mark.region[3] : 0;
        return x >= cx && y >= cy && x + rw <= cx + cw && y + rh <= cy + ch;
      };
      const phoneBox: Rectangle = wide ? [w * .05, contentTop, w * .34, h * .68] : [w * .19, contentTop, w * .62, h * .48];
      phoneBox[1] += (1 - rise) * h * .26;
      phone(image, phoneBox, -.035, (locate, size) => drawMarks(locate, size, .5, mark => lift <= 0 || !inDetail(mark)));
      if (lift > 0 && image) {
        const box: Rectangle = wide
          ? [w * .42, contentTop + h * (.05 + (1 - lift) * .15), w * .53, h * .55]
          : [w * .06, h * (.765 + (1 - lift) * .20), w * .88, h * .18];
        const aspect = cropAspect(image, crop);
        const height = Math.min(box[3], box[2] / aspect), width = Math.min(box[2], box[3] * aspect);
        windowAt(image, [box[0] + (box[2] - width) / 2, box[1] + (box[3] - height) / 2, width, height], 0, crop, true, accent,
          (locate, size) => drawMarks(locate, size, .5, inDetail));
      }
      break;
    }
    case "media-cascade": {
      const windowWidth = w * (wide ? .64 : .70), windowHeight = h * (portrait ? .23 : .39);
      c.save();
      c.beginPath();
      c.rect(0, contentTop, w, h - contentTop);
      c.clip();
      for (let i = 0; i < 3; i++) {
        const window = settings.windows[i];
        const stage = enter(window?.at ?? i * .19, .52, "ease-out");
        if (stage <= 0) continue;
        const x = w * (.07 + i * .08), y = contentTop + h * (.05 + i * .122 - (1 - stage) * .53);
        windowAt(media[i % media.length], [x, y, windowWidth, windowHeight], (i - 1) * .075, window?.crop ?? fullImage, false, window?.color ?? bg);
      }
      c.restore();
      break;
    }
    case "phone-rows": {
      const contentHeight = h * .95 - contentTop;
      const width = w * (portrait ? .39 : .34);
      phone(image, [w * .045, contentTop + (1 - enter(0)) * h * .25, width, contentHeight], 0);
      const count = Math.max(1, Math.min(3, Math.max(settings.windows.length, media.length - 1, props.items.length)));
      const slot = contentHeight / count;
      for (let i = 0; i < count; i++) {
        const window = settings.windows[i], stage = enter(window?.at ?? .19 + i * .2, .5, "ease-out");
        const input = media[i + 1] ?? image;
        if (stage <= 0 || !input) continue;
        const x = w * (.475 + (1 - stage) * .63), y = contentTop + slot * i;
        rowWindow(input, [x, y, w * .48, slot * .92], window?.crop ?? settings.detailCrop ?? fullImage, window?.color ?? accent);
      }
      break;
    }
    case "chart-chips":
      windowAt(image, [w * .075, contentTop + h * (1 - enter(0)) * .18, w * .85, h * .43], 0, settings.detailCrop ?? fullImage, true);
      cards("chips", h * .73);
      break;
    case "paired-phones": {
      const y = contentTop + (1 - enter(0)) * h * .3;
      const phonesHeight = h * (props.items.length ? .887 : .96) - contentTop;
      const phones: Rectangle[] = [[w * .035, y, w * .445, phonesHeight], [w * .52, y, w * .445, phonesHeight]];
      const size = rowLabelSize(props.items.slice(0, phones.length), phones[0][2]);
      for (const [i, box] of phones.entries()) {
        const screen = media[i];
        if (!screen) continue;
        const width = Math.min(box[2], box[3] * screen.width / screen.height);
        const height = Math.min(box[3], box[2] * screen.height / screen.width);
        phone(screen, [box[0] + (box[2] - width) / 2, box[1] + (box[3] - height) / 2, width, height], i ? -.028 : .028);
        label(props.items[i], box[0], h * .904, box[2], bg, lightInk, size);
      }
      markAt(w * .5, contentTop + phonesHeight / 2, "dot", short * (.055 + (still ? 0 : .015 * Math.sin(time * TAU))), accent, enter(.33));
      break;
    }
    case "checked-cards": {
      const count = Math.max(1, Math.min(3, Math.max(media.length, props.items.length)));
      const slot = (h * .945 - contentTop) / count;
      for (let i = 0; i < count; i++) {
        const cue = settings.windows[i]?.at ?? i * .21;
        const stage = enter(cue, .55, "ease-out");
        if (stage <= 0) continue;
        const x = w * (.065 + (1 - stage) * (i % 2 ? 1 : -1)), y = contentTop + i * slot;
        const body: Rectangle = [x, y, w * .87, slot * .86];
        fill(c, body, lightInk + "26", short * .029);
        const crop = settings.windows[i]?.crop;
        const input = media[i];
        const rowWithText = input && crop && cropAspect(input, crop) >= 2;
        if (input && rowWithText) {
          rowWindow(input, [x + w * .027, y + body[3] * .08, w * .72, body[3] * .84], crop, accent);
        } else {
          const textX = x + w * (input ? .365 : .035);
          if (input) mediaWindow(c, input, [x + w * .027, y + body[3] * .08, w * .30, body[3] * .84], crop ?? fullImage, true, short * .016);
          if (props.items[i]) {
            c.fillStyle = lightInk;
            write(props.items[i], textX, y + body[3] * .19, w * (input ? .38 : .70), body[3] * .62, short * .049, "left", { verticalAlign: "middle" });
          }
        }
        check(x + w * .81, y + body[3] / 2, enter(cue + .27, .30));
      }
      break;
    }
    case "crossed-grid": {
      const items = props.items.slice(0, 8), count = Math.max(3, items.length);
      const left = w * .10, right = w * .90, top = contentTop, bottom = h * .88;
      const row = (bottom - top) / count;
      c.strokeStyle = lightInk;
      c.lineWidth = short * .005;
      for (let i = 0; i <= count; i++) stroke(c, [left, top + i * row], [right, top + i * row], enter(i * .055));
      for (const x of [left, w * .235, right]) stroke(c, [x, top], [x, bottom], enter(.15));
      c.save();
      c.strokeStyle = "#e74354";
      c.globalAlpha *= .52;
      c.lineWidth = short * .019;
      c.lineCap = "round";
      stroke(c, [w * .22, top + row * .25], [w * .78, bottom - row * .25], enter(.50, .25));
      stroke(c, [w * .78, top + row * .25], [w * .22, bottom - row * .25], enter(.73, .27));
      c.restore();
      for (const [i, item] of items.entries()) {
        c.save();
        c.globalAlpha *= enter(i * .07 + .18);
        c.fillStyle = lightInk;
        write(String(i + 1), left, top + row * (i + .19), w * .135, row * .62, short * .045, "center");
        write(item, w * .26, top + row * (i + .19), w * .61, row * .62, short * .047);
        c.restore();
      }
      break;
    }
    case "kinetic-outro": {
      if (image) {
        const glow = c.createRadialGradient(w * .5, h * .3, 0, w * .5, h * .3, short * .36);
        glow.addColorStop(0, accent.slice(0, 7) + "72");
        glow.addColorStop(1, accent.slice(0, 7) + "00");
        c.fillStyle = glow;
        c.fillRect(0, 0, w, h);
        mediaWindow(c, image, [w * .25, h * .12, w * .50, h * .34], fullImage, true, short * .05);
      }
      c.save();
      c.globalAlpha *= enter(.4);
      label(props.items[0] ?? props.subtitle, w * .20, h * (image ? .79 : .61), w * .60, accent, themeInk);
      c.restore();
      break;
    }
    case "overview-lens": {
      if (!image) break;
      const crop = settings.detailCrop ?? fullImage;
      const end = h * (props.subtitle ? .81 : .96);
      const span = end - contentTop;
      const area: Rectangle = wide ? [w * .04, contentTop, w * .425, span] : [w * .045, contentTop, w * .91, span * .46];
      const detail: Rectangle = wide ? [w * .50, contentTop, w * .46, span] : [w * .035, contentTop + span * .51, w * .93, span * .49];
      const scale = Math.min(area[2] / image.width, area[3] / image.height);
      const iw = image.width * scale, ih = image.height * scale, ix = area[0] + (area[2] - iw) / 2, iy = area[1] + (area[3] - ih) / 2;
      const region: Rectangle = [ix + crop[0] * iw, iy + crop[1] * ih, crop[2] * iw, crop[3] * ih];
      mediaWindow(c, image, area, fullImage, true, short * .021);
      c.save();
      c.beginPath();
      c.rect(ix, iy, iw, ih);
      c.rect(...region);
      c.fillStyle = "#00000080";
      c.fill("evenodd");
      c.restore();
      frame(region, accent, 1);
      mediaWindow(c, image, detail, crop, true, short * .021);
      c.fillStyle = lightInk;
      if (props.subtitle) write(props.subtitle, w * .06, h * .846, w * .88, h * .115, short * .053, "center");
      break;
    }
    case "lesson-icons":
      c.save();
      c.beginPath();
      c.rect(0, contentTop, w, h - contentTop);
      c.clip();
      for (const [i, icon] of settings.icons.entries()) {
        const progress = enter(icon.at ?? i * (settings.icons.length <= 3 ? .28 : .4), .5, "back-out");
        if (progress <= 0) continue;
        const [nx, ny] = iconPosition(icon.zone);
        const dx = icon.enter === "right" ? .86 : icon.enter === "left" ? -.86 : 0;
        const dy = icon.enter === "top" ? -.86 : 0;
        const scale = icon.enter === "pop" ? progress : 1;
        c.save();
        c.translate((nx + (1 - progress) * dx) * w, contentTop + short * .07 + (ny + (1 - progress) * dy) * (h * .91 - contentTop - short * .07));
        c.scale(short * .06 * scale, short * .06 * scale);
        drawLessonIcon(c, icon.icon, accent);
        c.restore();
      }
      c.restore();
      break;
  }

  c.restore();

  const subtitle = recipe === "editorial-photo" ? props.subtitle : "";
  const titleSize = short * (wide ? .128 : .105);
  const titlePanel = photoTitle || headerLocked && hasTitle && position === "center";
  const useHeader = hasTitle || Boolean(subtitle);
  if (titlePanel && useHeader) {
    const panelTop = Math.max(h * .019, titleY - short * .02);
    const panelBottom = Math.min(h, titleY + titleHeight + (subtitle ? h * .081 : short * .018));
    fill(c, [w * .045, panelTop, w * .91, panelBottom - panelTop], titleSurface, short * .028);
  }
  const titleColor = titlePanel ? legibleInk(titleSurface, colors.titleSurface ? fg : "#ffffff")
    : props.transparent ? "#ffffff" : recipe === "media-cascade" ? themeInk : lightInk;
  const highlight = legibleInk(titlePanel ? titleSurface : props.transparent ? "#171923" : recipe === "media-cascade" ? accent : bg, recipe === "media-cascade" ? bg : accent);
  if (subtitle) {
    c.fillStyle = titleColor;
    write(subtitle, w * .085, hasTitle ? titleY + titleHeight : titleY, w * .83, h * .077, short * .052, "center");
  }
  kineticTitle(c, props.title, [w * .07, titleY, w * .86, titleHeight], titleSize, font,
    titleColor, highlight, still, time, settings.words?.stagger ?? .1, settings.words?.highlightWord, props.transparent && !titlePanel);
}
