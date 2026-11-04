"use client";
import { type ComponentProps, useMemo, useState } from "react";
import { CREATIVE_STYLES } from "../core/library.js";
import { styleGuidance } from "../core/style-guidance.js";
import { styleExampleTimeline } from "../core/style-pack.js";
import { TechniqueGallery } from "./TechniqueGallery.js";
import s from "./gallery.module.css";

type GalleryProps = ComponentProps<typeof StyleGallery> & { initialTechniqueId?: string; onOpenTechnique?: (id: string) => Promise<void>; onAddStudy?: (id: string) => void; onUseForShot?: (id: string) => void };
export function CreativeGallery(props: GalleryProps) {
  const [section, setSection] = useState(props.initialTechniqueId ? "techniques" : "styles");
  return <div className={s.gallery}><nav className={s.sections} aria-label="Creative collection"><button aria-pressed={section === "styles"} onClick={() => setSection("styles")}>30 стилів</button><button aria-pressed={section === "techniques"} onClick={() => setSection("techniques")}>150 прийомів</button></nav>{section === "styles" ? <StyleGallery {...props} /> : <TechniqueGallery initialId={props.initialTechniqueId} assetUrl={props.assetUrl} onOpenExample={props.onOpenTechnique} onAddStudy={props.onAddStudy} onUseForShot={props.onUseForShot} onClose={props.onClose} studioHref={props.studioHref} />}</div>;
}

/** One selected film, original source and a clear path into the editable timeline. */
function StyleGallery({ initialId = "signal-type", assetUrl, onOpenExample, onApply, applySummary, onCreateScene, applyLabel, onClose, studioHref = "/video-editor" }: {
  initialId?: string; assetUrl: (file: string) => string; onOpenExample?: (id: string) => Promise<void>;
  onApply?: (id: string) => void; onCreateScene?: (id: string) => void; applyLabel?: (id: string) => string; applySummary?: (id: string) => string; onClose?: () => void; studioHref?: string;
}) {
  const [id, setId] = useState(initialId), [query, setQuery] = useState(""), [category, setCategory] = useState("all");
  const [tab, setTab] = useState<"use" | "code" | "prompt">("use"), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const style = CREATIVE_STYLES.find(style => style.id === id) || CREATIVE_STYLES[0], guide = styleGuidance(style.id);
  const filtered = useMemo(() => CREATIVE_STYLES.filter(style => (category === "all" || category === style.category) && `${style.id} ${style.name} ${style.nameUk} ${style.descriptionUk} ${style.description}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [category, query]);
  const file = (name: string) => assetUrl(`styles/${style.id}/${name}`);
  const code = JSON.stringify(styleExampleTimeline(style.id), null, 2);
  const prompt = `Створіть ролик у стилі ${style.nameUk} (${style.id}). ${guide.descriptionUk}\n\nМатеріали: ${guide.sourcesUk}\n\nУникайте: ${guide.avoidUk}\n\nПриклад: «${guide.example.headline}». ${guide.example.supporting} ${guide.example.items.join(" → ")}. Фінал: «${guide.example.cta}».\n\nВикористовуйте власні джерела та перевірені факти. Прев'ю — 12-секундна беззвучна ілюстрація, а не доказ властивостей товару.`;
  return <div className={s.gallery}>
    <header className={s.header}><div><span className={s.wordmark}>Open Video Kit</span><h1>Стилі для вашої історії</h1></div>{onClose ? <button onClick={onClose} aria-label="Close style gallery">Закрити ×</button> : studioHref ? <a href={studioHref}>До редактора ↗</a> : <span>Авторська колекція</span>}</header>
    <div className={s.workspace}>
      <aside className={s.catalog} aria-label="Style catalog">
        <label className={s.search}><span>Знайти стиль</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Папір, продукт, сітка…" /></label>
        <div className={s.filters}>{[["all", "Усі"], ["motion", "Моушн"], ["product", "Продукт"], ["era", "Епохи"]].map(([value, label]) => <button key={value} onClick={() => setCategory(value)} aria-pressed={category === value}>{label}</button>)}</div>
        <p className={s.count}>{filtered.length} стилів · 12 с кожен</p>
        <div className={s.list}>{filtered.map((item, index) => <button key={item.id} className={s.item} aria-label={`Preview ${item.name}`} aria-pressed={style.id === item.id} onClick={() => { setId(item.id); setMessage(""); }}>
          <span className={s.number}>{String(index + 1).padStart(2, "0")}</span><img src={assetUrl(`styles/${item.id}/poster.png`)} alt="" loading="lazy" width={54} height={96} /><span><strong>{item.nameUk}</strong><small>{item.name}</small></span><span aria-hidden="true">↗</span>
        </button>)}{!filtered.length ? <p>Немає збігів. Спробуйте інший запит.</p> : null}</div>
      </aside>
      <section className={s.stage} aria-label="Selected style preview"><div className={s.film} style={{ background: style.tokens.background }}><video key={style.id} controls playsInline loop preload="metadata" poster={file("poster.png")} src={file("preview.mp4")} aria-label={`${style.name} preview film`} /></div><div className={s.caption}><span>{style.name}</span><span>00:12 · 9:16 · без звуку</span></div></section>
      <section className={s.details} aria-label="Selected style details">
        <p className={s.eyebrow}>{style.category === "motion" ? "Моушн-дизайн" : style.category === "product" ? "Продуктова історія" : "Епоха й настрій"}</p><h2>{style.nameUk}</h2><p className={s.description}>{guide.descriptionUk}</p>
        <div className={s.palette} aria-label="Style palette">{["background", "foreground", "accent"].map(key => { const hex = style.tokens[key as "background" | "foreground" | "accent"]; return <span key={key}><i style={{ background: hex }} /><code>{hex}</code></span>; })}</div>
        <p className={s.font}>{style.tokens.font} · {style.tokens.transition}</p>
        {applySummary ? <p className={s.summary}>{applySummary(style.id)}</p> : null}
        {onApply ? <button className={s.primary} onClick={() => onApply(style.id)} aria-label={`Apply ${style.name}`}>{applyLabel?.(style.id) || "Застосувати оформлення"}</button> : null}
        {onCreateScene ? <button className={s.primary} onClick={() => onCreateScene(style.id)}>Створити власну сцену</button> : null}
        {onApply ? <p className={s.summary}>Відео зліва показує приклад оформлення. Застосування змінює ваші сцени й текст; приклад не додається до монтажу.</p> : null}
        {onOpenExample ? <button className={s.primary} disabled={busy} onClick={async () => { setBusy(true); setMessage(""); try { await onOpenExample(style.id); } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); } finally { setBusy(false); } }}>{busy ? "Відкриваємо…" : "Відкрити приклад у Studio ↗"}</button> : null}
        {!onOpenExample && !onApply ? <p className={s.summary}>Відкрийте приклад у встановленому Kit:<br /><code>v4v style-example {style.id}</code></p> : null}
        <div className={s.tabs} role="tablist" aria-label="Style information">{([["use", "Правила"], ["prompt", "Промпт"], ["code", "JSON"]] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={tab === value} onClick={() => setTab(value)}>{label}</button>)}</div>
        <div className={s.content}>{tab === "use" ? <><h3>Підготуйте матеріали</h3><p>{guide.sourcesUk}</p><h3>Уникайте</h3><p>{guide.avoidUk}</p><p>Приклад містить авторський вигаданий інтерфейс. Тексти, зображення, тривалість і кольори редагуються.</p></> : <><button className={s.copy} onClick={async () => { try { await navigator.clipboard.writeText(tab === "code" ? code : prompt); setMessage("Скопійовано"); } catch { setMessage("Не вдалося скопіювати. Виділіть текст або завантажте файл нижче."); } }}>Копіювати {tab === "code" ? "JSON" : "промпт"}</button><pre>{tab === "code" ? code : prompt}</pre></>}</div>
        {message ? <p role="status">{message}</p> : null}
        <footer className={s.downloads}><a href={file("preview.mp4")} download>Відео ↓</a><a href={file("example.json")} download>Таймлайн ↓</a><a href={file("prompt.md")} download>Промпт ↓</a><a href={file("rubric.md")} download>Rubric ↓</a><a href={file("manifest.json")} download>Manifest ↓</a><span>Apache-2.0 · оригінальні матеріали V4V</span></footer>
      </section>
    </div>
  </div>;
}
