import { technique } from "../core/techniques.js";
import { editorFontCss } from "../core/fonts.js";

/** Original geometric teaching stage. It is not a calibrated optics simulator or an AI output. */
type V = [number, number, number];
type Face = { points: V[]; color: string; normal: V; center: V; subject?: boolean };
type Camera = { position: V; target: V; focal: number; roll: number; shift: number };
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v: V): V => { const n = Math.hypot(...v) || 1; return v.map(nu => nu / n) as V; };
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const random = (n: number) => { const v = Math.sin(n * 127.1 + 41.7) * 43758.5453; return v - Math.floor(v); };
const color = (hex: string, light: number) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, n >> 8 & 255, n & 255].map(x => Math.round(clamp(x * light, 0, 255))).join(",")})`; };
const buffers = new WeakMap<CanvasRenderingContext2D, HTMLCanvasElement[]>();
function buffer(context: CanvasRenderingContext2D, index: number, w: number, h: number) {
  let list = buffers.get(context); if (!list) { list = []; buffers.set(context, list); }
  const canvas = list[index] ||= document.createElement("canvas");
  if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h;
  return canvas;
}
function box(faces: Face[], center: V, size: V, fill: string, subject = false) {
  const points: V[] = [];
  for (const z of [-1, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) points.push(add(center, [x * size[0] / 2, y * size[1] / 2, z * size[2] / 2]));
  const sides: Array<[number[], V]> = [[[0, 1, 3, 2], [0, 0, -1]], [[4, 6, 7, 5], [0, 0, 1]], [[0, 4, 5, 1], [0, -1, 0]], [[2, 3, 7, 6], [0, 1, 0]], [[0, 2, 6, 4], [-1, 0, 0]], [[1, 5, 7, 3], [1, 0, 0]]];
  for (const [indices, normal] of sides) faces.push({ points: indices.map(i => points[i]), color: fill, normal, center: add(center, normal.map((n, i) => n * size[i] / 2) as V), subject });
}
function sphere(faces: Face[], center: V, scale: V, fill: string, subject = false, phase = 0) {
  const point = (a: number, b: number): V => add(center, [Math.cos(a) * Math.sin(b) * scale[0], Math.cos(b) * scale[1], Math.sin(a) * Math.sin(b) * scale[2]]);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
    const a = x / 16 * Math.PI * 2, b = y / 8 * Math.PI;
    const points = [point(a, b), point(a + Math.PI / 8, b), point(a + Math.PI / 8, b + Math.PI / 8), point(a, b + Math.PI / 8)];
    const normal = norm(sub(point(a + Math.PI / 16, b + Math.PI / 16), center));
    faces.push({ points, normal, center: point(a + Math.PI / 16, b + Math.PI / 16), color: phase && (x + Math.floor(phase * 16)) % 8 === 0 ? "#f0cc87" : fill, subject });
  }
}
function actor(faces: Face[], x: number, z: number, fill: string, size = 1) {
  box(faces, [x, .95 * size, z], [.72 * size, 1.1 * size, .42 * size], fill, true);
  sphere(faces, [x, 1.88 * size, z], [.38 * size, .43 * size, .34 * size], fill, true);
  box(faces, [x - .21 * size, .2 * size, z], [.25 * size, .4 * size, .3 * size], fill, true);
  box(faces, [x + .21 * size, .2 * size, z], [.25 * size, .4 * size, .3 * size], fill, true);
  box(faces, [x, 1.84 * size, z + .35 * size], [.11 * size, .15 * size, .13 * size], fill, true);
}
function cameraFor(id: string, p: number, w: number, h: number): Camera {
  const camera: Camera = { position: [0, 1.8, 7], target: [0, 1.1, 0], focal: w * .85, roll: 0, shift: 0 };
  if (id === "pan-left" || id === "pan-right") camera.target[0] = (id === "pan-left" ? -1 : 1) * (p - .5) * 5;
  if (id === "tilt-up" || id === "tilt-down") camera.target[1] += (id === "tilt-up" ? 1 : -1) * (p - .5) * 3;
  if (id === "dolly-in") camera.position[2] = 9 - p * 4;
  if (id === "dolly-out") camera.position[2] = 5 + p * 4;
  if (id === "truck-left" || id === "truck-right") { const x = (id === "truck-left" ? -1 : 1) * (p - .5) * 4; camera.position[0] = x; camera.target[0] = x; }
  if (id === "pedestal-up" || id === "pedestal-down") { const y = (id === "pedestal-up" ? 1 : -1) * (p - .5) * 2; camera.position[1] += y; camera.target[1] += y; }
  let angle: number | undefined;
  if (id.startsWith("orbit-")) angle = (id === "orbit-clockwise" ? 1 : -1) * (p - .5) * 1.8;
  if (id === "crane-rise") { camera.position[1] = 1.5 + p * 5; camera.position[2] = 5 + p * 4; }
  if (id === "push-through") { camera.position[2] = 8 - p * 5; camera.focal = w * .62; }
  if (id === "reveal-behind") { camera.position[0] = -2 + p * 4; camera.target[0] = camera.position[0] * .2; }
  if (id === "handheld") { camera.position[0] = Math.sin(p * 42) * .065 + Math.sin(p * 17) * .04; camera.target[1] += Math.sin(p * 31) * .035; camera.roll = Math.sin(p * 23) * .008; }
  if (id === "tracking-follow") { camera.position[0] = camera.target[0] = (p - .5) * 4; }
  if (id === "dolly-zoom") { camera.position[2] = 5 + p * 5; camera.position[1] = camera.target[1] = 1.2; camera.focal = w * .8 * camera.position[2] / 5; }
  if (id === "whip-pan") camera.target[0] = (smooth((p - .35) / .3) - .5) * 6;
  const framing: Record<string, [number, number]> = { "extreme-wide": [-3.5, 5], "wide-shot": [-1, 3.5], "full-shot": [-.25, 2.6], "knee-shot": [.55, 2.6], "medium-shot": [1, 2.55], "medium-close": [1.35, 2.5], "close-up": [1.43, 2.42], "extreme-close": [1.68, 2.1], "insert-detail": [-.1, 1.2], "two-shot": [-.4, 2.8], "three-shot": [-.7, 3.2], "over-shoulder": [.3, 2.8], "establishing-shot": [-2.1, 4.5] };
  if (framing[id]) { const [low, high] = framing[id]; camera.focal = h * 7 / (high - low); camera.target[1] = camera.position[1] = (low + high) / 2; }
  if (id === "point-of-view") { camera.position = [0, 1.88, 2.5]; camera.target = [0, .5, 0]; camera.focal = w * .65; }
  if (id === "overhead-insert") { camera.position = [0, 5, .01]; camera.target = [0, 0, 0]; camera.focal = w * .85; }
  if (id === "eye-level") camera.position[1] = camera.target[1] = 1.88;
  if (id === "high-angle") camera.position[1] = 5;
  if (id === "low-angle") camera.position[1] = .1;
  if (id === "birds-eye") { camera.position = [0, 8, .01]; camera.target = [0, 0, 0]; }
  if (id === "worms-eye") { camera.position = [.1, .05, 1.8]; camera.target = [0, 2.4, 0]; camera.focal = w * .4; }
  if (id === "dutch-angle") camera.roll = -.24;
  if (id === "profile-view") angle = Math.PI / 2;
  if (id === "rear-view") angle = Math.PI;
  if (id === "three-quarter") angle = Math.PI / 4;
  if (id === "frontal-view") camera.position[1] = camera.target[1] = 1.1;
  if (id === "thirds-left") camera.shift = -w / 6;
  if (id === "thirds-right") camera.shift = w / 6;
  if (id === "negative-space") { camera.shift = -w * .28; camera.focal *= .65; }
  if (id === "headroom") { camera.focal = w * 1.55; camera.target[1] = 1.6; camera.position[1] = 1.65; }
  if (id === "lookroom") { angle = -.95; camera.shift = -w * .22; }
  if (id === "wide-angle") { camera.position[2] = 3.5; camera.focal = w * .4; }
  if (id === "normal-lens") { camera.position[2] = 7; camera.focal = w * .8; }
  if (id === "telephoto") { camera.position[2] = 16; camera.focal = w * 1.8; }
  if (id === "macro") { camera.position = [.2, .7, 2.5]; camera.target = [-.65, .3, 1]; camera.focal = w * 1.5; }
  if (id === "fisheye") { camera.position[2] = 4; camera.focal = w * .47; }
  if (id === "lens-breathing") camera.focal *= 1 + .06 * smooth(p);
  if (id === "tilt-shift") { camera.position = [3, 6, 7]; camera.focal = w * .65; }
  if (id === "hyperlapse") angle = (p - .5) * .9;
  if (id === "hold-then-move") camera.position[2] = 7 - smooth((p - .35) / .65) * 2;
  if (angle !== undefined) { camera.position[0] = Math.sin(angle) * 7; camera.position[2] = Math.cos(angle) * 7; }
  return camera;
}
function study(c: CanvasRenderingContext2D, id: string, p: number, w: number, h: number, seed: number, variant = false) {
  const item = technique(id);
  if (item.category === "lighting") { lightingStudy(c, id, p, w, h); return; }
  if (item.category === "transitions") { transitionScene(c, id, p, w, h, variant); return; }
  const camera = cameraFor(id, p, w, h), forward = norm(sub(camera.target, camera.position)), right = norm(cross(forward, [0, 1, 0])), up = norm(cross(right, forward));
  let phase = p;
  if (id === "slow-motion") phase = p * .22;
  if (id === "fast-motion") phase = p * 4 % 1;
  if (id === "time-lapse" || id === "hyperlapse") phase = Math.floor(p * 16) / 8 % 1;
  if (id === "speed-ramp") phase = p + .9 * Math.sin(p * Math.PI * 2) / (Math.PI * 2);
  if (id === "freeze-frame") phase = p < .3 ? p : p < .7 ? .3 : p - .4;
  if (id === "reverse-motion") phase = 1 - p;
  if (id === "seamless-loop") phase = .5 - Math.cos(p * Math.PI * 2) / 2;
  if (id === "jump-cut") phase = p < .5 ? p * .4 : .7 + (p - .5) * .4;
  if (id === "stop-motion") phase = Math.floor(p * 10) / 10;
  if (id === "stutter-time") phase = p > .3 && p < .7 ? .3 + (p - .3) % .13 : p;
  if (id === "rhythmic-cuts") { camera.shift = (p < .2 ? -1 : p < .4 ? 1 : 0) * w * .13; camera.focal *= p < .4 ? 1 : 1.35; }
  if (id === "match-on-action" && p >= .5) { camera.position = [4, 2.5, 5]; camera.focal *= 1.2; }
  // Recompute after a deliberately edited angle.
  const fw = id === "match-on-action" ? norm(sub(camera.target, camera.position)) : forward, rt = id === "match-on-action" ? norm(cross(fw, [0, 1, 0])) : right, u = id === "match-on-action" ? norm(cross(rt, fw)) : up;
  const project = (point: V) => {
    const relative = sub(point, camera.position), depth = dot(relative, fw), scale = camera.focal / Math.max(.1, depth);
    let x = dot(relative, rt) * scale, y = -dot(relative, u) * scale;
    if (id === "fisheye") { const radius = Math.hypot(x, y) / (w * .6), factor = radius > 0 ? Math.atan(radius) / radius : 1; x *= factor; y *= factor; }
    return { x: w / 2 + camera.shift + x * Math.cos(camera.roll) - y * Math.sin(camera.roll), y: h * .5 + x * Math.sin(camera.roll) + y * Math.cos(camera.roll), depth };
  };
  const palette = variant ? { bg: "#e8e5dc", floor: "#d9d4c5", subject: "#ce6a40", column: "#929b93" } : { bg: "#e9edf1", floor: "#d0d8df", subject: "#087c83", column: "#8b9fad" };
  if (id === "golden-hour") { palette.bg = "#efc78b"; palette.floor = "#ceb18b"; }
  if (id === "blue-hour" || id === "underwater") { palette.bg = "#355679"; palette.floor = "#346374"; }
  if (["low-key", "backlight", "rim-light", "practical-light", "volumetric-light", "storm", "embers"].includes(id)) { palette.bg = "#182735"; palette.floor = "#233746"; }
  c.fillStyle = palette.bg; c.fillRect(0, 0, w, h);
  const faces: Face[] = [];
  box(faces, [0, -.14, -1], [18, .2, 18], palette.floor);
  for (let i = -3; i <= 3; i++) {
    box(faces, [i * 2.3, 1.8, id === "rear-view" ? 5 : -5], [1.3, 3.6, .5], palette.column);
    box(faces, [i * 2.3, 2.2, id === "rear-view" ? 4.72 : -4.72], [.55, 1.4, .03], "#d9e5eb");
  }
  let subjectX = id === "tracking-follow" ? (p - .5) * 4 : 0;
  if (id === "isolation" || id === "negative-space") { palette.column = palette.bg; faces.splice(1); }
  if (id === "two-shot" || id === "three-shot") { actor(faces, -1.1, 0, palette.subject); actor(faces, 1.1, -.3, "#bd6840"); if (id === "three-shot") actor(faces, 0, -1.4, "#8d66a4"); }
  else if (id === "point-of-view" || id === "overhead-insert") { box(faces, [0, .45, 0], [2, .2, 1.5], "#bd8b65"); box(faces, [-.45, .62, 0], [.5, .15, .5], palette.subject); box(faces, [.4, .62, -.2], [.5, .15, .5], "#c9753e"); }
  else if (id !== "asymmetric-balance") actor(faces, subjectX, 0, palette.subject, id === "repetition" ? .8 : 1);
  if (id === "repetition") for (const x of [-2.4, -1.2, 1.2, 2.4]) actor(faces, x, -.7, "#7b9ba4", .8);
  if (id === "asymmetric-balance") { actor(faces, -1.6, -.4, palette.subject, 1.1); actor(faces, 1.8, 0, "#c9753e", .55); actor(faces, 2.7, -.5, "#c9753e", .55); }
  if (id === "diagonal-composition") { actor(faces, -2, -1.5, "#9b7a68", .8); actor(faces, 1.8, 1, "#c9753e", .6); }
  if (["over-shoulder", "foreground-occlusion", "depth-layers", "shallow-focus", "deep-focus", "rack-focus", "lens-breathing", "split-diopter"].includes(id)) actor(faces, -1.35, 2.4, "#bd8154", 1.1);
  if (id === "bilateral-symmetry" || id === "frame-within-frame" || id === "push-through") {
    for (const x of [-2.05, 2.05]) box(faces, [x, 1.5, 2], [.45, 3, .45], "#566b7b");
    box(faces, [0, 3, 2], [4.55, .35, .45], "#566b7b");
  }
  if (id === "reveal-behind") box(faces, [-.9, 1.5, 3], [1.2, 3, .25], "#566b7b");
  const ballX = id === "macro" ? -.65 : -1.7 + phase * 3.4;
  if (id !== "point-of-view") sphere(faces, [ballX, .3, 1.1], [.3, .3, .3], "#c7773c", false, phase);
  let light: V = norm([-2, 4, 3]), ambient = .35;
  const lights: Record<string, V> = { "side-light": [-4, 1, .3], backlight: [0, 2, -4], "rim-light": [2, 2, -4], "soft-window": [-3, 2, 2], "hard-noon": [.1, 5, .1], "golden-hour": [-4, 1, 1], "split-light": [-5, .2, .1], "rembrandt-light": [-3, 4, 1.5], "butterfly-light": [0, 4, 3], "loop-light": [-1.6, 3, 4], "top-light": [0, 5, 0], "under-light": [0, -4, 3], "practical-light": [-3, 1, 2] };
  if (lights[id]) light = norm(lights[id]);
  if (id === "high-key") ambient = .8;
  if (["low-key", "split-light", "rim-light", "backlight", "under-light"].includes(id)) ambient = .1;
  if (id === "time-lapse") light = norm([Math.cos(p * 3.8) * 4, 2, Math.sin(p * 3.8) * 4]);
  faces.sort((a, b) => Number(b.center[1] < 0) - Number(a.center[1] < 0) || dot(sub(b.center, camera.position), fw) - dot(sub(a.center, camera.position), fw));
  for (const face of faces) {
    if (dot(face.normal, sub(camera.position, face.center)) <= 0) continue;
    // Clip against the camera near plane before projecting, including the large floor.
    const clipped: V[] = [];
    for (let i = 0; i < face.points.length; i++) {
      const a = face.points[i], b = face.points[(i + 1) % face.points.length], da = dot(sub(a, camera.position), fw) - .1, db = dot(sub(b, camera.position), fw) - .1;
      if (da >= 0) clipped.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); clipped.push(a.map((value, axis) => value + (b[axis] - value) * t) as V); }
    }
    if (clipped.length < 3) continue;
    const vertices = id === "fisheye" ? clipped.flatMap((a, i) => Array.from({ length: 6 }, (_, step) => a.map((value, axis) => value + (clipped[(i + 1) % clipped.length][axis] - value) * step / 6) as V)) : clipped;
    const pts = vertices.map(project);
    const depth = project(face.center).depth;
    let blur = 0;
    if (["shallow-focus", "rack-focus", "lens-breathing", "macro", "split-diopter"].includes(id)) {
      let focus = id === "macro" ? 1.5 : id === "shallow-focus" ? 7 : 4.6 + smooth(p) * 7;
      if (id === "split-diopter") focus = project(face.center).x < w / 2 ? 4.6 : 12;
      blur = Math.min(w * .012, Math.abs(depth - focus) * w * .0014);
    }
    if (id === "bokeh" && depth > 9) blur = w * .009;
    c.filter = blur > .1 ? `blur(${blur}px)` : "none";
    let lit = ambient + .7 * Math.max(0, dot(face.normal, light));
    if (id === "cross-light") lit = .2 + .5 * Math.abs(face.normal[0]) + .25 * Math.max(0, face.normal[1]);
    if (id === "silhouette" && face.subject) lit = .08;
    let fill = face.color;
    if (id === "color-gels" && face.subject) fill = face.normal[0] < 0 ? "#457ee1" : "#dd7243";
    if (id === "cloud-shadow") lit *= 1 - .45 * Math.exp(-((face.center[0] - (p - .5) * 12) ** 2) / 3);
    c.fillStyle = color(fill, lit); c.beginPath(); pts.forEach((point, i) => i ? c.lineTo(point.x, point.y) : c.moveTo(point.x, point.y)); c.closePath(); c.fill();
    if (id === "rim-light" && face.subject && Math.abs(dot(face.normal, fw)) < .4) { c.strokeStyle = "#f4d99c"; c.lineWidth = w * .002; c.stroke(); }
    if (face.center[1] < 0 && face.normal[1] > 0 && ["leading-lines", "depth-layers", "wide-angle", "fisheye"].includes(id)) {
      c.strokeStyle = "#536c7a"; c.lineWidth = Math.max(.7, w * .0014);
      for (const x of [-6, -4, -2, 0, 2, 4, 6]) { c.beginPath(); for (let i = 0; i <= 24; i++) { const a = project([x, -.02, 3 - i * 11 / 24]); i ? c.lineTo(a.x, a.y) : c.moveTo(a.x, a.y); } c.stroke(); }
    }
    if (id === "fog" || id === "mist") { c.globalAlpha = clamp((depth - 2) / (id === "fog" ? 12 : 30)); c.fillStyle = "#e6ebec"; c.fill(); c.globalAlpha = 1; }
  }
  c.filter = "none";
  if (["bokeh", "practical-light", "anamorphic-flare", "volumetric-light"].includes(id)) {
    c.save(); c.globalCompositeOperation = "screen";
    const lights = id === "bokeh" ? 9 : 1;
    for (let i = 0; i < lights; i++) {
      let x = w * (.12 + random(seed + i * 7) * .76);
      if (id === "bokeh" && Math.abs(x - w / 2) < w * .16) x += x < w / 2 ? -w * .2 : w * .2;
      const y = h * (.08 + random(seed + i * 19) * .35), radius = w * (id === "bokeh" ? .025 + random(i + 12) * .02 : .018);
      c.globalAlpha = id === "bokeh" ? .55 : .95; c.fillStyle = "#f5c887"; c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2); c.fill();
      if (id === "anamorphic-flare") { const grad = c.createLinearGradient(0, y, w, y); grad.addColorStop(0, "transparent"); grad.addColorStop(.5, "#adcdf2"); grad.addColorStop(1, "transparent"); c.fillStyle = grad; c.fillRect(0, y - 1, w, 2); }
      if (id === "volumetric-light") { const grad = c.createLinearGradient(x, y, x + w * .25, h); grad.addColorStop(0, "#f5cc8a66"); grad.addColorStop(1, "#f5cc8a00"); c.fillStyle = grad; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w * .4, h); c.lineTo(x - w * .15, h); c.closePath(); c.fill(); }
    }
    c.restore();
  }
  if (item.category === "atmosphere") atmosphere(c, id, p, w, h, seed);
  if (id === "motion-trails") {
    for (let i = 1; i <= 5; i++) { const point = project([ballX - i * .2, .3, 1.1]); c.globalAlpha = .25 * (1 - i / 6); c.fillStyle = "#c7773c"; c.beginPath(); c.arc(point.x, point.y, w * .034, 0, 2 * Math.PI); c.fill(); } c.globalAlpha = 1;
  }
}
function lightingStudy(c: CanvasRenderingContext2D, id: string, p: number, w: number, h: number) {
  const dark = ["low-key", "rim-light", "backlight", "practical-light", "volumetric-light"].includes(id), x = w * .5, y = h * .43, rx = h * .19, ry = h * .27;
  const bg = dark ? "#142b39" : id === "golden-hour" ? "#d9a66a" : id === "blue-hour" ? "#365371" : "#cad4da";
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  let sx = x - h * .6, sy = h * .12;
  if (["butterfly-light", "high-key", "top-light", "hard-noon"].includes(id)) sx = x;
  if (id === "under-light") { sx = x; sy = h * .9; }
  if (id === "side-light" || id === "split-light") sy = y;
  if (id === "golden-hour") sy = h * .6;
  if (["backlight", "rim-light"].includes(id)) { sx = x + h * .38; sy = h * .16; }
  c.save();
  if (["backlight", "rim-light"].includes(id)) { c.shadowBlur = h * .035; c.shadowColor = "#f9d99a"; }
  const face = () => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };
  const grad = c.createLinearGradient(sx, sy, x + (x - sx) * .6, y + (y - sy) * .6);
  grad.addColorStop(0, id === "blue-hour" ? "#a4c9e5" : id === "color-gels" ? "#5c99f5" : id === "golden-hour" ? "#f6c684" : "#e7c8a2");
  grad.addColorStop(1, id === "high-key" ? "#bca88c" : id === "soft-window" ? "#8c8078" : id === "color-gels" ? "#dd7952" : "#354453");
  c.fillStyle = id === "silhouette" ? "#172c3b" : grad; c.beginPath(); c.ellipse(x, h * .95, h * .4, h * .34, 0, 0, Math.PI * 2); c.fill();
  face(); c.fillStyle = id === "silhouette" ? "#172c3b" : grad; c.fill();
  c.shadowBlur = 0; c.save(); face(); c.clip();
  if (id === "split-light" || id === "rembrandt-light") { c.fillStyle = "#354453"; c.fillRect(x, y - ry, rx, ry * 2); }
  if (id === "rembrandt-light") { c.fillStyle = "#d7b68d"; c.beginPath(); c.moveTo(x + rx * .15, y + ry * .05); c.lineTo(x + rx * .7, y + ry * .02); c.lineTo(x + rx * .36, y + ry * .42); c.closePath(); c.fill(); }
  if (id === "cross-light") { const g = c.createLinearGradient(x - rx, y, x + rx, y); g.addColorStop(0, "#e7c8a2"); g.addColorStop(.5, "#5e6570"); g.addColorStop(1, "#e7c8a2"); c.fillStyle = g; c.fillRect(x - rx, y - ry, rx * 2, ry * 2); }
  if (id === "rim-light") { c.fillStyle = "#2b4454"; c.beginPath(); c.ellipse(x - rx * .035, y, rx * .94, ry * .98, 0, 0, Math.PI * 2); c.fill(); }
  if (id !== "silhouette") {
    c.strokeStyle = "#253744"; c.lineWidth = Math.max(1, h * .007);
    for (const side of [-1, 1]) { c.beginPath(); c.moveTo(x + side * rx * .22, y - ry * .14); c.lineTo(x + side * rx * .57, y - ry * .14); c.stroke(); }
    c.beginPath(); c.moveTo(x, y - ry * .14); c.lineTo(x - rx * .11, y + ry * .18); c.lineTo(x + rx * .1, y + ry * .2); c.stroke();
    c.beginPath(); c.moveTo(x - rx * .23, y + ry * .47); c.quadraticCurveTo(x, y + ry * .53, x + rx * .23, y + ry * .47); c.stroke();
    if (["butterfly-light", "top-light", "hard-noon", "loop-light"].includes(id)) { c.fillStyle = "#4a4b50b3"; c.beginPath(); c.moveTo(x - rx * .13, y + ry * .21); c.lineTo(x + rx * (id === "loop-light" ? .45 : .17), y + ry * .24); c.lineTo(x + rx * (id === "loop-light" ? .28 : 0), y + ry * (id === "top-light" || id === "hard-noon" ? .58 : .4)); c.closePath(); c.fill(); }
  }
  c.restore(); c.restore();
  // Visible source marker makes the lighting direction explicit in this teaching diagram.
  if (id !== "silhouette") {
    c.fillStyle = id === "blue-hour" ? "#b6daf7" : "#ffe0a1"; c.beginPath(); c.arc(sx, sy, h * .034, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#7e8b9466"; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(sx, sy); c.lineTo(x - rx * 1.15, y); c.stroke(); c.setLineDash([]);
  }
  if (id === "cross-light" || id === "color-gels") { c.fillStyle = id === "color-gels" ? "#e98e69" : "#ffe0a1"; c.beginPath(); c.arc(w - sx, sy, h * .034, 0, Math.PI * 2); c.fill(); }
  if (id === "volumetric-light") { c.fillStyle = "#ffdfa330"; c.beginPath(); c.moveTo(sx, sy); c.lineTo(x + rx * 2, h); c.lineTo(x - rx * 2, h); c.closePath(); c.fill(); }
  if (id === "practical-light") { c.fillStyle = "#917659"; c.fillRect(sx - 2, sy + h * .04, 4, h * .7); c.beginPath(); c.moveTo(sx - h * .11, sy + h * .06); c.lineTo(sx - h * .06, sy - h * .06); c.lineTo(sx + h * .06, sy - h * .06); c.lineTo(sx + h * .11, sy + h * .06); c.closePath(); c.fill(); }
}
function transitionScene(c: CanvasRenderingContext2D, id: string, p: number, w: number, h: number, variant: boolean) {
  c.fillStyle = variant ? "#f2dfc4" : "#c8dce6"; c.fillRect(0, 0, w, h);
  c.fillStyle = variant ? "#d1b28d" : "#8aadb9"; c.fillRect(0, h * .76, w, h * .24);
  const x = w * .5, y = h * .45, r = h * .23;
  if (id === "shape-match") {
    c.fillStyle = variant ? "#ba673f" : "#0b7d85"; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    if (variant) { c.strokeStyle = "#fff2d4"; c.lineWidth = h * .012; c.beginPath(); c.moveTo(x, y - r * .6); c.lineTo(x, y); c.lineTo(x + r * .6, y + r * .1); c.stroke(); }
    else { c.strokeStyle = "#61acb0"; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, r * .45, r * .95, 0, 0, Math.PI * 2); c.stroke(); }
  } else {
    c.fillStyle = id === "color-match" || !variant ? "#0b7d85" : "#ba673f";
    if (variant) c.fillRect(x - r, y - r, r * 2, r * 2);
    else { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = variant ? "#735c77" : "#d1904d"; c.fillRect(w * (.15 + p * .08), h * .6, h * .12, h * .16);
  }
}
function atmosphere(c: CanvasRenderingContext2D, id: string, p: number, w: number, h: number, seed: number) {
  if (["rain", "drizzle", "sunshower", "storm", "snow", "dust", "wind", "embers", "underwater"].includes(id)) {
    const count = id === "rain" || id === "storm" ? 130 : id === "drizzle" ? 55 : 50;
    for (let i = 0; i < count; i++) {
      const depth = .3 + random(i + seed) * .7, rising = ["embers", "underwater"].includes(id), speed = id === "snow" ? .25 : id === "dust" ? .04 : id === "embers" ? .6 : 1.8;
      const x = ((random(i * 13 + seed) + p * (id === "wind" ? 1.6 : .08) * depth) % 1) * w;
      const y = ((random(i * 17 + seed) + (rising ? -1 : 1) * p * speed * depth) % 1 + 1) % 1 * h;
      c.globalAlpha = .25 + depth * .5; c.fillStyle = id === "embers" ? "#f5aa50" : id === "sunshower" ? "#fff3c1" : "#f4f8ff";
      const radius = w * .0025 * depth;
      if (["rain", "drizzle", "sunshower", "storm", "wind"].includes(id)) { c.strokeStyle = c.fillStyle; c.lineWidth = Math.max(.4, radius * .6); c.beginPath(); c.moveTo(x, y); c.lineTo(x - (id === "wind" ? w * .05 : w * .004), y - (id === "wind" ? 0 : h * .035 * depth)); c.stroke(); }
      else { c.beginPath(); c.arc(x, y, radius * (id === "snow" ? 1.7 : 1), 0, Math.PI * 2); c.fill(); }
    }
    c.globalAlpha = 1;
  }
  if (id === "smoke" || id === "steam") {
    for (let i = 0; i < 14; i++) { const f = (i / 14 + p * .65) % 1, x = w * .65 + Math.sin(f * 8 + p * 2) * w * .035 * f, y = h * (.85 - f * .7), r = w * (.018 + f * .07); const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, id === "steam" ? `rgba(255,255,255,${.28 * (1 - f)})` : `rgba(60,70,80,${.32 * (1 - f)})`); g.addColorStop(1, "transparent"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
    c.fillStyle = "#9a7155"; c.fillRect(w * .61, h * .83, w * .08, h * .08);
  }
  if (id === "embers") { c.fillStyle = "#bc5c36"; c.fillRect(w * .1, h * .93, w * .18, h * .045); }
  if (["rain", "drizzle", "sunshower"].includes(id)) { c.strokeStyle = "#b6d4dd80"; c.lineWidth = 1; for (let i = 0; i < 15; i++) { c.beginPath(); c.ellipse(w * (.15 + random(i * 3) * .7), h * (.75 + random(i * 7) * .2), w * (.015 + random(i * 11) * .02), h * .002, 0, 0, Math.PI * 2); c.stroke(); } }
  if (id === "storm") { c.fillStyle = `rgba(225,238,255,${Math.max(0, 1 - Math.abs(p - .58) / .025) * .35})`; c.fillRect(0, 0, w, h); }
  if (id === "underwater") { c.strokeStyle = "#bcf9e96b"; c.lineWidth = w * .003; for (let i = 0; i < 10; i++) { c.beginPath(); for (let x = 0; x <= w; x += w / 40) c.lineTo(x, h * .65 + i * h * .03 + Math.sin(x / w * 12 + p * 5 + i) * h * .025); c.stroke(); } }
}
function processed(context: CanvasRenderingContext2D, source: HTMLCanvasElement, id: string, p: number, seed: number) {
  const w = source.width, h = source.height, canvas = buffer(context, 2, w, h), c = canvas.getContext("2d")!;
  c.clearRect(0, 0, w, h); c.filter = id === "monochrome" ? "grayscale(1)" : "none";
  if (id === "pixelation") { const small = buffer(context, 3, 40, Math.max(1, Math.round(h / w * 40))), sc = small.getContext("2d")!; sc.drawImage(source, 0, 0, small.width, small.height); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, w, h); c.imageSmoothingEnabled = true; }
  else c.drawImage(source, 0, 0);
  c.filter = "none";
  if (["duotone", "solarization", "posterization"].includes(id)) {
    const image = c.getImageData(0, 0, w, h), d = image.data;
    for (let i = 0; i < d.length; i += 4) {
      if (id === "duotone") { const l = (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255; [28 + l * 211, 45 + l * 146, 72 + l * 59].forEach((v, j) => d[i + j] = v); }
      else for (let j = 0; j < 3; j++) d[i + j] = id === "posterization" ? Math.round(d[i + j] / 64) * 64 : d[i + j] > 150 ? 255 - d[i + j] : d[i + j];
    }
    c.putImageData(image, 0, 0);
  }
  if (id === "film-grain") { const frame = Math.floor(p * 96); for (let i = 0; i < 1800; i++) { c.globalAlpha = .07 + random(i + frame * 31) * .12; c.fillStyle = i % 2 ? "#000" : "#fff"; c.fillRect(random(i * 11 + seed + frame) * w, random(i * 17 + seed + frame) * h, Math.max(1, w / 500), Math.max(1, w / 500)); } c.globalAlpha = 1; }
  if (id === "scanlines") { c.fillStyle = "#12202b40"; for (let y = 0; y < h; y += Math.max(3, h / 80)) c.fillRect(0, y, w, 1); }
  if (id === "vignette") { const g = c.createRadialGradient(w / 2, h / 2, h * .15, w / 2, h / 2, w * .6); g.addColorStop(0, "transparent"); g.addColorStop(1, "#07131ed9"); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  if (id === "glitch" && (p > .44 && p < .57 || p > .7 && p < .8)) { for (let i = 0; i < 5; i++) { const y = random(i + 71) * h, dy = h * .04; c.drawImage(source, 0, y, w, dy, (i % 2 ? 1 : -1) * w * .06, y, w, dy); } }
  if (id === "tilt-shift") { c.filter = `blur(${w * .012}px)`; c.drawImage(source, 0, 0); c.filter = "none"; c.drawImage(source, 0, h * .43, w, h * .17, 0, h * .43, w, h * .17); }
  if (id === "soft-diffusion") { c.save(); c.globalCompositeOperation = "screen"; c.globalAlpha = .22; c.filter = `blur(${w * .014}px)`; c.drawImage(source, 0, 0); c.restore(); }
  if (id === "chromatic-fringe") { c.save(); c.globalAlpha = .22; c.globalCompositeOperation = "screen"; c.filter = "sepia(1) saturate(5) hue-rotate(130deg)"; c.drawImage(source, -w * .005, 0); c.restore(); }
  if (id === "heat-haze") { for (let y = Math.floor(h * .55); y < h; y += 3) { const offset = Math.sin(y * .12 + p * 24) * w * .004; c.drawImage(source, 0, y, w, 3, offset, y, w, 3); } }
  return canvas;
}
function transition(c: CanvasRenderingContext2D, a: HTMLCanvasElement, b: HTMLCanvasElement, id: string, p: number) {
  const w = a.width, h = a.height, t = smooth((p - .35) / .3);
  c.drawImage(a, 0, 0); c.save();
  if (id === "cross-dissolve") { c.globalAlpha = t; c.drawImage(b, 0, 0); }
  else if (id.startsWith("fade-through-")) { c.drawImage(p < .5 ? a : b, 0, 0); c.globalAlpha = 1 - Math.abs(t * 2 - 1); c.fillStyle = id.endsWith("white") ? "#fff" : "#000"; c.fillRect(0, 0, w, h); }
  else if (id === "directional-wipe" || id === "split-reveal") { c.beginPath(); c.rect(id === "split-reveal" ? w * (1 - t) / 2 : 0, 0, w * t, h); c.clip(); c.drawImage(b, 0, 0); }
  else if (id === "slide-transition") { c.clearRect(0, 0, w, h); c.drawImage(a, -w * t, 0); c.drawImage(b, w * (1 - t), 0); }
  else if (id === "iris-transition") { c.beginPath(); c.arc(w / 2, h / 2, Math.hypot(w, h) / 2 * t, 0, Math.PI * 2); c.clip(); c.drawImage(b, 0, 0); }
  else if (id === "zoom-transition") { const scale = 1 + (p < .5 ? t : 1 - t) * 3; c.translate(w / 2, h / 2); c.scale(scale, scale); c.drawImage(p < .5 ? a : b, -w / 2, -h / 2); }
  else if (id === "focus-bridge" || id === "whip-transition") { c.filter = `blur(${Math.sin(t * Math.PI) * w * .025}px)`; c.drawImage(p < .5 ? a : b, id === "whip-transition" ? (p < .5 ? -t : 1 - t) * w * .3 : 0, 0, w, h); }
  else if (id === "object-wipe") { c.drawImage(p < .5 ? a : b, 0, 0); c.fillStyle = "#263d4d"; c.fillRect(w * (-1.2 + t * 2.2), 0, w * 1.2, h); }
  else if (id === "light-leak") { c.drawImage(p < .5 ? a : b, 0, 0); const x = w * t, g = c.createRadialGradient(x, h * .4, 0, x, h * .4, w * .8); g.addColorStop(0, "#fff4de"); g.addColorStop(.4, "#ef8d43a0"); g.addColorStop(1, "transparent"); c.globalAlpha = Math.sin(t * Math.PI); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  else if (p >= .5) c.drawImage(b, 0, 0);
  c.restore();
}
export function drawTechniqueStudy(c: CanvasRenderingContext2D, id: string, local: number, duration: number, w: number, h: number, seed: number, strength = 1, title?: string, subtitle?: string, minimumFont = 0) {
  const item = technique(id), p = clamp(local / Math.max(.1, duration)) * clamp(strength), width = Math.max(1, Math.round(w)), height = Math.max(1, Math.round(h * .73));
  const a = buffer(c, 0, width, height), ac = a.getContext("2d")!;
  study(ac, id, p, width, height, seed);
  const top = h * .17;
  c.fillStyle = "#f4f5f3"; c.fillRect(0, 0, w, h);
  c.save(); c.beginPath(); c.rect(0, top, w, height); c.clip(); c.translate(0, top);
  if (item.category === "transitions") { const b = buffer(c, 1, width, height), bc = b.getContext("2d")!; study(bc, id, p, width, height, seed, true); transition(c, a, b, id, p); }
  else c.drawImage(processed(c, a, id, p, seed), 0, 0, w, height);
  c.restore();
  const unit = Math.min(w, h), inset = w * .04;
  const write = (text: string, y: number, maxSize: number, fill: string) => { let size = Math.max(maxSize, minimumFont); c.font = editorFontCss("inter", 600, size); while (size > (minimumFont || unit * .014) && c.measureText(text).width > w - inset * 2) { size = minimumFont ? Math.max(minimumFont, size * .95) : size * .95; c.font = editorFontCss("inter", 600, size); } c.fillStyle = fill; c.textBaseline = "middle"; c.textAlign = "left"; if (minimumFont) c.fillText(text, inset, y); else c.fillText(text, inset, y, w - inset * 2); };
  write(title || item.nameUk, h * .07, unit * .063, "#162d3d");
  write(item.name, h * .125, unit * .026, "#4a6271");
  write(subtitle || "Навчальна схема · не результат AI-моделі", h * .95, unit * .027, "#42576a");
}
