"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { type ComponentProps, type ReactNode, useMemo, useState } from "react";
import { CREATIVE_STYLES } from "../core/library.js";
import { styleGuidance } from "../core/style-guidance.js";
import { styleExampleTimeline } from "../core/style-pack.js";
import { TechniqueGallery } from "./TechniqueGallery.js";
import s from "./gallery.module.css";

type GalleryProps = ComponentProps<typeof StyleGallery> & { initialTechniqueId?: string; onOpenTechnique?: (id: string) => Promise<void>; onAddStudy?: (id: string) => void; onUseForShot?: (id: string) => void };
export function CreativeGallery(props: GalleryProps) {
  const uiT = useEditorTranslator();

  const [section, setSection] = useState(props.initialTechniqueId ? "techniques" : "styles");
  return <div className={s.gallery}><nav className={s.sections} aria-label={uiT("Creative collection")}><button aria-pressed={section === "styles"} onClick={() => setSection("styles")}>{uiT("30 стилів").replace("30", String(CREATIVE_STYLES.length))}</button><button aria-pressed={section === "techniques"} onClick={() => setSection("techniques")}><EditorMessage text={"150 прийомів"} /></button></nav>{section === "styles" ? <StyleGallery {...props} /> : <TechniqueGallery initialId={props.initialTechniqueId} assetUrl={props.assetUrl} onOpenExample={props.onOpenTechnique} onAddStudy={props.onAddStudy} onUseForShot={props.onUseForShot} onClose={props.onClose} studioHref={props.studioHref} />}</div>;
}

/** One selected film, original source and a clear path into the editable timeline. */
function StyleGallery({ initialId = "signal-type", assetUrl, onOpenExample, onApply, applySummary, projectPreview, onCreateScene, applyLabel, onClose, studioHref = "/video-editor" }: {
  initialId?: string; assetUrl: (file: string) => string; onOpenExample?: (id: string) => Promise<void>;
  onApply?: (id: string) => void; onCreateScene?: (id: string) => void; applyLabel?: (id: string) => string; applySummary?: (id: string) => string; projectPreview?: (id: string) => ReactNode; onClose?: () => void; studioHref?: string;
}) {
  const uiT = useEditorTranslator();

  const [id, setId] = useState(initialId), [query, setQuery] = useState(""), [category, setCategory] = useState("all");
  const [tab, setTab] = useState<"use" | "code" | "prompt">("use"), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const style = CREATIVE_STYLES.find(style => style.id === id) || CREATIVE_STYLES[0], guide = styleGuidance(style.id);
  const filtered = useMemo(() => CREATIVE_STYLES.filter(style => (category === "all" || category === style.category) && `${style.id} ${style.name} ${style.nameUk} ${style.descriptionUk} ${style.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [category, query]);
  const file = (name: string) => assetUrl(`styles/${style.id}/${name}`);
  const code = JSON.stringify(styleExampleTimeline(style.id), null, 2);
  const prompt = `Створіть ролик у стилі ${style.nameUk} (${style.id}). ${guide.descriptionUk}\n\nМатеріали: ${guide.sourcesUk}\n\nУникайте: ${guide.avoidUk}\n\nПриклад: «${guide.example.headline}». ${guide.example.supporting} ${guide.example.items.join(" → ")}. Фінал: «${guide.example.cta}».\n\nВикористовуйте власні джерела та перевірені факти. Прев'ю — 12-секундна беззвучна ілюстрація, а не доказ властивостей товару.`;
  return <div className={s.gallery}>
    <header className={s.header}><div><span className={s.wordmark}><EditorMessage text={"Open Video Kit"} /></span><h1><EditorMessage text={"Стилі для вашої історії"} /></h1></div>{onClose ? <button onClick={onClose} aria-label={uiT("Close style gallery")}><EditorMessage text={"Закрити ×"} /></button> : studioHref ? <a href={studioHref}><EditorMessage text={"До редактора ↗"} /></a> : <span><EditorMessage text={"Авторська колекція"} /></span>}</header>
    <div className={s.workspace}>
      <aside className={s.catalog} aria-label={uiT("Style catalog")}>
        <label className={s.search}><span><EditorMessage text={"Знайти стиль"} /></span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={uiT("Папір, продукт, сітка…")} /></label>
        <div className={s.filters}>{[["all", uiT("Усі")], ["motion", uiT("Моушн")], ["product", uiT("Продукт")], ["era", uiT("Епохи")]].map(([value, label]) => <button key={value} onClick={() => setCategory(value)} aria-pressed={category === value}>{<EditorMessage text={label} />}</button>)}</div>
        <p className={s.count}>{filtered.length}<EditorMessage text={"стилів · 12 с кожен"} /></p>
        <div className={s.list}>{filtered.map((item, index) => <button key={item.id} className={s.item} aria-label={uiT("Preview {p0}", {p0: String(item.name)})} aria-pressed={style.id === item.id} onClick={() => { setId(item.id); setMessage(""); }}>
          <span className={s.number}>{String(index + 1).padStart(2, "0")}</span><img src={assetUrl(`styles/${item.id}/poster.png`)} alt="" loading="lazy" width={54} height={96} /><span><strong>{<EditorMessage text={item.nameUk} />}</strong><small>{item.name}</small></span><span aria-hidden="true">↗</span>
        </button>)}{!filtered.length ? <p><EditorMessage text={"Немає збігів. Спробуйте інший запит."} /></p> : null}</div>
      </aside>
      <section className={s.stage} aria-label={uiT("Selected style preview")}>{projectPreview ? projectPreview(style.id) : <><div className={s.film} style={{ background: style.tokens.background }}><video key={style.id} controls playsInline loop preload="metadata" poster={file("poster.png")} src={file("preview.mp4")} aria-label={uiT("{p0} preview film", {p0: String(style.name)})} /></div><div className={s.caption}><span>{uiT(style.name)}</span><span><EditorMessage text={"00:12 · 9:16 · без звуку"} /></span></div></>}</section>
      <section className={s.details} aria-label={uiT("Selected style details")}>
        <p className={s.eyebrow}>{style.category === "motion" ? uiT("Моушн-дизайн") : style.category === "product" ? uiT("Продуктова історія") : uiT("Епоха й настрій")}</p><h2>{uiT(style.nameUk)}</h2><p className={s.description}>{uiT(guide.descriptionUk)}</p>
        <div className={s.palette} aria-label={uiT("Style palette")}>{["background", "foreground", "accent"].map(key => { const hex = style.tokens[key as "background" | "foreground" | "accent"]; return <span key={key}><i style={{ background: hex }} /><code>{hex}</code></span>; })}</div>
        <p className={s.font}>{style.tokens.font} · {style.tokens.transition}</p>
        {applySummary ? <p className={s.summary}>{<EditorMessage text={applySummary(style.id)} />}</p> : null}
        {onApply ? <button className={s.primary} onClick={() => onApply(style.id)} aria-label={uiT("Apply {p0}", {p0: String(style.name)})}>{applyLabel?.(style.id) || uiT("Застосувати оформлення")}</button> : null}
        {onCreateScene ? <button className={s.primary} onClick={() => onCreateScene(style.id)}><EditorMessage text={"Створити власну сцену"} /></button> : null}
        {onApply && !projectPreview ? <p className={s.summary}><EditorMessage text={"Відео зліва показує приклад оформлення. Застосування змінює ваші сцени й текст; приклад не додається до монтажу."} /></p> : null}
        {onOpenExample ? <button className={s.primary} disabled={busy} onClick={async () => { setBusy(true); setMessage(""); try { await onOpenExample(style.id); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); } finally { setBusy(false); } }}>{busy ? uiT("Відкриваємо…") : uiT("Відкрити приклад у Studio ↗")}</button> : null}
        {!onOpenExample && !onApply ? <p className={s.summary}><EditorMessage text={"Відкрийте приклад у встановленому Kit:"} /><br /><code>v4v style-example {style.id}</code></p> : null}
        <div className={s.tabs} role="tablist" aria-label={uiT("Style information")}>{([["use", uiT("Правила")], ["prompt", uiT("Промпт")], ["code", "JSON"]] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={tab === value} onClick={() => setTab(value)}>{<EditorMessage text={label} />}</button>)}</div>
        <div className={s.content}>{tab === "use" ? <><h3><EditorMessage text={"Підготуйте матеріали"} /></h3><p>{<EditorMessage text={guide.sourcesUk} />}</p><h3><EditorMessage text={"Уникайте"} /></h3><p>{<EditorMessage text={guide.avoidUk} />}</p><p><EditorMessage text={"Приклад містить авторський вигаданий інтерфейс. Тексти, зображення, тривалість і кольори редагуються."} /></p></> : <><button className={s.copy} onClick={async () => { try { await navigator.clipboard.writeText(tab === "code" ? code : prompt); setMessage("Скопійовано"); } catch { setMessage("Не вдалося скопіювати. Виділіть текст або завантажте файл нижче."); } }}><EditorMessage text={"Копіювати"} />{tab === "code" ? uiT("JSON") : uiT("промпт")}</button><pre>{tab === "code" ? code : prompt}</pre></>}</div>
        {message ? <p role="status">{uiT(message)}</p> : null}
        <footer className={s.downloads}><a href={file("preview.mp4")} download><EditorMessage text={"Відео ↓"} /></a><a href={file("example.json")} download><EditorMessage text={"Таймлайн ↓"} /></a><a href={file("prompt.md")} download><EditorMessage text={"Промпт ↓"} /></a><a href={file("rubric.md")} download><EditorMessage text={"Rubric ↓"} /></a><a href={file("manifest.json")} download><EditorMessage text={"Manifest ↓"} /></a><span><EditorMessage text={"Apache-2.0 · оригінальні матеріали V4V"} /></span></footer>
      </section>
    </div>
  </div>;
}
