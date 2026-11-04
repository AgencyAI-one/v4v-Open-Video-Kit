import { z } from "zod";
import { TECHNIQUE_GROUPS } from "./techniques-data.js";

export const TECHNIQUE_VERSION = "1.0.0";
export type TechniqueCategory = keyof typeof TECHNIQUE_GROUPS;
export type Technique = {
  id: string; name: string; nameUk: string; category: TechniqueCategory;
  definitionUk: string; useUk: string; direction: string; avoidUk: string;
  version: typeof TECHNIQUE_VERSION; license: "Apache-2.0"; source: "V4V original";
};
export const TECHNIQUES: Technique[] = Object.entries(TECHNIQUE_GROUPS).flatMap(([category, group]) => group.rows.trim().split("\n").map(row => {
  const [id, name, nameUk, definitionUk, useUk, direction, avoidUk] = row.split("|");
  return { id, name, nameUk, category: category as TechniqueCategory, definitionUk, useUk, direction, avoidUk, version: TECHNIQUE_VERSION, license: "Apache-2.0", source: "V4V original" };
}));
export const TECHNIQUE_IDS = TECHNIQUES.map(item => item.id) as [string, ...string[]];
export const techniqueIdSchema = z.enum(TECHNIQUE_IDS);
export const TECHNIQUE_CATEGORIES = Object.entries(TECHNIQUE_GROUPS).map(([id, { uk, en }]) => ({ id: id as TechniqueCategory, name: en, nameUk: uk }));
export function technique(id: string): Technique {
  const value = TECHNIQUES.find(item => item.id === id);
  if (!value) throw new Error(`Unknown technique ${id}. Search the installed technique library first.`);
  return value;
}
export const techniquePromptSchema = z.object({
  subject: z.string().trim().min(1).max(1000).default("an original teal geometric sculpture"),
  action: z.string().trim().min(1).max(1000).default("a copper sphere rolls beside the sculpture"),
  setting: z.string().trim().min(1).max(1000).default("a fictional workshop with distinct foreground and background objects"),
  lighting: z.string().trim().min(1).max(500).default("soft neutral light, unless the technique specifies another lighting setup"),
  duration: z.number().min(2).max(30).default(4),
  family: z.enum(["generic", "veo", "kling", "seedance"]).default("generic"),
}).strict();
export type TechniquePrompt = z.input<typeof techniquePromptSchema>;
/** General source-based advice, not promises about provider adherence or an API capability list. */
export const TECHNIQUE_MODEL_GUIDANCE = {
  generic: { source: null, noteUk: "Одна головна дія й одна камера. Перевірте підтримані параметри через актуальний каталог; результат потребує перегляду.", instruction: "Describe the intended visible result clearly. Use only controls supported by the selected model." },
  veo: { source: "https://deepmind.google/models/veo/prompt-guide/", noteUk: "Окремо опишіть крупність, рух, стиль і світло. Аудіо задавайте лише коли воно потрібне та підтримане обраною моделлю.", instruction: "Separate framing and camera motion from subject action and lighting. State any requested sound separately." },
  kling: { source: "https://kling.ai/quickstart/klingai-video-3-model-user-guide", noteUk: "Для одного прийому потрібен один керований план. Якщо режим підтримує multi-shot, не вмикайте його без задуманої послідовності; дозволені референси допомагають задати предмет.", instruction: "For a single-shot study keep one continuous composition. Use explicit shot boundaries only for a planned transition; bind authorized subject references when supported." },
  seedance: { source: "https://docs.volcengine.com/docs/ark/seedance-2-0-prompt-guide?lang=en", noteUk: "Кожному дозволеному референсу призначте роль: вигляд, рух або звук. Позначення медіа й можливості залежать від актуального адаптера.", instruction: "Assign a clear role to each supplied reference: subject appearance, camera movement or sound. Use the selected adapter's actual reference syntax." },
} as const;
export function techniquePrompt(id: string, raw: TechniquePrompt = {}) {
  const item = technique(id), input = techniquePromptSchema.parse(raw), model = TECHNIQUE_MODEL_GUIDANCE[input.family];
  return { techniqueId: item.id, variables: input, prompt: `Subject: ${input.subject}. Action: ${input.action}. Setting: ${input.setting}. Lighting: ${input.lighting}. Visual direction: ${item.direction} Target duration: ${input.duration} seconds. Preserve subject identity and spatial continuity. ${model.instruction}`, modelGuidance: model,
    limits: ["A prompt is a direction, not a guaranteed camera/optics control.", "Read the current model schema and quote before any paid request.", "The bundled example is an original geometric teaching study, not an AI provider result."] };
}
export function getTechniqueGuide() {
  return { version: TECHNIQUE_VERSION, count: TECHNIQUES.length, categories: TECHNIQUE_CATEGORIES, sourcesCheckedAt: "2026-11-04", modelGuidance: TECHNIQUE_MODEL_GUIDANCE,
    promptSchema: z.toJSONSchema(techniquePromptSchema, { io: "input", target: "draft-7" }),
    usage: "Search kind=technique, then get_creative_item. Reference the registered ID in shot.techniqueId or storyboard.scenes[].techniqueIds. A technique motion block renders a deterministic original teaching study; it does not transform imported footage or call AI. A paid result remains separate and must be reviewed. Timeline speed ramps and arbitrary postproduction effects are not implied by a demonstration of the concept." };
}
