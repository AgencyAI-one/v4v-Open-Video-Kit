# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Слова в русі» у стилі signal-type. Заголовок: «Дайте ідеї голос». Пояснення: «Спочатку головне. Потім деталі.». Три пункти: Одна думка; Чіткий акцент; Зрозуміла дія. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Розкажіть своє». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids signal-type --render
```
