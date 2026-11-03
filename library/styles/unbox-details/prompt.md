# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Деталі розпакування» у стилі unbox-details. Заголовок: «Відкрийте деталі». Пояснення: «Повільно. Послідовно. Уважно.». Три пункти: Упаковка; Вміст; Деталь. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Роздивіться комплект». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids unbox-details --render
```
