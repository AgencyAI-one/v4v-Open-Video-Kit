# Авторський production brief / Original production brief

Створити 12-секундний вертикальний навчальний ролик «Цінова пропозиція» у стилі price-window. Заголовок: «Ціна потребує контексту». Пояснення: «Точна сума. Видимі умови.». Три пункти: Перевірте ціну; Уточніть склад; Вкажіть термін. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «Дізнайтесь умови». Звук відсутній; не синтезувати голос і не вигадувати продукт.

This brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.

Рецепт відтворення:

```sh
npm run build
node scripts/build-library.mjs --ids price-window --render
```
