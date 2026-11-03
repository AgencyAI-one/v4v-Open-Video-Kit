# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Редакторські нотатки» у стилі paper-notes. Заголовок: «Нотатка стає історією». Пояснення: «Залиште місце для думки.». Три пункти: Спостерігайте; Записуйте; Повертайтесь. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Відкрийте блокнот». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids paper-notes --render
```
