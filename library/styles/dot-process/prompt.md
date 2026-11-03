# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Процес у точках» у стилі dot-process. Заголовок: «Крок за кроком». Пояснення: «Почніть тут. Рухайтесь далі.». Три пункти: Початок; Практика; Результат. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Зробіть наступний крок». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids dot-process --render
```
