# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Огляд із доказами» у стилі honest-review. Заголовок: «Огляд із контекстом». Пояснення: «Покажіть досвід, а не обіцянку.». Три пункти: Умови тесту; Спостереження; Обмеження. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Сформуйте свою думку». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids honest-review --render
```
