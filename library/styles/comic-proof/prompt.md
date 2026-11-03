# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Історія в панелях» у стилі comic-proof. Заголовок: «Історія у трьох діях». Пояснення: «Одна панель — один момент.». Три пункти: Зав'язка; Поворот; Розв'язка. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Намалюйте продовження». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids comic-proof --render
```
