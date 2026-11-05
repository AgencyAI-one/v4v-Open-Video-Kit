"use client";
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
  const [language, setLanguage] = useState<"en" | "uk">("en"), [query, setQuery] = useState(""), [category, setCategory] = useState(""), [product, setProduct] = useState(""), [copied, setCopied] = useState("");
  const uk = language === "uk", hooks = mode === "hooks";
  const entries = useMemo(() => (hooks ? PRODUCT_HOOKS : PRODUCT_RECIPES).filter(entry => availableIds.includes(entry.id) && (!product || entry.productTypes.some(type => type === product)) && (!category || ("category" in entry ? entry.category : entry.hookCategory) === category) && `${entry.name.en} ${entry.name.uk} ${"formula" in entry ? `${entry.formula.en} ${entry.formula.uk}` : entry.description[language]}`.toLowerCase().includes(query.toLowerCase())), [hooks, availableIds, product, category, query, language]);
  const featured = availableIds.includes(hooks ? "demo-no-intro" : "ui-explainer") ? hooks ? "demo-no-intro" : "ui-explainer" : availableIds[0];
  async function copy(id: string, formula: string) { try { await navigator.clipboard.writeText(formula); setCopied(id); } catch { setCopied("unavailable"); } }
  return <main className={s.page}>
    <section className={s.hero} aria-labelledby="product-gallery-title">
      <div className={s.heroInner}>
        <div className={s.intro}><a className={s.brand} href={editorHref} aria-label="V4V Open Video Kit">V4V<span>OPEN VIDEO KIT</span></a>
          <p className={s.eyebrow}>{hooks ? uk ? "БІБЛІОТЕКА ХУКІВ" : "THE HOOK LIBRARY" : uk ? "ПРОДУКТОВІ РОЛИКИ" : "PRODUCT FILMS"}</p>
          <h1 id="product-gallery-title">{hooks ? uk ? "Перші секунди мають значення." : "Make the first seconds count." : uk ? "Покажи продукт у дії." : "Show the product doing its thing."}</h1>
          <p className={s.lead}>{hooks ? uk ? "40 оригінальних схем. Дві мови. Спробуй три початки для одного ролика." : "40 original formulas. Two languages. Try three openings for the same film." : uk ? "12 редагованих структур — від першого кадру до заклику. Подивись приклад і зроби свій." : "12 editable structures, from the first frame to the next step. Watch an example. Make it yours."}</p>
          <a className={s.primary} href="#library">{uk ? "Вибрати приклад" : "Find your starting point"}<span aria-hidden>↓</span></a>
          <nav className={s.links} aria-label="Product video libraries"><a href={hooks ? recipesHref : hooksHref}>{hooks ? uk ? "12 структур ролика" : "12 film structures" : uk ? "40 хуків" : "40 opening hooks"}</a><a href={editorHref}>{uk ? "Відкрити редактор" : "Open the editor"} ↗</a></nav>
        </div>
        {featured ? <figure className={s.feature}><video controls playsInline preload="metadata" poster={assetUrl(`${mode}/${featured}/poster.png`)} src={assetUrl(`${mode}/${featured}/preview.mp4`)} aria-label={uk ? "Демонстраційний ролик Open Video Kit" : "Open Video Kit example film"} /><figcaption>{uk ? "Справжній інтерфейс. Редаговані сцени." : "Real interface. Editable scenes."}</figcaption></figure> : null}
      </div>
    </section>
    <section id="library" className={s.library} aria-label={hooks ? "Hook examples" : "Recipe examples"}>
      <div className={s.filters}>
        <label className={s.search}>{uk ? "Знайти" : "Search"}<input aria-label={uk ? "Знайти" : "Search"} value={query} onChange={e => setQuery(e.target.value)} placeholder={uk ? "Демо, біль, результат…" : "Demo, pain, result…"} type="search" /></label>
        <label>{uk ? "Тип продукту" : "Product"}<select aria-label={uk ? "Тип продукту" : "Product"} value={product} onChange={e => setProduct(e.target.value)}><option value="">{uk ? "Усі продукти" : "All products"}</option>{PRODUCT_TYPES.map(type => <option key={type} value={type}>{type.replaceAll("-", " ")}</option>)}</select></label>
        <label>{uk ? "Категорія" : "Category"}<select aria-label={uk ? "Категорія" : "Category"} value={category} onChange={e => setCategory(e.target.value)}><option value="">{uk ? "Усі категорії" : "All categories"}</option>{HOOK_CATEGORIES.map(id => <option key={id} value={id}>{categoryNames[id] || id}</option>)}</select></label>
        <label>{uk ? "Мова" : "Language"}<select aria-label={uk ? "Мова" : "Language"} value={language} onChange={e => setLanguage(e.target.value as "en" | "uk")}><option value="en">English</option><option value="uk">Українська</option></select></label>
      </div>
      <p className={s.count} role="status">{entries.length} {uk ? "прикладів" : "examples"}{copied === "unavailable" ? uk ? " · Виділи й скопіюй формулу вручну." : " · Select and copy the formula manually." : ""}</p>
      {!availableIds.length ? <p>{uk ? "Відеоприклади ще не встановлені в цьому середовищі." : "Video examples are not installed in this environment yet."}</p> : null}
      <div className={s.grid}>{entries.map((entry, index) => <article key={`${entry.id}-${language}`} id={entry.id} className={s.example}>
        <video controls playsInline preload="none" poster={assetUrl(`${mode}/${entry.id}/poster.png`)} src={assetUrl(`${mode}/${entry.id}/preview.mp4`)} aria-label={`${entry.name[language]} · ${uk ? "приклад" : "example"}`} />
        <div className={s.copy}><a className={s.permalink} href={`#${entry.id}`} aria-label={`Link to ${entry.name[language]}`}>{String(index + 1).padStart(2, "0")} / {categoryNames["category" in entry ? entry.category : entry.hookCategory]}</a><h2>{entry.name[language]}</h2>
          {"formula" in entry ? <><p className={s.formula}>{entry.formula[language]}</p><button className={s.textButton} type="button" onClick={() => void copy(entry.id, entry.formula[language])}>{copied === entry.id ? uk ? "Скопійовано" : "Copied" : uk ? "Копіювати формулу" : "Copy formula"}</button><p className={s.direction}>{entry.firstFrame.direction[language]}</p><details><summary>{uk ? "Таймінг і типова помилка" : "Timing & a common mistake"}</summary><p>{uk ? "Поява" : "Reveal"}: 0–{entry.timing.revealEnd}s · {uk ? "початок" : "opening"}: 0–{entry.timing.openingEnd}s.</p><p>{entry.badExample[language]}</p><p>{entry.whyBad[language]}</p>{entry.requiredFacts.length ? <p>{uk ? "Спершу перевір факти продукту: " : "First verify the product facts: "}{entry.requiredFacts.join(", ")}.</p> : null}</details></> : <><p className={s.direction}>{entry.description[language]}</p><p className={s.structure}>{entry.beats.map(beat => beat.role).join(" → ")}</p></>}
          <a className={s.download} href={assetUrl(`${mode}/${entry.id}/project.zip`)} download>{uk ? "Редагований проєкт" : "Editable project"} ↓</a>
        </div>
      </article>)}</div>
      {availableIds.length > 0 && !entries.length ? <p>{uk ? "Немає збігів. Спробуй інший фільтр." : "No matches. Try a different filter."}</p> : null}
    </section>
    {!hooks && referencePairIds.length > 0 ? <section className={s.pairs} id="reference-pairs" aria-label="Owned reference and remix examples">
      <p className={s.eyebrow}>{uk ? "ВЛАСНИЙ РЕФЕРЕНС → НОВИЙ РОЛИК" : "OWNED REFERENCE → A NEW FILM"}</p>
      <h2>{uk ? "Збережи ритм. Розкажи своє." : "Keep the rhythm. Tell your story."}</h2>
      <p className={s.pairIntro}>{uk ? "Три приклади на власних матеріалах V4V. Новий текст, окремий трек і редагований проєкт для кожного реміксу." : "Three examples using original V4V material. New copy, a different track and an editable project for each remix."}</p>
      {OWNED_REFERENCE_PAIRS.filter(pair => referencePairIds.includes(pair.id)).map(pair => <div key={pair.id} className={s.pair} role="group" aria-labelledby={`pair-${pair.id}`}>
        <div className={s.pairCopy}><h3 id={`pair-${pair.id}`}>{pair.name[language]}</h3><p>{pair.description[language]}</p><a href={assetUrl(`remixes/${pair.id}/comparison.png`)}>{uk ? "Порівняти кадри" : "Compare the frames"} ↗</a><a href={assetUrl(`remixes/${pair.id}/recipe.json`)} download>{uk ? "Зберегти структуру" : "Save the structure"} ↓</a></div>
        {(["reference", "remix"] as const).map(side => <figure key={side}><figcaption>{side === "reference" ? uk ? "Наш референс" : "Our reference" : uk ? "Наш ремікс" : "Our remix"}</figcaption><video controls playsInline preload="none" poster={assetUrl(`remixes/${pair.id}/${side}-poster.png`)} src={assetUrl(`remixes/${pair.id}/${side}.mp4`)} aria-label={`${pair.name[language]} · ${side}`} /><a href={assetUrl(`remixes/${pair.id}/${side}-project.zip`)} download>{uk ? "Редагований проєкт" : "Editable project"} ↓</a></figure>)}
      </div>)}
    </section> : null}
    <section className={s.finish}><p className={s.eyebrow}>OPEN VIDEO KIT</p><h2>{uk ? "Тепер — про твій продукт." : "Now make it about your product."}</h2><p>{uk ? "Заміни текст і матеріали своїми. Перевір твердження. Подивись готовий ролик перед публікацією." : "Use your own copy and media. Check the claims. Watch the finished film before publishing."}</p><a className={s.primary} href={editorHref}>{uk ? "Зробити ролик" : "Make a film"} ↗</a><p className={s.license}>{uk ? "Оригінальні приклади V4V · Apache-2.0. Схеми для експериментів, без обіцянок рекламного результату." : "Original V4V examples · Apache-2.0. Starting points to test, with no promised advertising outcome."}</p></section>
  </main>;
}
