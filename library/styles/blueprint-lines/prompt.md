# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Креслення» у стилі blueprint-lines. Заголовок: «Від задуму до системи». Пояснення: «Кожен крок має своє місце.». Три пункти: Вхідні дані; Зрозумілий процес; Видимий результат. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Зберіть свою схему». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids blueprint-lines --render
```
