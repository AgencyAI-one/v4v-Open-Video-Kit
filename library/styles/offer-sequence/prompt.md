# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Пропозиція кроками» у стилі offer-sequence. Заголовок: «Зрозуміла пропозиція». Пояснення: «Спочатку предмет. Потім умови.». Три пункти: Що отримуєте; За яких умов; Як замовити. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Прочитайте умови». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids offer-sequence --render
```
