# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Шари паперу» у стилі cut-paper. Заголовок: «Зберіть іншу форму». Пояснення: «Кожен шар додає сенс.». Три пункти: Виріжте; Поєднайте; Розташуйте. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Створіть композицію». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids cut-paper --render
```
