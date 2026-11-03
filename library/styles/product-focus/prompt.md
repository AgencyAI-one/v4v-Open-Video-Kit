# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Товар у центрі» у стилі product-focus. Заголовок: «Увага до предмета». Пояснення: «Форма. Матеріал. Деталь.». Три пункти: Покажіть форму; Наблизьте деталь; Дайте контекст. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Роздивіться ближче». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids product-focus --render
```
