# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Вуличний щоденник» у стилі street-journal. Заголовок: «Місто між рядками». Пояснення: «Зупиніться й помітьте.». Три пункти: Вулиця; Деталь; Зустріч. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Запишіть свій маршрут». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids street-journal --render
```
