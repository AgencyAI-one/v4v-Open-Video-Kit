import { timelineSchema, type EditorMedia, type Timeline } from "../core/schema.js";
import { EditorResources, drawEditorFrame } from "./render.js";

let resources: EditorResources | undefined;
let timeline: Timeline;
const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!;
const api = {
  async prepare(raw: unknown, media: EditorMedia[]) {
    timeline = timelineSchema.parse(raw); resources?.dispose(); resources = new EditorResources(media);
    canvas.width = timeline.width; canvas.height = timeline.height;
    await this.frame(0);
  },
  async frame(time: number) {
    if (!resources) throw new Error("Prepare a project first.");
    await drawEditorFrame(canvas, timeline, time, resources);
  },
  dispose() { resources?.dispose(); resources = undefined; },
};
declare global { interface Window { __v4vKit: typeof api } }
window.__v4vKit = api;
