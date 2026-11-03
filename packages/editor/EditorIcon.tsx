import type { CSSProperties } from "react";
const paths: Record<string, string> = {
  rename: "m16 3 5 5-12 12-6 1 1-6ZM14 5l5 5",
  play: "m8 5 11 7-11 7Z",
  pause: "M8 5v14M16 5v14",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M6 18 18 6",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  download: "M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4",
  media: "M3 4h18v16H3ZM3 16l5-5 5 5 4-5 4 5M8 8h.01",
  video: "M3 5h13v14H3ZM16 10l5-3v10l-5-3",
  music:
    "M9 18V5l11-2v13M9 5l11-2M9 18c0 4-7 4-7 0s7-4 7 0m11-2c0 4-7 4-7 0s7-4 7 0",
  voice:
    "M9 4a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8",
  text: "M4 5V3h16v2M12 3v18M8 21h8",
  captions: "M3 5h18v14H3ZM6 10h4M6 14h4M14 10h4M14 14h4",
  sparkle: "m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z",
  cut: "M9 9 21 21M9 15 21 3M7 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  undo: "M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3",
  redo: "m15 4 6 6-6 6m6-6H10a6 6 0 0 0-6 6v3",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  copy: "M8 8h13v13H8ZM16 8V3H3v13h5",
  back: "m14 5-7 7 7 7",
  folder: "M3 5h6l2 3h10v12H3Z",
  layers: "m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5",
  volume: "M3 9h4l5-4v14l-5-4H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14",
  muted: "M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  lock: "M5 10h14v11H5ZM8 10V6a4 4 0 0 1 8 0v4",
  unlock: "M5 10h14v11H5ZM8 10V6a4 4 0 0 1 8 0",
  check: "m4 12 5 5L20 6",
  share: "M15 3h6v6m0-6L10 14M10 5H3v16h16v-7",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 6 6",
  save: "M4 3h14l3 3v15H3V3Zm3 0v6h10V3M7 21v-8h10v8",
  settings: "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-5 0v6",
  skip: "M5 5v14m14-14L8 12l11 7Z",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  help: "M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 4h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
};
export function Icon({
  name,
  size = 18,
  style,
}: {
  name: string;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      <path d={paths[name] || paths.video} />
    </svg>
  );
}
