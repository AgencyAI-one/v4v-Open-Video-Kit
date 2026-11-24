"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useMemo, useState } from "react";
import { TECHNIQUES, TECHNIQUE_CATEGORIES, TECHNIQUE_MODEL_GUIDANCE, techniquePrompt } from "../core/techniques.js";
import { techniqueExampleTimeline } from "../core/technique-example.js";
import s from "./gallery.module.css";

export function TechniqueGallery({ initialId = "dolly-in", assetUrl, onOpenExample, onAddStudy, onUseForShot, onClose, studioHref = "/video-editor" }: {
  initialId?: string; assetUrl: (file: string) => string; onOpenExample?: (id: string) => Promise<void>;
  onAddStudy?: (id: string) => void; onUseForShot?: (id: string) => void; onClose?: () => void; studioHref?: string;
}) {
  const uiT = useEditorTranslator();

  const [id, setId] = useState(initialId), [query, setQuery] = useState(""), [category, setCategory] = useState("all"), [family, setFamily] = useState<"generic" | "veo" | "kling" | "seedance">("generic");
  const [subject, setSubject] = useState("an original teal geometric sculpture"), [tab, setTab] = useState<"use" | "prompt" | "code">("use"), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const item = TECHNIQUES.find(item => item.id === id) || TECHNIQUES[0];
  const filtered = useMemo(() => TECHNIQUES.filter(item => (category === "all" || category === item.category) && `${item.id} ${item.name} ${item.nameUk} ${item.definitionUk} ${item.useUk} ${item.direction}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [query, category]);
  const file = (name: string) => assetUrl(`techniques/${item.id}/${name}`), guidance = TECHNIQUE_MODEL_GUIDANCE[family];
  const prompt = techniquePrompt(item.id, { family, subject: subject.trim() || "your authorized subject" }).prompt, code = JSON.stringify(techniqueExampleTimeline(item.id), null, 2);
  return <div className={`${s.gallery} ${s.techniques}`}>
    <header className={s.header}><div><span className={s.wordmark}><EditorMessage text={"Open Video Kit"} /></span><h1><EditorMessage text={"150 прийомів для кадру й монтажу"} /></h1></div>{onClose ? <button onClick={onClose} aria-label={uiT("Close technique gallery")}><EditorMessage text={"Закрити ×"} /></button> : studioHref ? <a href={studioHref}><EditorMessage text={"До редактора ↗"} /></a> : <span><EditorMessage text={"Авторські навчальні етюди"} /></span>}</header>
    <div className={s.workspace}>
      <aside className={s.catalog} aria-label={uiT("Technique catalog")}>
        <label className={s.search}><span><EditorMessage text={"Знайти прийом"} /></span><input aria-label={uiT("Find a technique")} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={uiT("Фокус, дощ, камера…")} /></label>
        <label className={s.search}><span><EditorMessage text={"Категорія"} /></span><select aria-label={uiT("Technique category")} value={category} onChange={event => setCategory(event.target.value)}><option value="all"><EditorMessage text={"Усі категорії"} /></option>{TECHNIQUE_CATEGORIES.map(group => <option key={group.id} value={group.id}>{uiT(group.nameUk)}</option>)}</select></label>
        <p className={s.count}>{filtered.length}<EditorMessage text={"прийомів · навчальні схеми"} /></p>
        <div className={s.list}>{filtered.map(entry => <button key={entry.id} className={s.item} aria-label={uiT("Preview technique {p0}", {p0: String(entry.name)})} aria-pressed={entry.id === item.id} onClick={() => { setId(entry.id); setMessage(""); }}><img src={assetUrl(`techniques/${entry.id}/poster.png`)} width={96} height={54} alt="" loading="lazy" /><span><strong>{<EditorMessage text={entry.nameUk} />}</strong><small>{entry.name}</small></span><span aria-hidden="true">↗</span></button>)}{!filtered.length ? <p><EditorMessage text={"Немає збігів. Спробуйте інший запит."} /></p> : null}</div>
      </aside>
      <section className={s.stage} aria-label={uiT("Selected technique preview")}><div className={s.film}><video key={item.id} controls playsInline loop preload="metadata" poster={file("poster.png")} src={file("preview.mp4")} aria-label={uiT("{p0} technique study", {p0: String(item.name)})} /></div><div className={s.caption}><span>{uiT(item.name)}</span><span><EditorMessage text={"00:04 · без звуку"} /></span></div><p className={s.summary}><EditorMessage text={"Власна геометрична схема прийому. Відео показує принцип; фактичний результат AI-моделі перевіряється окремо."} /></p></section>
      <section className={s.details} aria-label={uiT("Selected technique details")}>
        <p className={s.eyebrow}>{uiT(TECHNIQUE_CATEGORIES.find(group => group.id === item.category)?.nameUk)}</p><h2>{uiT(item.nameUk)}</h2><p className={s.description}>{uiT(item.definitionUk)}</p>
        {onUseForShot ? <button className={s.primary} onClick={() => onUseForShot(item.id)}><EditorMessage text={"Призначити вибраному shot-кліпу"} /></button> : null}
        {onAddStudy ? <button className={s.primary} onClick={() => onAddStudy(item.id)}><EditorMessage text={"Додати навчальну сцену"} /></button> : null}
        {onOpenExample ? <button className={s.primary} disabled={busy} onClick={async () => { setBusy(true); setMessage(""); try { await onOpenExample(item.id); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); } finally { setBusy(false); } }}>{busy ? uiT("Відкриваємо…") : uiT("Відкрити етюд у Studio ↗")}</button> : null}
        {!onOpenExample && !onAddStudy ? <p className={s.summary}><code>v4v technique-example {item.id}</code></p> : null}
        <div className={s.tabs} role="tablist" aria-label={uiT("Technique information")}>{([["use", uiT("Застосування")], ["prompt", uiT("Промпт")], ["code", "JSON"]] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={tab === value} onClick={() => setTab(value)}>{<EditorMessage text={label} />}</button>)}</div>
        <div className={s.content}>{tab === "use" ? <><h3><EditorMessage text={"Коли застосувати"} /></h3><p>{<EditorMessage text={item.useUk} />}</p><h3><EditorMessage text={"Перевірте результат"} /></h3><p>{<EditorMessage text={item.avoidUk} />}</p><p><EditorMessage text={"Навчальна сцена не змінює ваше медіа й не запускає генерацію. Крупність, світло та оптика показані схематично."} /></p></> : <>
          {tab === "prompt" ? <><label className={s.search}><span><EditorMessage text={"Головний предмет"} /></span><input aria-label={uiT("Prompt subject")} maxLength={1000} value={subject} onChange={event => setSubject(event.target.value)} /></label><label className={s.search}><span><EditorMessage text={"Поради для сімейства моделей"} /></span><select aria-label={uiT("Prompt model family")} value={family} onChange={event => setFamily(event.target.value as typeof family)}>{Object.keys(TECHNIQUE_MODEL_GUIDANCE).map(value => <option key={value} value={value}>{value}</option>)}</select></label><p>{<EditorMessage text={guidance.noteUk} />}{guidance.source ? <> <a href={guidance.source} target="_blank" rel="noreferrer"><EditorMessage text={"Документація виробника ↗"} /></a></> : null}</p><p><EditorMessage text={"Перевірте доступні параметри й актуальну ціну. Копіювання промпту не витрачає кредити."} /></p></> : null}
          <button className={s.copy} onClick={async () => { try { await navigator.clipboard.writeText(tab === "code" ? code : prompt); setMessage("Скопійовано"); } catch { setMessage("Виділіть текст або завантажте файл нижче."); } }}><EditorMessage text={"Копіювати"} />{tab === "code" ? uiT("JSON") : uiT("промпт")}</button><pre>{tab === "code" ? code : prompt}</pre>
        </>}</div>{message ? <p role="status">{uiT(message)}</p> : null}
        <footer className={s.downloads}>{[["preview.mp4", uiT("Відео")], ["example.json", uiT("Таймлайн")], ["prompt.md", uiT("Промпт")], ["rubric.md", "Rubric"], ["manifest.json", "Manifest"]].map(([name, label]) => <a key={name} href={file(name)} download>{<EditorMessage text={label} />} ↓</a>)}<span><EditorMessage text={"Apache-2.0 · оригінальні матеріали V4V"} /></span></footer>
      </section>
    </div>
  </div>;
}
