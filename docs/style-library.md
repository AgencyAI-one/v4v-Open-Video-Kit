# Пакети стилів / Style packs

30 оригінальних напрямів: 15 motion, 10 product, 5 era. Кожен має п'ять параметризованих сцен, правило переходу, повний редагований таймлайн і власну ілюстрацію. Приклад — 12 секунд, 540×960, 30 fps, навмисно без звуку. Це навчальні композиції, а не реальні товарні демонстрації чи відгуки. Для своїх відео замініть ілюстрацію власними матеріалами й перевірте факти.

У `library/styles/<id>/`: `STYLE.md`, `style.json`, `manifest.json`, `props.schema.json`, `blocks/`, `example.json`, `assets/`, `preview.mp4`, `poster.png`, `contact-sheet.png`, `prompt.md`, `rubric.md`, `review.json`. Manifest фіксує версії, сумісність, джерела, ліцензії, розміри й SHA-256. `review.json` розрізняє автоматичні перевірки та фактичний перегляд кадрів. Початковий build створює статус candidate; лише записаний перегляд переводить пакет у verified.

```sh
v4v studio --root ./workspace
# Відкрити http://127.0.0.1:4242/gallery
v4v item paper-notes --kind style
v4v style-example paper-notes --root ./workspace
v4v add paper-notes --root ./workspace
v4v style-check ./workspace/library/styles/paper-notes
v4v apply-style signal-type --project PROJECT --revision N --dry-run --root ./workspace
```

`add` копіює повний перевірений пакет і не перезаписує локальні зміни. `style-example` створює новий проєкт та імпортує оригінальне зображення. `apply-style --dry-run` повертає майбутній таймлайн, змінені стики, заблоковані та непідтримувані кліпи; revision має збігатись і для dry run. Той самий запит без dry run — одна undo-операція. Ручні motion overrides, бренд, блокування, слова, джерела, trim, швидкість та звуковий таймінг зберігаються. Звичайні відео/фото не перефарбовуються автоматично.

MCP: `get_creative_item`, `get_style_format_guide`, `create_style_example`, `apply_style(dry_run=true)`; ресурс `v4v://style-format` має той самий контракт, що tool. `get_creative_item` також повертає точні схеми блоків, ефектів і переходів. Відносні шляхи preview/media належать каталогу пакета, а не довільному сайту.

When applying a style to a text clip layered over media, Kit uses a fitted panel and checks the palette ink against it. Existing text panels keep their fit and radius. Style locks still preserve the complete treatment.

## Галерея

Візуальна основа: світла редакційна поверхня, один великий фільм і вузький каталог зі справжніми постерами. Структура: вибір → preview → правила/промпт/JSON → редагований приклад. Взаємодія: відео запускається користувачем; зміна вибору замінює один плеєр; пошук і фільтри не змінюють монтаж. На мобільному каталог стає горизонтальним. Модальне вікно редактора показує план застосування до натискання Apply, підтримує Esc і повернення фокусу.

```sh
npm run build
node scripts/build-gallery.mjs
# Результат: .cache/gallery-dist, відносні URL придатні для підпапки.
```

Статична збірка містить ліцензовані локальні шрифти, preview, оригінальні джерела та завантажувані приклади; працює через HTTP без API, сторонніх CDN, аналітики чи AI. Публікація GitHub Pages — окремий етап, цей скрипт нічого не публікує.

## Внесок спільноти

Використайте [шаблон внеску](../library/template.md). Пакет є даними; довільний JavaScript, HTML, URL-залежності й symlinks відхиляються. Новий стиль потрібно зареєструвати в `core/library.ts`, додати власний editorial brief у `core/style-guidance.ts`, відрендерити й переглянути. Встановлення JSON із довільним ID не додає виконуваного коду в renderer.

```sh
npm run build
node scripts/build-library.mjs --ids YOUR-ID --render
node scripts/check-library.mjs
npm test
```

CI звіряє всі байти, схеми, ліцензії, відсутність незадекларованих файлів, actual MP4 dimensions/fps/duration, приклади в чотирьох аспектах × чотирьох fps, реальний рендер репрезентативних композицій, UI та MCP. Згенеровані автоматично картки без власних матеріалів і перегляду не стають verified. Ліцензія коду й оригінальних ілюстрацій — Apache-2.0; шрифти зберігають OFL-1.1 (11 сімейств) або Apache-2.0 (Roboto Slab) і власні copyright notices.

English: each pack is an original, editable, data-only collection with five scene types, real preview media, provenance, hashes and explicit review status. The CLI, Studio, gallery and MCP share the same registry. Downloaded contributions require validation, registration and review before use; no arbitrary package code is executed.
