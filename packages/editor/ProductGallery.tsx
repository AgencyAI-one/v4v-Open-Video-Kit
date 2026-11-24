"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useMemo, useState } from "react";
import { PRODUCT_HOOKS, HOOK_CATEGORIES } from "../core/product-hooks.js";
import { PRODUCT_RECIPES } from "../core/product-recipes.js";
import { PRODUCT_TYPES } from "../core/product-recipe.js";
import { OWNED_REFERENCE_PAIRS } from "../core/reference-pairs.js";
import s from "./product-gallery.module.css";

type Props = { mode: "hooks" | "recipes"; availableIds: string[]; referencePairIds?: string[]; assetUrl: (file: string) => string; editorHref: string; hooksHref: string; recipesHref: string };
const categoryNames: Record<string, string> = { pain: "Pain", question: "Question", myth: "Myth", result: "Result", "before-after": "Before / after", price: "Price", pov: "POV", demo: "Demo", "social-proof": "Evidence", curiosity: "Curiosity", visual: "Visual" };

/** Original, shared public library. Only supply IDs with reviewed, installed media. */
export function ProductGallery({ mode, availableIds, referencePairIds = [], assetUrl, editorHref, hooksHref, recipesHref }: Props) {
  const uiT = useEditorTranslator();

  const [language, setLanguage] = useState<"en" | "uk">("en"), [query, setQuery] = useState(""), [category, setCategory] = useState(""), [product, setProduct] = useState(""), [copied, setCopied] = useState("");
  const uk = language === "uk", hooks = mode === "hooks";
  const entries = useMemo(() => (hooks ? PRODUCT_HOOKS : PRODUCT_RECIPES).filter(entry => availableIds.includes(entry.id) && (!product || entry.productTypes.some(type => type === product)) && (!category || ("category" in entry ? entry.category : entry.hookCategory) === category) && `${entry.name.en} ${entry.name.uk} ${"formula" in entry ? `${entry.formula.en} ${entry.formula.uk}` : entry.description[language]}`.toLowerCase().includes(query.toLowerCase())), [hooks, availableIds, product, category, query, language]);
  const featured = availableIds.includes(hooks ? "demo-no-intro" : "ui-explainer") ? hooks ? "demo-no-intro" : "ui-explainer" : availableIds[0];
  async function copy(id: string, formula: string) { try { await navigator.clipboard.writeText(formula); setCopied(id); } catch { setCopied("unavailable"); } }
  return <main className={s.page}>
    <section className={s.hero} aria-labelledby="product-gallery-title">
      <div className={s.heroInner}>
        <div className={s.intro}><a className={s.brand} href={editorHref} aria-label={uiT("V4V Open Video Kit")}>V4V<span><EditorMessage text={"OPEN VIDEO KIT"} /></span></a>
          <p className={s.eyebrow}>{hooks ? uk ? uiT("БІБЛІОТЕКА ХУКІВ") : uiT("THE HOOK LIBRARY") : uk ? uiT("ПРОДУКТОВІ РОЛИКИ") : uiT("PRODUCT FILMS")}</p>
          <h1 id="product-gallery-title">{hooks ? uk ? uiT("Перші секунди мають значення.") : uiT("Make the first seconds count.") : uk ? uiT("Покажи продукт у дії.") : uiT("Show the product doing its thing.")}</h1>
          <p className={s.lead}>{hooks ? uk ? uiT("40 оригінальних схем. Дві мови. Спробуй три початки для одного ролика.") : uiT("40 original formulas. Two languages. Try three openings for the same film.") : uk ? uiT("12 редагованих структур — від першого кадру до заклику. Подивись приклад і зроби свій.") : uiT("12 editable structures, from the first frame to the next step. Watch an example. Make it yours.")}</p>
          <a className={s.primary} href="#library">{uk ? uiT("Вибрати приклад") : uiT("Find your starting point")}<span aria-hidden>↓</span></a>
          <nav className={s.links} aria-label={uiT("Product video libraries")}><a href={hooks ? recipesHref : hooksHref}>{hooks ? uk ? uiT("12 структур ролика") : uiT("12 film structures") : uk ? uiT("40 хуків") : uiT("40 opening hooks")}</a><a href={editorHref}>{uk ? uiT("Відкрити редактор") : uiT("Open the editor")} ↗</a></nav>
        </div>
        {featured ? <figure className={s.feature}><video controls playsInline preload="metadata" poster={assetUrl(`${mode}/${featured}/poster.png`)} src={assetUrl(`${mode}/${featured}/preview.mp4`)} aria-label={uk ? uiT("Демонстраційний ролик Open Video Kit") : uiT("Open Video Kit example film")} /><figcaption>{uk ? uiT("Справжній інтерфейс. Редаговані сцени.") : uiT("Real interface. Editable scenes.")}</figcaption></figure> : null}
      </div>
    </section>
    <section id="library" className={s.library} aria-label={hooks ? uiT("Hook examples") : uiT("Recipe examples")}>
      <div className={s.filters}>
        <label className={s.search}>{uk ? uiT("Знайти") : uiT("Search")}<input aria-label={uk ? uiT("Знайти") : uiT("Search")} value={query} onChange={e => setQuery(e.target.value)} placeholder={uk ? uiT("Демо, біль, результат…") : uiT("Demo, pain, result…")} type="search" /></label>
        <label>{uk ? uiT("Тип продукту") : uiT("Product")}<select aria-label={uk ? uiT("Тип продукту") : uiT("Product")} value={product} onChange={e => setProduct(e.target.value)}><option value="">{uk ? uiT("Усі продукти") : uiT("All products")}</option>{PRODUCT_TYPES.map(type => <option key={type} value={type}>{type.replaceAll("-", " ")}</option>)}</select></label>
        <label>{uk ? uiT("Категорія") : uiT("Category")}<select aria-label={uk ? uiT("Категорія") : uiT("Category")} value={category} onChange={e => setCategory(e.target.value)}><option value="">{uk ? uiT("Усі категорії") : uiT("All categories")}</option>{HOOK_CATEGORIES.map(id => <option key={id} value={id}>{categoryNames[id] || id}</option>)}</select></label>
        <label>{uk ? uiT("Мова") : uiT("Language")}<select aria-label={uk ? uiT("Мова") : uiT("Language")} value={language} onChange={e => setLanguage(e.target.value as "en" | "uk")}><option value="en">{uiT("English")}</option><option value="uk"><EditorMessage text={"Українська"} /></option></select></label>
      </div>
      <p className={s.count} role="status">{entries.length} {uk ? uiT("прикладів") : uiT("examples")}{copied === "unavailable" ? uk ? uiT(" · Виділи й скопіюй формулу вручну.") : uiT(" · Select and copy the formula manually.") : ""}</p>
      {!availableIds.length ? <p>{uk ? uiT("Відеоприклади ще не встановлені в цьому середовищі.") : uiT("Video examples are not installed in this environment yet.")}</p> : null}
      <div className={s.grid}>{entries.map((entry, index) => <article key={`${entry.id}-${language}`} id={entry.id} className={s.example}>
        <video controls playsInline preload="none" poster={assetUrl(`${mode}/${entry.id}/poster.png`)} src={assetUrl(`${mode}/${entry.id}/preview.mp4`)} aria-label={`${entry.name[language]} · ${uk ? uiT("приклад") : "example"}`} />
        <div className={s.copy}><a className={s.permalink} href={`#${entry.id}`} aria-label={uiT("Link to {p0}", {p0: String(entry.name[language])})}>{String(index + 1).padStart(2, "0")} / {categoryNames["category" in entry ? entry.category : entry.hookCategory]}</a><h2>{entry.name[language]}</h2>
          {"formula" in entry ? <><p className={s.formula}>{entry.formula[language]}</p><button className={s.textButton} type="button" onClick={() => void copy(entry.id, entry.formula[language])}>{copied === entry.id ? uk ? uiT("Скопійовано") : uiT("Copied") : uk ? uiT("Копіювати формулу") : uiT("Copy formula")}</button><p className={s.direction}>{entry.firstFrame.direction[language]}</p><details><summary>{uk ? uiT("Таймінг і типова помилка") : uiT("Timing & a common mistake")}</summary><p>{uk ? uiT("Поява") : uiT("Reveal")}: 0–{entry.timing.revealEnd}s · {uk ? uiT("початок") : uiT("opening")}: 0–{entry.timing.openingEnd}s.</p><p>{entry.badExample[language]}</p><p>{entry.whyBad[language]}</p>{entry.requiredFacts.length ? <p>{uk ? uiT("Спершу перевір факти продукту: ") : uiT("First verify the product facts: ")}{entry.requiredFacts.join(", ")}.</p> : null}</details></> : <><p className={s.direction}>{entry.description[language]}</p><p className={s.structure}>{entry.beats.map(beat => beat.role).join(" → ")}</p></>}
          <a className={s.download} href={assetUrl(`${mode}/${entry.id}/project.zip`)} download>{uk ? uiT("Редагований проєкт") : uiT("Editable project")} ↓</a>
        </div>
      </article>)}</div>
      {availableIds.length > 0 && !entries.length ? <p>{uk ? uiT("Немає збігів. Спробуй інший фільтр.") : uiT("No matches. Try a different filter.")}</p> : null}
    </section>
    {!hooks && referencePairIds.length > 0 ? <section className={s.pairs} id="reference-pairs" aria-label={uiT("Owned reference and remix examples")}>
      <p className={s.eyebrow}>{uk ? uiT("ВЛАСНИЙ РЕФЕРЕНС → НОВИЙ РОЛИК") : uiT("OWNED REFERENCE → A NEW FILM")}</p>
      <h2>{uk ? uiT("Збережи ритм. Розкажи своє.") : uiT("Keep the rhythm. Tell your story.")}</h2>
      <p className={s.pairIntro}>{uk ? uiT("Три приклади на власних матеріалах V4V. Новий текст, окремий трек і редагований проєкт для кожного реміксу.") : uiT("Three examples using original V4V material. New copy, a different track and an editable project for each remix.")}</p>
      {OWNED_REFERENCE_PAIRS.filter(pair => referencePairIds.includes(pair.id)).map(pair => <div key={pair.id} className={s.pair} role="group" aria-labelledby={`pair-${pair.id}`}>
        <div className={s.pairCopy}><h3 id={`pair-${pair.id}`}>{pair.name[language]}</h3><p>{pair.description[language]}</p><a href={assetUrl(`remixes/${pair.id}/comparison.png`)}>{uk ? uiT("Порівняти кадри") : uiT("Compare the frames")} ↗</a><a href={assetUrl(`remixes/${pair.id}/recipe.json`)} download>{uk ? uiT("Зберегти структуру") : uiT("Save the structure")} ↓</a></div>
        {(["reference", "remix"] as const).map(side => <figure key={side}><figcaption>{side === "reference" ? uk ? uiT("Наш референс") : uiT("Our reference") : uk ? uiT("Наш ремікс") : uiT("Our remix")}</figcaption><video controls playsInline preload="none" poster={assetUrl(`remixes/${pair.id}/${side}-poster.png`)} src={assetUrl(`remixes/${pair.id}/${side}.mp4`)} aria-label={`${pair.name[language]} · ${side}`} /><a href={assetUrl(`remixes/${pair.id}/${side}-project.zip`)} download>{uk ? uiT("Редагований проєкт") : uiT("Editable project")} ↓</a></figure>)}
      </div>)}
    </section> : null}
    <section className={s.finish}><p className={s.eyebrow}><EditorMessage text={"OPEN VIDEO KIT"} /></p><h2>{uk ? uiT("Тепер — про твій продукт.") : uiT("Now make it about your product.")}</h2><p>{uk ? uiT("Заміни текст і матеріали своїми. Перевір твердження. Подивись готовий ролик перед публікацією.") : uiT("Use your own copy and media. Check the claims. Watch the finished film before publishing.")}</p><a className={s.primary} href={editorHref}>{uk ? uiT("Зробити ролик") : uiT("Make a film")} ↗</a><p className={s.license}>{uk ? uiT("Оригінальні приклади V4V · Apache-2.0. Схеми для експериментів, без обіцянок рекламного результату.") : uiT("Original V4V examples · Apache-2.0. Starting points to test, with no promised advertising outcome.")}</p></section>
  </main>;
}
