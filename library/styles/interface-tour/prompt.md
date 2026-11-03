# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Огляд інтерфейсу» у стилі interface-tour. Заголовок: «Покажіть, як це працює». Пояснення: «Один екран. Одна зрозуміла дія.». Три пункти: Відкрийте; Спробуйте; Перевірте результат. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Пройдіть маршрут». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids interface-tour --render
```
