import { z } from "zod";

export const creativeBriefSchema = z.object({
  goal: z.string().trim().min(1).max(600).optional(),
  audience: z.string().trim().min(1).max(240).optional(),
  media: z.string().trim().min(1).max(600).optional(),
  viewer_action: z.string().trim().min(1).max(240).optional(),
  duration: z.string().trim().min(1).max(160).optional(),
  treatment: z.string().trim().min(1).max(240).optional(),
  visuals: z.enum(["supplied", "generated_images", "generated_video", "mixed"]).optional(),
  captions: z.boolean().optional(),
  narration: z.enum(["source", "generated", "none"]).optional(),
  narration_language: z.string().trim().min(1).max(80).optional(),
  text_language: z.string().trim().min(1).max(80).optional(),
  soundtrack: z.enum(["source", "library", "generated", "none"]).optional(),
}).strict();
export const requestKindSchema = z.enum(["production", "creative_edit", "targeted_edit"]);
export const VIDEO_BRIEF_POLICY = "Before a new film or a creative re-edit of existing footage, resolve consequential missing choices with the user: intent/audience, source material, format, target length, treatment/pacing, visuals, captions, speech, music and output languages. Use get_started with request_kind and creative_brief to retain known answers. A recording or an existing timeline does not imply a narrow edit. Ask missing questions together, offer simple choices or a custom answer, and wait for answers before assembly or paid work. Do not invent a short vertical format, a target length, a language or generation consent. Conversation language is not output language. Explicitly delegated decisions need no further question. For a precise trim, typo fix or settled export, retain the existing choices and ask only what blocks that change. Auto-approval or an available budget does not answer creative questions.";

const questions = {
  goal: ["What must this video communicate or achieve?", "Що саме має розповісти або досягти це відео?"],
  audience: ["Who is the intended viewer?", "Для кого готуємо відео?"],
  duration: ["Keep the full recording, or what target length should we use?", "Зберегти весь запис чи скоротити — до якої тривалості?"],
  treatment: ["What visual treatment and pace do you want, or may I choose?", "Який стиль і темп бажаєте, чи доручаєте вибір мені?"],
  visuals: ["Use supplied media only, generate images, or also generate video?", "Використати наявні матеріали, генерувати зображення чи також відео?"],
  captions: ["Should the video have subtitles?", "Чи потрібні субтитри?"],
  narration: ["Keep source speech, create narration, or use no voice?", "Зберегти голос запису, створити озвучення чи зробити без голосу?"],
  narration_language: ["Which language should generated narration use?", "Якою мовою створювати озвучення?"],
  text_language: ["Which language should headings and subtitles use, or should there be no text?", "Якою мовою написи й субтитри, чи відео має бути без тексту?"],
  soundtrack: ["Keep source sound, use library music, generate music, or no music?", "Зберегти звук запису, додати бібліотечну чи згенеровану музику, або без музики?"],
} as const;

export function creativeBriefQuestions(raw: z.input<typeof creativeBriefSchema> = {}, language: "en" | "uk" = "en") {
  const known = creativeBriefSchema.parse(raw);
  return (Object.keys(questions) as Array<keyof typeof questions>)
    .filter(key => (key !== "narration_language" || known.narration === "generated") &&
      (known[key] === undefined || (key === "text_language" && known.captions === true && known.text_language === "none")))
    .map(key => ({ key, question: questions[key][language === "uk" ? 1 : 0] }));
}
