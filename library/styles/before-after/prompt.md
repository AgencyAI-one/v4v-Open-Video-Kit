# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «До і після» у стилі before-after. Заголовок: «Порівняйте чесно». Пояснення: «Той самий ракурс. Видима зміна.». Три пункти: Початковий стан; Умови зміни; Кінцевий стан. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Перевірте різницю». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids before-after --render
```
