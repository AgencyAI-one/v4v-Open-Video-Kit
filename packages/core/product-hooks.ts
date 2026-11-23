import { z } from "zod";
import { localizedRecipeTextSchema, PRODUCT_TYPES, RECIPE_COPY_KEYS, recipePresentationSchema, type RecipeCopyKey } from "./product-recipe.js";

export const HOOK_CATEGORIES = ["pain", "question", "myth", "result", "before-after", "price", "pov", "demo", "social-proof", "curiosity", "visual"] as const;
const bilingual = z.object({ en: z.string().min(1).max(300), uk: z.string().min(1).max(300) }).strict();
export const productHookSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,80}$/), version: z.literal(1), name: localizedRecipeTextSchema, category: z.enum(HOOK_CATEGORIES),
  formula: bilingual, productTypes: z.array(z.enum(PRODUCT_TYPES)).min(1).max(5),
  firstFrame: z.object({ sceneId: z.enum(["hf-media-hook", "hf-screen-focus", "hf-color-card"]), presentation: recipePresentationSchema, direction: bilingual }).strict(),
  timing: z.object({ revealEnd: z.number().min(.1).max(1), openingEnd: z.literal(1.5), demoEnd: z.literal(3) }).strict(),
  badExample: bilingual, whyBad: bilingual, requiredFacts: z.array(z.enum(["proof", "price"])).max(2),
  demo: z.object({ video: z.string(), project: z.string() }).strict(), license: z.literal("Apache-2.0"), author: z.literal("V4V"),
}).strict().superRefine((hook, ctx) => {
  for (const language of ["en", "uk"] as const) for (const match of hook.formula[language].matchAll(/\{\{([^}]+)\}\}/g)) {
    if (!(RECIPE_COPY_KEYS as readonly string[]).includes(match[1])) ctx.addIssue({ code: "custom", path: ["formula", language], message: "Use the original product binding vocabulary." });
    if (["proof", "price"].includes(match[1]) && !(hook.requiredFacts as readonly string[]).includes(match[1])) ctx.addIssue({ code: "custom", path: ["requiredFacts"], message: "Numerical proof and prices need verified bindings." });
  }
});
export type ProductHook = z.infer<typeof productHookSchema>;
type Row = [id: string, category: ProductHook["category"], nameEn: string, nameUk: string, formulaEn: string, formulaUk: string, badEn: string, badUk: string];
const rows: Row[] = [
  ["pain-still", "pain", "Still doing this?", "Досі так робиш?", "Still {{problem}}?", "Досі {{problem}}?", "Everyone has this problem.", "Ця проблема є в усіх."],
  ["pain-one-task", "pain", "One task too many", "Одна зайва задача", "{{problem}}. Again.", "{{problem}}. Знову.", "Your workflow is terrible.", "Твоя робота — суцільний жах."],
  ["pain-visible", "pain", "Put the problem on screen", "Покажи проблему", "This is {{problem}}.", "Ось це — {{problem}}.", "A problem you cannot see.", "Проблема, яку неможливо показати."],
  ["pain-small-friction", "pain", "The little interruption", "Маленька перешкода", "{{problem}} gets in the way.", "{{problem}} заважає.", "This destroys every business.", "Це знищує кожен бізнес."],
  ["pain-to-action", "pain", "From friction to action", "Від перешкоди до дії", "{{problem}}? Try {{action}}.", "{{problem}}? Спробуй: {{action}}.", "One click fixes your life.", "Один клік виправить усе життя."],
  ["question-next-step", "question", "What comes next?", "Що далі?", "Ready to {{action}}?", "Готові? {{action}}.", "Ready to change everything forever?", "Готові назавжди змінити все?"],
  ["question-for-you", "question", "A question for your audience", "Питання до своєї аудиторії", "{{audience}}: {{problem}}?", "{{audience}}: {{problem}}?", "Hey everyone on the internet!", "Привіт усім в інтернеті!"],
  ["question-show", "question", "Want to see it?", "Хочеш побачити?", "Want to see {{benefit}}?", "Хочеш побачити: {{benefit}}?", "Want an unbelievable secret?", "Хочеш неймовірний секрет?"],
  ["question-current-way", "question", "Your current way", "Твій звичний спосіб", "Is {{before}} your routine?", "{{before}} — твоя звична схема?", "Why is everybody doing it wrong?", "Чому всі роблять неправильно?"],
  ["myth-look-again", "myth", "Look at the assumption", "Перевір припущення", "{{problem}}? Look at {{product}}.", "{{problem}}? Подивись на {{product}}.", "Everything you know is a lie.", "Усе, що ти знаєш, — брехня."],
  ["myth-show-method", "myth", "Show the other method", "Покажи інший спосіб", "Another way: {{action}}.", "Інший спосіб: {{action}}.", "The only method that works.", "Єдиний спосіб, який працює."],
  ["myth-test-it", "myth", "Test the claim", "Перевір твердження", "Can {{product}} do this? {{action}}.", "Чи може {{product}} це зробити? {{action}}.", "It definitely works for everyone.", "Це точно працює для кожного."],
  ["result-first", "result", "The result first", "Результат спочатку", "{{proof}}", "{{proof}}", "Guaranteed 10× results.", "Гарантований результат у 10 разів кращий."],
  ["result-real-frame", "result", "The actual output", "Справжній результат", "The output: {{after}}.", "Результат: {{after}}.", "A stock photo labelled your result.", "Стокове фото з підписом «твій результат»."],
  ["result-with-context", "result", "Give the number context", "Дай числу контекст", "{{proof}} · {{product}}", "{{proof}} · {{product}}", "A big number without a source.", "Велике число без джерела."],
  ["result-then-how", "result", "Show it, then explain", "Покажи, тоді поясни", "{{after}}. Here is the action.", "{{after}}. Ось як це зробити.", "A result followed by an unrelated feature.", "Результат, а далі зовсім інша функція."],
  ["before-after-cut", "before-after", "A clear before/after", "Зрозуміле до/після", "{{before}} → {{after}}", "{{before}} → {{after}}", "Different products passed off as one transformation.", "Різні продукти, видані за одну зміну."],
  ["before-after-same-task", "before-after", "The same task twice", "Та сама задача двічі", "Same task. {{before}} / {{after}}.", "Та сама задача. {{before}} / {{after}}.", "Change the task to make the comparison easy.", "Підміни задачу, щоб порівняння було вигідним."],
  ["before-after-detail", "before-after", "Watch one detail", "Стеж за однією деталлю", "Watch this: {{after}}.", "Подивись сюди: {{after}}.", "Two crowded screens with no visible difference.", "Два перевантажені екрани без видимої різниці."],
  ["before-after-choice", "before-after", "Choose the clearer result", "Обери зрозуміліший результат", "{{before}} or {{after}}?", "{{before}} чи {{after}}?", "A fake comparison with a made-up competitor.", "Фальшиве порівняння з вигаданим конкурентом."],
  ["price-included", "price", "What the price includes", "Що входить у ціну", "{{price}}. Here is what you get.", "{{price}}. Ось що ти отримуєш.", "A price that hides required fees.", "Ціна, що приховує обов’язкові платежі."],
  ["price-visible", "price", "The verified price", "Підтверджена ціна", "{{product}} · {{price}}", "{{product}} · {{price}}", "Free! (Except for the essential feature.)", "Безкоштовно! Крім головної функції."],
  ["price-to-action", "price", "Price beside the action", "Ціна поруч із дією", "{{action}} · {{price}}", "{{action}} · {{price}}", "Compare a monthly price to a yearly price.", "Порівняй місячну ціну з річною."],
  ["pov-next-task", "pov", "POV: the next task", "POV: наступна задача", "POV: {{action}}.", "POV: {{action}}.", "POV text over unrelated scenery.", "Напис POV поверх випадкового пейзажу."],
  ["pov-for-makers", "pov", "POV: your audience", "POV: твоя аудиторія", "POV: {{audience}} meets {{product}}.", "POV: {{audience}} знайомиться з {{product}}.", "A fabricated customer testimonial.", "Вигаданий відгук клієнта."],
  ["pov-finished", "pov", "POV: after the task", "POV: після задачі", "POV: {{after}}.", "POV: {{after}}.", "Promise a result the product cannot produce.", "Пообіцяй результат, якого продукт не дає."],
  ["demo-no-intro", "demo", "Start with the action", "Почни з дії", "{{action}}", "{{action}}", "Five seconds of logo before anything happens.", "П’ять секунд логотипа перед початком дії."],
  ["demo-follow-pointer", "demo", "Follow the useful control", "Стеж за потрібним елементом", "Right here: {{action}}.", "Ось тут: {{action}}.", "A cursor circling the entire screen.", "Курсор обводить увесь екран."],
  ["demo-input-output", "demo", "Input to output", "Вхід → результат", "{{action}} → {{after}}", "{{action}} → {{after}}", "An output disconnected from the supplied input.", "Результат, не пов’язаний із показаним входом."],
  ["demo-one-feature", "demo", "One useful feature", "Одна корисна функція", "{{product}}: {{action}}.", "{{product}}: {{action}}.", "Ten tiny feature names in one second.", "Десять дрібних назв функцій за секунду."],
  ["proof-exact", "social-proof", "Keep the evidence exact", "Збережи точний доказ", "{{proof}} · See {{product}}.", "{{proof}} · Подивись на {{product}}.", "Animate a rating through false values.", "Анімуй рейтинг через неправдиві значення."],
  ["proof-context", "social-proof", "Evidence, then the product", "Доказ, потім продукт", "{{proof}}. Here is the product.", "{{proof}}. Ось сам продукт.", "A testimonial with no permission or context.", "Відгук без дозволу та контексту."],
  ["proof-show-screen", "social-proof", "Show the source of the claim", "Покажи джерело твердження", "The source says: {{proof}}.", "За джерелом: {{proof}}.", "Crop away the qualifier next to a number.", "Обріж уточнення поруч із числом."],
  ["curiosity-detail", "curiosity", "The overlooked detail", "Непомітна деталь", "Look at this detail in {{product}}.", "Подивись на цю деталь у {{product}}.", "You will not believe what happens next.", "Ти не повіриш, що буде далі."],
  ["curiosity-next-click", "curiosity", "What this action does", "Що робить ця дія", "What happens after {{action}}?", "Що буде після: {{action}}?", "Hide the answer until after the call to action.", "Ховай відповідь аж до кінця реклами."],
  ["curiosity-spot-change", "curiosity", "Spot the change", "Знайди зміну", "Can you spot {{after}}?", "Помічаєш: {{after}}?", "A difference too small to see on a phone.", "Різниця, якої не видно на телефоні."],
  ["curiosity-why-detail", "curiosity", "Why this detail matters", "Чому ця деталь важлива", "This detail helps with {{benefit}}.", "Ця деталь допомагає: {{benefit}}.", "Call a decorative detail a revolutionary feature.", "Назви декоративну деталь революційною функцією."],
  ["visual-lift", "visual", "Lift the useful UI", "Наблизь потрібний інтерфейс", "{{action}}", "{{action}}", "Zoom into an unreadable whole screenshot.", "Наближай цілий нечитабельний скриншот."],
  ["visual-color-stop", "visual", "One full-frame statement", "Одна фраза на весь кадр", "{{benefit}}", "{{benefit}}", "Flash six unrelated slogans at once.", "Одночасно миготять шість випадкових гасел."],
  ["visual-focus-question", "visual", "One target, one question", "Одна ціль, одне питання", "This part? {{action}}.", "Ця частина? {{action}}.", "Whip between screens without showing the target.", "Різко змінюй екрани, не показуючи цілі."],
];

export const PRODUCT_HOOKS: readonly ProductHook[] = rows.map(([id, category, en, uk, formulaEn, formulaUk, badEn, badUk]) => {
  const sceneId = ["demo", "visual"].includes(category) && id !== "visual-color-stop" ? "hf-screen-focus" : ["result", "price", "myth"].includes(category) || id === "visual-color-stop" ? "hf-color-card" : "hf-media-hook";
  const requiredFacts = (["proof", "price"] as const).filter(key => `${formulaEn} ${formulaUk}`.includes(`{{${key}}}`));
  return productHookSchema.parse({ id, version: 1, name: { en, uk }, category, formula: { en: formulaEn, uk: formulaUk }, productTypes: sceneId === "hf-screen-focus" ? ["app", "website", "service"] : category === "price" ? ["app", "website", "physical-product", "service"] : [...PRODUCT_TYPES],
    firstFrame: { sceneId, presentation: sceneId === "hf-screen-focus" ? { crop: [.1, .2, .8, .45], highlight: [.05, .1, .9, .3] } : { titleSize: .17, titleY: .46 }, direction: { en: sceneId === "hf-screen-focus" ? "Start on the real UI, lift one readable region and outline the named action." : sceneId === "hf-media-hook" ? "Dim an owned product image/video behind a large centred reveal." : "Fill the frame with the brand colour and one readable, verified statement.", uk: sceneId === "hf-screen-focus" ? "Почни зі справжнього UI, наблизь одну читабельну область і обведи названу дію." : sceneId === "hf-media-hook" ? "Приглуши своє зображення чи відео продукту за великим центрованим текстом." : "Заповни кадр кольором бренду й однією читабельною, підтвердженою фразою." } },
    timing: { revealEnd: sceneId === "hf-screen-focus" ? .65 : .7, openingEnd: 1.5, demoEnd: 3 }, badExample: { en: badEn, uk: badUk },
    whyBad: { en: "The opening must show the promised action and use supported claims; avoid this mismatch.", uk: "Початок має показувати обіцяну дію й використовувати підтверджені твердження; уникай цієї невідповідності." },
    requiredFacts, demo: { video: `hooks/${id}/preview.mp4`, project: `hooks/${id}/example.json` }, license: "Apache-2.0", author: "V4V" });
});
export function getProductHook(id: string) {
  const hook = PRODUCT_HOOKS.find(item => item.id === id); if (!hook) throw new Error(`Unknown hook ${id}. List the original hook library first.`); return structuredClone(hook);
}
export function fillHookFormula(hook: ProductHook, language: "en" | "uk", values: Partial<Record<RecipeCopyKey, string>>, verifiedFacts: ReadonlyArray<{ key: "proof" | "price"; value: string; verified: true }>, localized?: string) {
  for (const key of hook.requiredFacts) if (!values[key] || !verifiedFacts.some(fact => fact.key === key && fact.value === values[key] && fact.verified)) throw new Error(`Verify the exact ${key} before using this hook.`);
  const placeholders = (formula: string) => [...formula.matchAll(/\{\{([^}]+)\}\}/g)].map(match => match[1]).sort().join(",");
  if (localized && placeholders(localized) !== placeholders(hook.formula[language])) throw new Error("Keep the original placeholders in the localized hook formula.");
  return (localized || hook.formula[language]).replace(/\{\{([a-z]+)\}\}/g, (_, key: RecipeCopyKey) => { const value = values[key]?.trim(); if (!value) throw new Error(`Supply your own ${key} for this hook.`); return value; });
}
