# Внесок стилю / Style contribution

- ID, українська та англійська назви; категорія motion/product/era.
- Власний опис, сценарій, матеріали, джерела та ліцензії. Не додавайте придбані prompts, сторонні кадри чи шрифти без відповідного права.
- Зареєструйте palette/font/motif/layout/motion/transition/caption у `packages/core/library.ts`, editorial brief у `style-guidance.ts`. Приймаються перевірені native-блоки; сторонній JS не завантажується.
- Створіть title, list, browser/media, counter і end-card; залиште props редагованими. Числа й твердження потребують джерел або явної позначки навчального прикладу.
- Запустіть `node scripts/build-library.mjs --ids ID --render` після build. Додайте все з папки стилю, а не лише MP4.
- Перегляньте preview, контактний аркуш, довгі українські рядки, чотири аспекти та переходи. Запишіть фактичного reviewer, критерії, P0/P1 і обмеження у review.json; оновіть hash цього файла в manifest. Статус verified потребує відсутності P0 і пояснення прийнятих P1.
- `node scripts/check-library.mjs` і `npm test` мають пройти. Прикріпіть до PR фактичні кадри й короткий опис перевірки. Не видавайте автоматичну schema validation за людський бета-тест.

Original data-only contribution; Apache-2.0 for supplied original content, retained OFL/Apache font notices. The maintainer reviews registry changes before bundling. No runtime script/plugin installation.
