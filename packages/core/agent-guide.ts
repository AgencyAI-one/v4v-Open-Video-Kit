import { VIDEO_TYPES } from "./video-intent.js";
import { z } from "zod";
import { PRODUCT_TYPES } from "./product-recipe.js";
import { PRODUCT_RECIPES } from "./product-recipes.js";
import { creativeBriefSchema, creativeBriefQuestions, requestKindSchema, VIDEO_BRIEF_POLICY } from "./production-brief.js";

export const startingPathSchema = z.enum(["product", "reference", "recording"]);
export const actionPriceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("free"), credits: z.literal(0) }).strict(),
  z.object({ kind: z.literal("quote_required") }).strict(),
]);
export const nextSuggestionSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,80}$/), title: z.string().min(1).max(160), reason: z.string().min(1).max(600),
  tool: z.string().max(100).optional(), price: actionPriceSchema, requiresUserChoice: z.literal(true),
}).strict();
export type NextSuggestion = z.infer<typeof nextSuggestionSchema>;
export const getStartedInputSchema = z.object({ video_type: z.string().trim().min(1).max(160).optional(), aspect_ratio: z.enum(["9:16", "16:9", "1:1", "4:5"]).optional(), request_kind: requestKindSchema.default("production"), creative_brief: creativeBriefSchema.optional(), path: startingPathSchema.default("product"), product_type: z.enum(PRODUCT_TYPES).optional(), language: z.enum(["en", "uk"]).default("en") }).strict();
export type GuideEnvironment = {
  kind: "local" | "hosted"; renderReady: boolean; projectCount: number;
  captureAvailable: boolean; phoneUploadAvailable: boolean; paidAnalysisAvailable: boolean;
  credits: number | null; galleryRecipeIds: string[];
};
const free = { kind: "free" as const, credits: 0 as const }, quote = { kind: "quote_required" as const };
export function nextSuggestions(stage: "start" | "assembled" | "exported" | "hooks", language: "en" | "uk" = "en"): NextSuggestion[] {
  const uk = language === "uk";
  const item = (id: string, en: string, ua: string, reasonEn: string, reasonUk: string, tool: string) => nextSuggestionSchema.parse({ id, title: uk ? ua : en, reason: uk ? reasonUk : reasonEn, tool, price: free, requiresUserChoice: true });
  if (stage === "start") return [
    item("choose-structure", "Choose three directions", "Обрати три напрямки", "Match an original structure to the product and available media.", "Підібрати власну структуру до продукту та наявних матеріалів.", "list_product_recipes"),
    item("choose-hooks", "Find three opening ideas", "Знайти три ідеї початку", "Show what the product does in the first seconds.", "Показати дію продукту в перші секунди.", "list_product_hooks"),
  ];
  if (stage === "assembled") return [
    item("review-frames", "Review the actual frames", "Переглянути справжні кадри", "Check that each keyword has a clear visual and readable text.", "Перевірити, що кожне ключове слово має зрозумілий кадр і читабельний текст.", "preview_editor_project"),
    item("check-text", "Measure text and overlaps", "Перевірити текст і перетини", "Inspect the saved revision before rendering the full film.", "Перевірити збережену версію перед рендером усього ролика.", "inspect_editor_text"),
  ];
  if (stage === "hooks") return [
    item("compare-hooks", "Render and compare all three", "Зрендерити й порівняти всі три", "Reuse the body and keep the original audio identical.", "Використати один рендер основної частини зі спільним звуком.", "export_hook_variants"),
    item("review-frames", "Inspect the opening cut", "Перевірити склейку після хука", "Review the new opening against the unchanged narration.", "Перевірити новий початок разом із незміненою озвучкою.", "preview_editor_project"),
  ];
  return [
    item("choose-music", "Add included music", "Додати музику з комплекту", "Preview three original licensed tracks and keep speech clear with measured ducking.", "Прослухати три власні ліцензовані треки та виміряти приглушення під голос.", "list_music_tracks"),
    item("try-three-hooks", "Try three hook variants", "Спробувати три варіанти хука", "Compare new on-screen openings with the same body.", "Порівняти нові початки з однаковою основною частиною.", "build_hook_variants"),
    item("keep-editable-project", "Keep the editable project", "Зберегти редагований проєкт", "Download the project and its media alongside the MP4.", "Завантажити проєкт із матеріалами разом з MP4.", "export_editor_bundle"),
  ];
}

/** Truthful environment-specific welcome. Missing gallery films never become demo promises. */
export function getStartedGuide(raw: z.input<typeof getStartedInputSchema>, environment: GuideEnvironment) {
  const input = getStartedInputSchema.parse(raw), uk = input.language === "uk";
  const productionQuestions = input.request_kind === "targeted_edit" ? [] : creativeBriefQuestions(input.creative_brief, input.language);
  const preferred = input.path === "recording" ? ["founder-demo", "product-in-use", "three-reasons"] : input.product_type === "physical-product" ? ["product-in-use", "before-after", "three-reasons"] : input.product_type === "personal-brand" ? ["founder-demo", "guided-tour", "three-reasons"] : ["ui-explainer", "photo-to-result", "three-reasons"];
  const concepts = preferred.map(id => PRODUCT_RECIPES.find(recipe => recipe.id === id)!).map(recipe => ({ id: recipe.id, name: recipe.name[input.language], description: recipe.description[input.language],
    ...(environment.galleryRecipeIds.includes(recipe.id) ? { preview: `recipes/${recipe.id}/preview.mp4`, editableExample: `recipes/${recipe.id}/project.zip` } : {}) }));
  return {
    environment: { kind: environment.kind, renderReady: environment.renderReady, captureAvailable: environment.captureAvailable, phoneUploadAvailable: environment.phoneUploadAvailable, paidAnalysisAvailable: environment.paidAnalysisAvailable, credits: environment.credits },
    firstVisit: environment.projectCount === 0, projectCount: environment.projectCount, path: input.path,
    welcome: uk ? environment.kind === "local" ? "Я можу змонтувати ролик у цій папці та відкрити його в Studio." : "Я можу зібрати редагований ролик у V4V через цей конектор." : environment.kind === "local" ? "I can make an editable film in this folder and open it in Studio." : "I can build an editable film in V4V through this connector.",
    readiness: environment.renderReady ? uk ? "Рендер доступний; монтаж і рендер не витрачають кредитів." : "Rendering is available; editing and rendering use no credits." : uk ? "Рендер ще не готовий. Спершу усунемо конкретну проблему зі списку перевірок." : "Rendering is not ready yet. Resolve the reported capability issue before promising an MP4.",
    questions: (uk ? ["Про що відео: ідея, розмова, урок, подія, застосунок чи продукт?", input.path === "reference" ? "Надішли файл референсу та посилання або матеріали свого продукту." : input.path === "recording" ? "Який свій запис використаємо та що в ньому найважливіше?" : "Дай посилання на продукт або свої фото й відео.", "Що глядач має зробити після ролика?"] : ["What is the subject: an idea, conversation, lesson, event, app, website or product?", input.path === "reference" ? "Supply the reference video file and your own product link or media." : input.path === "recording" ? "Which of your recordings should we use, and what matters most in it?" : "Share a product link or your own images and video.", "What should the viewer do after watching?"]).filter((_, index) => input.request_kind !== "targeted_edit" && !(index === 0 && (input.product_type || input.creative_brief?.goal)) && !(index === 1 && input.creative_brief?.media) && !(index === 2 && (input.creative_brief?.viewer_action || (input.path === "recording" && input.creative_brief?.goal)))),
    videoBrief: { videoType: input.video_type || null, aspectRatio: input.aspect_ratio || null,
      requestKind: input.request_kind, known: input.creative_brief || {},
      productionQuestions, readyForProduction: input.request_kind === "targeted_edit" || Boolean(input.video_type && input.aspect_ratio && !productionQuestions.length),
      types: VIDEO_TYPES.map(t => ({ value: t.id, label: uk ? t.uk : t.en, detail: uk ? t.detailUk : t.detailEn })),
      customTypeAllowed: true, aspectRatios: ['9:16', '16:9', '1:1', '4:5'],
      questions: input.request_kind === "targeted_edit" ? [] : [...(!input.video_type ? [uk ? 'Яке відео готуємо: рекламу, презентацію, подкаст, урок, Reels, історію чи ваш варіант?' : 'What are we making: an ad, presentation, podcast, tutorial, Reel, story or your own format?'] : []), ...(!input.aspect_ratio ? [uk ? 'Де покажемо відео: вертикально для телефона, горизонтально чи квадрат?' : 'Where will it play: vertical for phones, landscape or square?'] : [])],
      instruction: `${VIDEO_BRIEF_POLICY} Resolve both questions and productionQuestions. A video type and aspect ratio are separate choices. Preserve source duration unless shortening was requested. Suggest content-specific editable overlays/PiP without inventing source facts.` },
    concepts,
    prices: [{ action: "editing-and-render", price: free }, { action: "free-reference-review", price: free }, { action: "hook-variants", price: free }, { action: "included-music", price: free }, { action: "voice-or-generated-media", price: quote }, ...(environment.paidAnalysisAvailable ? [{ action: "deep-reference-analysis", price: quote }] : [])],
    workflow: {
      product: ["Choose an original recipe and three hook ideas from verified product facts.", "Capture/import owned media; show the named real UI on each keyword."],
      reference: ["Use an authorized video file or direct media URL; keep a social page link as private provenance.", "Measure, inspect evidence and listen; submit a semantic review, then remix with original product copy and media."],
      recording: ["Import the owned recording and inspect actual content/audio.", "Use genuine transcription timestamps for highlights; preserve the speaker's meaning and verify claims."],
      finish: ["Begin a stable begin_video_guide run, use the original factory stages for facts/assembly, and inspect actual frames, motion and audio.", "Record 1–3 finding-based suggestions with offer_video_improvements, then the user choice with choose_video_improvements. Never start a paid suggestion automatically.", "Stop when the user says done or after three review rounds. Return MP4, editable project and reusable brand kit."],
    },
    agentInstructions: VIDEO_BRIEF_POLICY + " Use supplied context instead of repeating answered questions. Resolve missing videoBrief questions with simple choices and allow a custom answer. Never repeat choices supplied in video_type, aspect_ratio or the conversation. Describe capabilities in two lines, then offer three relevant directions. Show only examples with actual preview assets. Quote paid work before execution and preserve already approved budgets. Do not promise a fixed turnaround or invent a credit estimate. When showing a reference/remix comparison, label the original reference and use only owned/permitted media for public galleries.",
    next_suggestions: nextSuggestions("start", input.language),
  };
}

export function agentPrompt(name: "make-video" | "remix" | "hooks" | "improve", brief = "") {
  const task = {
    "make-video": "Use get_started for the actual environment, then begin_video_guide with a stable run ID and use get_factory_guide to carry its stages. Build an editable film matching the requested purpose and supplied sources, offer three relevant directions, preserve factual content and carry it through reviewed MP4 plus project export. Use actual supplied UI for an app demonstration.",
    remix: "Use get_started with path=reference. Analyze an authorized reference file, inspect its evidence and audio, save an abstract recipe, then build an original film with the user's product copy and media. Propose remix_from_recipe as a dry run before applying the reviewed proposal.",
    hooks: "List suitable product hooks, choose three against verified product facts, preview build_hook_variants, and create three editable openings with the unchanged body. Explain that this changes on-screen copy while preserving original narration. Export the batch with one shared body render and let the user compare/select or download all three.",
    improve: "Inspect the current project revision, actual preview frames, motion and audio. Give 1–3 specific improvements and prices. Apply the user's choice, preserve manual edits and successful media, then review again. Stop after three review rounds or when the user says done. Return the final MP4, editable project and saved brand kit.",
  }[name];
  return `${task}\n${VIDEO_BRIEF_POLICY}\nUse original code, prompts, copy and permitted media. Reuse successful results. Quote paid steps before spending; an improvement suggestion is not authorization to spend.\nUser context:\n${brief || "Use the current conversation and project."}`;
}
