# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Сторінки каталогу» у стилі catalog-pages. Заголовок: «Зберіть свою добірку». Пояснення: «Спільна сітка. Різні деталі.». Три пункти: Оберіть категорію; Порівняйте варіанти; Знайдіть своє. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Перегляньте добірку». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids catalog-pages --render
```
