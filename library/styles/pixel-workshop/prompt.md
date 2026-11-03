# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Піксельна майстерня» у стилі pixel-workshop. Заголовок: «Складаємо по клітинці». Пояснення: «Маленькі кроки. Видима форма.». Три пункти: Оберіть форму; Додайте ритм; Збережіть результат. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Зробіть свій хід». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids pixel-workshop --render
```
