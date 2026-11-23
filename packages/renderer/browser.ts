import type { UiRegionSelection } from "../core/ui-regions.js";
import { analyzeBrowserUi, rectifyBrowserUi } from "./montage-inspection.js";
import { timelineSchema, type EditorMedia, type Timeline } from "../core/schema.js";
import { EditorResources, drawEditorFrame } from "./render.js";
import { CompositionHost, hasHtmlMotion } from "./composition-host.js";
import { inspectTextLayout, proposeTextFit, proposeSceneLayout } from "./text-layout.js";
import type { LayoutOptions } from "../core/layout.js";

let resources: EditorResources | undefined;
let timeline: Timeline;
let composition: CompositionHost | undefined;
const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!;
const api = {
  async prepare(raw: unknown, media: EditorMedia[]) {
    timeline = timelineSchema.parse(raw); composition?.dispose(); composition = undefined; resources?.dispose(); resources = new EditorResources(media);
    canvas.width = timeline.width; canvas.height = timeline.height;
    const mount = document.getElementById("composition")!;
    if (hasHtmlMotion(timeline)) {
      canvas.style.display = "none"; Object.assign(mount.style, { display: "block", width: `${timeline.width}px`, height: `${timeline.height}px`, position: "relative", overflow: "hidden" });
      composition = new CompositionHost(mount, timeline, resources, timeline.width, timeline.height); await composition.prepare();
    } else { canvas.style.display = "block"; mount.style.display = "none"; }
    await this.frame(0);
  },
  async frame(time: number) {
    if (!resources) throw new Error("Prepare a project first.");
    if (composition) await composition.renderAt(time); else await drawEditorFrame(canvas, timeline, time, resources);
  },
  async analyzeUi(assetId:string) { if(!resources)throw new Error("Prepare the owned media first.");return analyzeBrowserUi(resources,assetId); },
  async rectifyUi(assetId:string,fingerprint:string,regionId:UiRegionSelection) { if(!resources)throw new Error("Prepare the owned media first.");const {blob,...report}=await rectifyBrowserUi(resources,assetId,fingerprint,regionId);return {...report,png:await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);})}; },
  async frameSignature() { return composition?.frameSignature(); },
  async textLayout(options: Partial<LayoutOptions> = {}, raw: unknown = timeline) { return inspectTextLayout(raw, options); },
  async textFit(clipId: string, options: Partial<LayoutOptions> = {}, raw: unknown = timeline) { return proposeTextFit(raw, clipId, options); },
  async sceneLayout(clipId: string, raw: unknown = timeline) { return proposeSceneLayout(raw, clipId); },
  dispose() { composition?.dispose(); composition = undefined; resources?.dispose(); resources = undefined; },
};
declare global { interface Window { __v4vKit: typeof api } }
window.__v4vKit = api;
