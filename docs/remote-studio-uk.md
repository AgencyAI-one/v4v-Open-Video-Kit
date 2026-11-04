# Open Video Kit у браузері та Claude web

Цей режим запускає **Studio і віддалений MCP для одного власника** на одному HTTPS-домені. Claude web не потрібні папка Kit чи локальний Claude Code. Сервер виконує монтаж і рендер; браузер та агент працюють з одним збереженим проєктом і його ревізіями.

Для нового сервера є [покрокове встановлення](server-install-uk.md): Git, залежності, власні секрети, користувач сервісу, systemd, HTTPS, перевірка, backup та оновлення. Нижче — підключення клієнта й формат конфігурації.

## Підключення Claude web

1. Відкрийте **Customize → Connectors → Add custom connector**.
2. Укажіть `https://YOUR-DOMAIN/mcp`.
3. Використайте OAuth; якщо є вибір OAuth client, виберіть **Register automatically**. Client ID і Client secret вручну вводити не потрібно.
4. У вікні входу введіть логін `kit` і пароль цього сервера. Перевірте клієнта на сторінці підтвердження й натисніть **Дозволити доступ**.
5. Увімкніть connector у розмові й попросіть: «Прочитай get_remote_workspace і get_editor_guide. Створи ролик із моїм текстом, покажи кадр і поверни MP4».

Студія доступна за `/video-editor`, інструкція підключення — за `/mcp` після входу в браузері. Власні медіа завантажуйте у Studio й додавайте до потрібного проєкту; агент побачить їх у цьому проєкті. Локальні шляхи в MCP означають файли сервера. Після `export_editor_project` агент опитує `get_remote_export` і повертає HTTPS-посилання на результат. Для завантаження використовується вхід до Studio.

Резервний спосіб для клієнта, що підтримує заголовки: `Authorization: Bearer MCP_TOKEN`. Цей ключ відрізняється від пароля Studio. У Claude web поле Request headers може бути недоступне конкретному акаунту, тому основний шлях — OAuth. [Офіційна інструкція Claude](https://claude.com/docs/connectors/custom/add-unlisted).

## Запуск сервера

Після підготовки Kit створіть **приватний JSON поза медіапростором**, доступний лише оператору та користувачу сервісу:

```json
{
  "root": "/var/lib/open-video-kit/workspace",
  "authFile": "/var/lib/open-video-kit/private/oauth.json",
  "publicUrl": "https://YOUR-DOMAIN",
  "port": 5173,
  "host": "127.0.0.1",
  "studioPassword": "REPLACE_WITH_RANDOM_BASE64URL_SECRET",
  "mcpToken": "REPLACE_WITH_A_DIFFERENT_RANDOM_BASE64URL_SECRET"
}
```

Замініть приклади двома незалежними випадковими секретами щонайменше 32 символи. Ніколи не зберігайте конфіг із секретами чи OAuth state у Git або всередині `root`.

```sh
OVK_REMOTE_CONFIG=/private/path/remote.json npm run remote
```

TLS завершує ваш reverse proxy. Він має передавати Host, Authorization, Origin, Cookie й тіла запитів. У `publicUrl` задається точний HTTPS-origin; довільні forwarded-заголовки не визначають права доступу. Для проксі з іншого хоста може знадобитися `host: "0.0.0.0"`. Зовнішній порт публікує лише захищений шлюз; внутрішня Studio слухає loopback на окремому випадковому порту. Тримайте runtime стабільним: не запускайте build/setup поверх активного сервера.

Авторизація: SDK MCP обробляє discovery, реєстрацію клієнтів і PKCE S256. Власник явно підтверджує доступ; коди одноразові, токени мають строки дії, refresh-токени ротуються, відкликання завершує весь відповідний дозвіл. Реєстрації й хеші токенів зберігаються у приватному файлі та переживають перезапуск. Стандартні OAuth rate limits SDK залишені ввімкненими. Це спільний простір одного власника, а не багатокористувацький сервіс із розмежуванням проєктів.

Платні провайдери не налаштовуються автоматично. Для AI користуйтеся окремо підключеним V4V або явно налаштованим cloud adapter із погодженим бюджетом.

## Тестове розгортання 5173

Адреса: `https://h5173.kitpes.com/`; служба `v4v-open-video-kit-test.service`. Runtime — `.cache/remote-5173/runtime`, робочі дані — `/var/lib/v4v-open-video-kit-test/workspace`. Секрети збережені окремо; їх немає у цьому документі. Служба працює під користувачем `ovk-kit-test`, автоматично запускається після перезавантаження та перезапускається після збою.

```sh
systemctl status v4v-open-video-kit-test.service
journalctl -u v4v-open-video-kit-test.service
systemctl restart v4v-open-video-kit-test.service
```

Локальні перевірки: `npx vitest run tests/remote-server.test.ts`. Фактичний вхід у користувацький акаунт Claude перевіряє власник після додавання connector; автоматичний MCP-клієнт і браузерний OAuth не видаються за таку сесію.
