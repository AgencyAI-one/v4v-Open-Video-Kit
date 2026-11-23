import { renderHyperframesStyle } from "./hyperframes-style.js";
import * as THREE from "three";
import { HF_BRIDGE, type SceneConfig, type FrameRequest, type FrameState } from "./hyperframes-protocol.js";
import { fitHyperframesText as fit, renderProductScene, renderSceneTags } from "./hyperframes-product-scenes.js";

// This entry runs only in an opaque-origin sandbox. No project-supplied script is executed.
const runtime = window as unknown as { __player?: { pause(): void; seek(time: number): Promise<void> | void }; __renderReady?: boolean; THREE?: typeof THREE; __hyperframes?: { registerFrameSource(source: { element: Element; render: (time: number) => void }): () => void } };
let config: SceneConfig, stage: HTMLDivElement, renderer: THREE.WebGLRenderer | undefined, scene: THREE.Scene, camera: THREE.PerspectiveCamera, card: THREE.Mesh;
let imageTexture: THREE.Texture | undefined, oldMedia = "", initialized = false;
const node = (id: string) => document.getElementById(`hf-${id}`)!;
const reply = (id: number, data: unknown, error?: string) => parent.postMessage({ channel: HF_BRIDGE, id, data, error }, "*");
function style(id: string, value: Partial<CSSStyleDeclaration>) { Object.assign(node(id).style, value); }

async function initialize(value: SceneConfig) {
  if (initialized) throw new Error("HyperFrames runner is already initialized.");
  initialized = true; config = value;
  const parsed = new DOMParser().parseFromString(value.html, "text/html");
  document.body.append(document.importNode(parsed.body.firstElementChild!, true));
  stage = node("stage") as HTMLDivElement;
  const fonts = document.createElement("style"); fonts.textContent = value.fontCss; document.head.append(fonts);
  stage.style.fontFamily = value.font; stage.style.color = value.foreground; stage.style.background = value.background;
  stage.dataset.width = "1080"; stage.dataset.height = "1920"; stage.dataset.fps = String(value.fps);
  await document.fonts.load(`700 48px ${value.font}`, "Українська Ї Є Ґ"); await document.fonts.ready;
  const product = value.packageId !== "hf-type-reveal";
  const animate = (id: string, frames: Keyframe[], delay = 0) => {
    const animation = node(id).animate(frames, { duration: 800, delay, fill: "both", easing: "cubic-bezier(.16,1,.3,1)" }); animation.pause();
  };
  if (value.intensity > 0 && ["hf-type-reveal", "hf-product-stage", "hf-orbit-card"].includes(value.packageId)) {
    animate("title", [{ opacity: 0, transform: `translateY(${36 * value.intensity}px)` }, { opacity: 1, transform: "translateY(0px)" }]);
    animate("subtitle", [{ opacity: 0 }, { opacity: 1 }], 160);
    animate("line", [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 80);
    if (product) animate("media", [{ opacity: 0, transform: `translateY(${48 * value.intensity}px) scale(.94)` }, { opacity: 1, transform: "translateY(0px) scale(1)" }], 180);
  }
  if (value.packageId === "hf-orbit-card" && !value.textOnly) {
    runtime.THREE = THREE;
    renderer = new THREE.WebGLRenderer({ canvas: node("three") as HTMLCanvasElement, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(32, 1, .1, 100); camera.position.set(0, .1, 5.2);
    scene.add(new THREE.AmbientLight(0xffffff, 2)); const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(3, 4, 5); scene.add(light);
    card = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.6, .12), new THREE.MeshStandardMaterial({ color: value.accent, roughness: .35, metalness: .25 })); scene.add(card);
  }
  await new Promise<void>((resolve, reject) => { const script = document.createElement("script"); script.src = "./runtime.js"; script.onload = () => resolve(); script.onerror = () => reject(new Error("HyperFrames runtime could not load.")); document.body.append(script); });
  const deadline = performance.now() + 10000;
  while (!runtime.__player) { if (performance.now() > deadline) throw new Error("HyperFrames runtime initialization timed out."); await new Promise(resolve => setTimeout(resolve, 10)); }
  runtime.__player.pause();
  if (renderer) runtime.__hyperframes!.registerFrameSource({ element: node("three"), render: time => {
    card.rotation.y = Math.sin(time * .8) * .65 * config.intensity; card.rotation.x = -.08; card.rotation.z = Math.sin(time * .45) * .045 * config.intensity;
    renderer!.render(scene, camera);
  } });
}

async function frame(request: FrameRequest): Promise<FrameState[]> {
  const { width: w, height: h, time, media, minFontSize } = request, u = Math.min(w, h), product = config.packageId !== "hf-type-reveal";
  Object.assign(stage.style, { width: `${w}px`, height: `${h}px` });
  style("label", { left: `${w * .075}px`, top: `${h * .07}px`, width: `${w * .85}px`, fontSize: `${Math.max(minFontSize, u * .04)}px`, color: config.accent, letterSpacing: ".14em", textTransform: "uppercase", textAlign: "center" });
  style("title", { left: `${w * .075}px`, top: `${h * .15}px`, width: `${w * .85}px`, textAlign: "center", fontWeight: "900" }); fit("title", u * (product ? .1 : .17), h * (product ? .22 : .5), minFontSize);
  if (!product) style("title", { top: `${h * .44 - node("title").offsetHeight / 2}px` });
  style("subtitle", { left: `${w * .075}px`, top: `${h * (product ? .83 : .78)}px`, width: `${w * .85}px`, textAlign: "center" }); fit("subtitle", u * .048, h * .12, minFontSize);
  style("line", { left: `${w * .075}px`, top: `${h * (product ? .39 : .69)}px`, width: `${w * .22}px`, height: `${Math.max(2, u * .009)}px`, background: config.accent });
  style("media", { left: `${w * .12}px`, top: `${h * .43}px`, width: `${w * .76}px`, height: `${h * .35}px`, display: product && media && !renderer ? "block" : "none", borderRadius: `${u * .025}px` });
  style("empty", { left: `${w * .12}px`, top: `${h * .56}px`, width: `${w * .76}px`, fontSize: `${Math.max(minFontSize, u * .03)}px`, display: product && !media ? "block" : "none", opacity: ".65" });
  if (media && media !== oldMedia) {
    const image = node("media") as HTMLImageElement; image.src = media; await image.decode(); oldMedia = media;
    if (renderer) {
      imageTexture?.dispose(); imageTexture = new THREE.Texture(image); imageTexture.colorSpace = THREE.SRGBColorSpace; imageTexture.needsUpdate = true;
      const previous = card.material; (Array.isArray(previous) ? previous : [previous]).forEach(item => item.dispose());
      const edge = new THREE.MeshStandardMaterial({ color: config.accent, roughness: .35, metalness: .25 });
      card.material = [edge, edge, edge, edge, new THREE.MeshStandardMaterial({ map: imageTexture, roughness: .65 }), edge];
    }
  }
  renderProductScene(config, request);
  renderSceneTags(config, request);
  renderHyperframesStyle(config, request);
  if (renderer) {
    const cw = Math.max(1, Math.round(w * .9)), ch = Math.max(1, Math.round(h * .44));
    style("three", { left: `${w * .05}px`, top: `${h * .39}px`, width: `${cw}px`, height: `${ch}px`, display: media ? "block" : "none" });
    if (renderer.domElement.width !== cw || renderer.domElement.height !== ch) { renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); }
  }
  await runtime.__player!.seek(time);
  return [stage, ...stage.querySelectorAll<HTMLElement>("[id]")].map(el => {
    const computed = getComputedStyle(el), copy = el.style.cssText + `;opacity:${computed.opacity};transform:${computed.transform};`;
    return { id: el.id, style: copy, ...(["hf-counter", "hf-bar-value-left", "hf-bar-value-right"].includes(el.id) ? { text: el.textContent || "" } : {}), ...(el instanceof HTMLCanvasElement && media && (renderer && el.id === "hf-three" || config.packageId === "hf-screen-focus" && el.id.startsWith("hf-detail")) ? { bitmap: el.toDataURL("image/png"), width: el.width, height: el.height } : {}) };
  });
}
let pending = Promise.resolve();
window.addEventListener("message", event => {
  if (event.source !== parent || event.data?.channel !== HF_BRIDGE) return;
  const { id, action, data } = event.data;
  pending = pending.then(async () => {
    try { if (action === "init") { await initialize(data); reply(id, true); } else if (action === "frame") reply(id, await frame(data)); else throw new Error("Unsupported HyperFrames action."); }
    catch (error) { reply(id, null, error instanceof Error ? error.message : String(error)); }
  });
});
parent.postMessage({ channel: HF_BRIDGE, hello: true }, "*");
