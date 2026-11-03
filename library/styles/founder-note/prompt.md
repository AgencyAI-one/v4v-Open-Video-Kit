# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Слово засновника» у стилі founder-note. Заголовок: «Історія починається з вас». Пояснення: «Одна причина. Конкретна дія.». Три пункти: Що помітили; Що спробували; Чого навчились. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Розкажіть свою історію». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids founder-note --render
```
