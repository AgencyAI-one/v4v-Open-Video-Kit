# HyperFrames у Open Video Kit та V4V

Інтеграція додає три редаговані сцени на HyperFrames 0.9.13. Загальний таймлайн, звук, збереження й фінальне кодування залишаються у Kit. Це спільна можливість локального Studio та редактора V4V.

## Як користуватися

1. Відкрийте **Design → Scenes**.
2. Виберіть **Kinetic headline · HyperFrames**, **Product reveal · HyperFrames** або **3D product card · HyperFrames**.
3. Введіть свій заголовок та інші поля. Для продуктової сцени виберіть завантажене у Media зображення або відео.
4. Натисніть **Add scene**. Сцена додається наприкінці таймлайна; preview переходить до неї. Демонстраційний ролик не додається.
5. Виберіть кліп, щоб змінити його текст, медіа, оформлення й тривалість. Styles застосовує палітру й шрифт до сцени. Зміни підтримують збереження, Undo/Redo та portable ZIP.
6. Експортуйте через звичайний Export. Для 3D потрібний WebGL2 у браузері рендера.

3D-сцена — об’ємна картка з вашим зображенням/відео та рухом у просторі. Вона не перетворює фотографію на 3D-модель товару. Імпорт GLB/glTF у цьому етапі не реалізовано.

## Для агента через MCP

Прочитайте `get_editor_capabilities` → `hyperframes`, потім `get_hyperframes_guide` або ресурс `v4v://hyperframes`. Знайдіть сцену через `get_creative_library` / `search_creative_library` і прочитайте точну схему через `get_creative_item(kind="block", id=...)`.

Використовуйте звичайні revisioned операції `edit_editor_project`. Приклад кліпу для `add_clip`:

```json
{
  "id": "my-hyperframes-title",
  "trackId": "visual",
  "kind": "motion",
  "start": 0,
  "duration": 5,
  "motion": {
    "blockId": "title",
    "htmlPackageId": "hf-type-reveal",
    "styleId": "paper-notes",
    "props": {
      "title": "Ваш заголовок",
      "subtitle": "Ваш пояснювальний текст"
    }
  }
}
```

Для `hf-product-stage` та `hf-orbit-card` використовуйте `blockId: "product"`, власний `mediaAssetId` і `props.title` / `props.price`. Оновлюючи `motion` через `update_clip`, зберігайте решту його полів, зокрема `htmlPackageId`. Інструмент `preview_editor_project` показує фактичні кадри; `export_editor_project` створює фоновий експорт із зафіксованої ревізії.

AI-відео, зображення, голос і транскрипція залишаються окремими можливостями. Агент може отримати їх через підключений V4V MCP та вставити у ці сцени. HyperFrames не виконує прихованих платних генерацій. Для самостійного монтажу і рендера акаунт V4V або HeyGen не потрібний.

## Встановлення та хостинг

Стандартні `npm ci` та `npm run build` встановлюють зафіксовані залежності й готують `public/hyperframes`. Додатковий HyperFrames CLI або глобальна інсталяція не потрібні. Чинні вимоги Node.js, Chromium і FFmpeg залишаються.

Локальний Studio та локальний render host самі віддають `/hyperframes/runner.html`, `/hyperframes/runner.js` і `/hyperframes/runtime.js`. Інший хост спільного редактора має віддавати ці три файли з `public/hyperframes` встановленого Kit за тими самими адресами. V4V містить відповідний маршрут.

Для сторонніх браузерних збирачів: SDK HyperFrames через Recast має захищений умовою браузера імпорт `os.EOL`. Esbuild Kit підставляє `renderer/browser-os`; у webpack використовуйте клієнтський `resolve.fallback.os = false`. Серверні Node.js модулі підміняти не потрібно.

## Архітектура і межі цього етапу

- Оригінальні шаблони Kit проходять через `@hyperframes/sdk`: зміна текстів і серіалізація. Параметри та версія шаблону зберігаються у motion-кліпі; історією змін керує Kit.
- Справжній upstream runtime HyperFrames виконується в окремому iframe з `sandbox="allow-scripts"` без `allow-same-origin`. Він керує часом Web Animations і Three.js через seek / frame source. Ресурси локальні; шрифти та власні кадри передаються явно.
- Після завершення seek стан перевіреної сцени та пікселі Three.js переносяться у DOM/Canvas шару Kit. Це дозволяє зберегти наявні маски, переходи, native-шари, перевірку тексту та браузерний raster export.
- Фінальний фільм кодує існуючий Chromium/FFmpeg або браузерний WebCodecs шлях Kit. `@hyperframes/producer` не входить до інтеграції; ProRes/HDR/хмарний рендер HyperFrames цим етапом не додаються.
- Підключено три перевірені сцени. Повний upstream-каталог, довільні HTML/JS-проєкти, редактор довільної структури композиції, GLB-моделі й шейдерні переходи — наступні окремі роботи. Timeline JSON не може встановлювати або запускати сторонній код.
- Не заявляємо прискорення рендера: передача кадрів між sandbox і композицією має накладні витрати. Порівнювати швидкість слід на однакових сценах, розмірах і машинах.

HyperFrames використовується зі збереженням авторства та Apache-2.0; Three.js — MIT. Ці три оригінальні сцени використовують Web Animations і Three.js та не потребують GSAP. Дивіться `THIRD_PARTY.md` і `NOTICE`.
