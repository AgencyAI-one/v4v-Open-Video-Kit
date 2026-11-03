# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Демонстрація автора» у стилі creator-demo. Заголовок: «Покажіть власний досвід». Пояснення: «Менше обіцянок. Більше дії.». Три пункти: Поставте завдання; Покажіть дію; Оцініть результат. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Спробуйте самі». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids creator-demo --render
```
