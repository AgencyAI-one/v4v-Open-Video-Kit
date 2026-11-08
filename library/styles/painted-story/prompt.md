# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Мальована історія» у стилі painted-story. Заголовок: «Мальована історія». Пояснення: «Власний матеріал. Узгоджений задум.». Три пункти: Визначте мету; Покажіть справжній зміст; Перевірте кадри. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Створіть власну історію». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids painted-story --render
```
