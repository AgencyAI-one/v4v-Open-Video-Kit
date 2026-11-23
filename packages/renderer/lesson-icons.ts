import type { ICON_ZONES, LESSON_ICONS } from "../core/editorial-scenes.js";

const glyphs: Record<typeof LESSON_ICONS[number], string> = {
  slide: "M-0.8-.64H.8V.44H-.8ZM-.43.78H.43M0 .44V.78",
  spark: "M0-.9Q.17-.17.9 0Q.17.17 0 .9Q-.17.17-.9 0Q-.17-.17 0-.9Z",
  chip: "M-.51-.51H.51V.51H-.51ZM-.2-.2H.2V.2H-.2ZM-.27-.51V-.8M.27-.51V-.8M-.27.51V.8M.27.51V.8M-.51-.27H-.8M-.51.27H-.8M.51-.27H.8M.51.27H.8",
  plug: "M-.43-.64V-.14M.43-.64V-.14M-.65-.14H.65M-.54-.14Q-.55.43 0 .43Q.55.43.54-.14M0 .43V.83",
  gear: "M-.25-.8H.25L.35-.54L.63-.56L.83-.19L.67.04L.78.3L.52.64L.23.6L.1.81H-.29L-.41.56L-.7.54L-.84.15L-.66-.09L-.76-.35L-.5-.66L-.25-.61ZM.25 0A.25.25 0 1 1-.25 0A.25.25 0 1 1 .25 0Z",
  play: "M-.54-.77L.68 0L-.54.77Z",
  coin: "M.75 0A.75.75 0 1 1-.75 0A.75.75 0 1 1 .75 0ZM.28-.31H-.12Q-.45-.31-.25-.09L.22.08Q.45.3.12.31H-.28M0-.49V.49",
  check: "M-.7.03L-.22.54L.72-.52",
  cross: "M-.59-.59L.59.59M.59-.59L-.59.59",
  question: "M-.48-.36Q-.46-.75 0-.75Q.54-.75.54-.35Q.52-.09.17.06Q-.01.19-.01.36M-.01.68V.71",
  cup: "M-.72-.48H.46V.12Q.46.65-.13.65Q-.72.65-.72.12ZM.46-.32H.67Q.93-.32.93.01Q.93.28.46.28",
  bars: "M-.73.73H.76M-.6.7V.14H-.28V.7M-.14.7V-.19H.18V.7M.32.7V-.58H.64V.7",
  bricks: "M-.77-.56H.76V.61H-.77ZM-.77-.17H.76M-.77.22H.76M-.17-.56V-.17M.28-.17V.22M-.17.22V.61",
  prompt: "M-.78-.59H.78V.35H-.25L-.65.65V.35H-.78ZM-.46-.31L-.19-.12L-.46.07M.03.07H.49",
  doc: "M-.52-.77H.19L.55-.41V.77H-.52ZM.19-.77V-.41H.55M-.32-.14H.31M-.32.13H.31M-.32.4H.18",
  laptop: "M-.61-.55H.61V.39H-.61ZM-.61.39L-.91.66H.91L.61.39",
  eye: "M-.86 0Q0-1 .86 0Q0 1-.86 0ZM.3 0A.3.3 0 1 1-.3 0A.3.3 0 1 1 .3 0Z",
  clock: "M.74 0A.74.74 0 1 1-.74 0A.74.74 0 1 1 .74 0ZM0-.47V0L.35.21",
  circle: "M.72 0A.72.72 0 1 1-.72 0A.72.72 0 1 1 .72 0Z",
  square: "M-.63-.63H.63V.63H-.63Z",
  triangle: "M0-.75L.77.63H-.77Z",
  diamond: "M0-.83L.68 0L0 .83L-.68 0Z",
  hexagon: "M-.42-.7H.42L.83 0L.42.7H-.42L-.83 0Z",
  plus: "M0-.65V.65M-.65 0H.65",
  arrow: "M-.75 0H.69M.24-.46L.7 0L.24.46",
};

const zones: Record<typeof ICON_ZONES[number], [number, number]> = {
  B: [.5, .84], T: [.5, .19], L: [.17, .5], R: [.83, .5], TR: [.83, .19],
  k1: [.25, .31], k2: [.75, .31], k3: [.25, .72], k4: [.75, .72],
  s0: [.23, .4], s1: [.5, .4], s2: [.77, .4], s3: [.23, .67], s4: [.5, .67], s5: [.77, .67],
  t50: [.16, .33], t51: [.16, .46], t52: [.16, .59], t53: [.16, .72], t54: [.16, .85],
};
const paths = new Map<string, Path2D>();
export const iconPosition = (zone: keyof typeof zones) => zones[zone];

export function drawLessonIcon(c: CanvasRenderingContext2D, icon: keyof typeof glyphs, color: string) {
  let path = paths.get(icon);
  if (!path) {
    path = new Path2D(glyphs[icon]);
    paths.set(icon, path);
  }
  c.lineWidth = .12;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = color;
  c.stroke(path);
}
