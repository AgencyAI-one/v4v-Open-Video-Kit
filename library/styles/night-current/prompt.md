# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Нічний струм» у стилі night-current. Заголовок: «Знайдіть свій ритм». Пояснення: «Світло веде крізь темряву.». Три пункти: Пауза; Імпульс; Відлуння. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Продовжіть рух». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids night-current --render
```
