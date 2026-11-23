import { clipSchema, emptyTimeline, timelineSchema, type Timeline } from "./schema.js";
import { applyEditorOperations } from "./operations.js";
import type { Motion } from "./creative-schema.js";
import { planSceneLayout } from "./scene-layout.js";

export const ASPECTS = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350] } as const;
/** New authored templates opt in explicitly; existing saved projects are never migrated. */
export function applyTemplateSceneLayout(timeline: Timeline, aspect: keyof typeof ASPECTS): Timeline {
  const profile = { "9:16": "spec-portrait-1080", "16:9": "editorial-landscape", "1:1": "editorial-square", "4:5": "editorial-feed" } as const;
  const guided = applyEditorOperations(timeline, [{ type: "set_safe_area_profile", profile: { id: profile[aspect], version: 1 } }]);
  return applyEditorOperations(guided, guided.clips.filter(c => c.kind === "motion").map(c => ({ type: "set_scene_layout", clipId: c.id, layout: planSceneLayout(guided, c.id) })));
}
/** Original, editable demonstration. No borrowed brand assets or unsupported product claims. */
export function demoTimeline(options: { title?: string; language?: "uk" | "en"; aspect?: keyof typeof ASPECTS; styleId?: string; template?: "product" | "reel" | "video" } = {}): Timeline {
  const uk = options.language !== "en", title = options.title || (uk ? "Місто Нотаток" : "Misto Notes"), aspect = ASPECTS[options.aspect || "9:16"];
  const scenes: Array<{ blockId: Motion["blockId"]; props: Motion["props"] }> = [
    { blockId: "title", props: { title, subtitle: uk ? "Ідея. План. Готова історія." : "An idea. A plan. A finished story." } },
    { blockId: "list", props: { title: uk ? "Почніть з простого" : "Start with something simple", items: uk ? ["Зберіть думки", "Оберіть головне", "Поділіться історією"] : ["Collect your thoughts", "Choose what matters", "Share your story"] } },
    { blockId: "browser", props: { title: uk ? "Ваш простір для ідей" : "Your space for ideas", url: "example.com/demo", subtitle: uk ? "Демонстраційний інтерфейс" : "Illustrative interface", items: uk ? ["Нова нотатка", "План історії", "Наступний крок"] : ["New note", "Story outline", "Next step"] } },
    { blockId: "comparison", props: { title: uk ? "Від думки до структури" : "From thoughts to structure", left: uk ? "Розрізнені ідеї" : "Scattered ideas", right: uk ? "Зрозумілий план" : "A clear plan" } },
    { blockId: "counter", props: { title: uk ? "Три кроки" : "Three steps", value: 3, suffix: "", subtitle: uk ? "Зібрати · впорядкувати · розповісти" : "Collect · organize · tell" } },
    { blockId: "quote", props: { title: uk ? "Кожна історія починається з нотатки." : "Every story starts with a note.", subtitle: uk ? "Авторський демонстраційний сценарій" : "An original demonstration script" } },
    { blockId: "end-card", props: { title, subtitle: uk ? "Спробуйте створити свою історію" : "Try telling your own story", cta: uk ? "Почати" : "Get started" } },
  ];
  const selected = options.template === "reel" ? [scenes[0], scenes[1], scenes[4], scenes[6]] : scenes;
  const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, title, language: uk ? "uk" : "en", width: aspect[0], height: aspect[1], clips: selected.map((scene, index) => clipSchema.parse({ id: `scene-${index + 1}`, trackId: "visual", kind: "motion", name: String(scene.props.title), start: index * 5, duration: 5, motion: { ...scene, seed: index + 1 } })), transitions: selected.slice(1).map((_, index) => ({ id: `transition-${index + 1}`, fromClipId: `scene-${index + 1}`, toClipId: `scene-${index + 2}`, kind: "dissolve", duration: 0.5 })) });
  return applyTemplateSceneLayout(applyEditorOperations(timeline, [{ type: "apply_style", styleId: options.styleId || "blueprint-lines" }]), options.aspect || "9:16");
}
