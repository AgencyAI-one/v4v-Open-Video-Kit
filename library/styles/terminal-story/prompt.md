# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Історія в терміналі» у стилі terminal-story. Заголовок: «Виконайте свою ідею». Пояснення: «Зрозуміла команда. Видимий результат.». Три пункти: Підготуйте; Виконайте; Перевірте. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Відкрийте приклад». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids terminal-story --render
```
