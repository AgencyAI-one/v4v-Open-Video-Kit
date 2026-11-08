# Встановлення на власний сервер

Це послідовність для нового Linux-сервера з systemd, орієнтована на Ubuntu 22.04/24.04. Результат: браузерний редактор і MCP на вашому домені, вхід через пароль та OAuth, автозапуск. Сервер обслуговує **одного власника зі спільним простором проєктів**.

Для локального комп'ютера достатньо [короткого старту](../START-HERE.uk.md). Для вже підготовленого HTTPS-проксі використайте [опис конфігурації remote](remote-studio-uk.md) і пропустіть крок Caddy нижче.

## 1. Підготуйте сервер і отримайте код

Потрібні Git, Node.js **22+** із npm, FFmpeg/FFprobe, права sudo й доступ до інтернету для першого встановлення. Node можна встановити з [офіційного дистрибутива](https://nodejs.org/en/download). Не покладайтеся на версію Node зі старого системного репозиторію — перевірте її командою нижче.

```sh
sudo apt-get update
sudo apt-get install -y git ffmpeg
node --version
npm --version
ffmpeg -version
ffprobe -version

git clone https://github.com/AgencyAI-one/v4v-Open-Video-Kit.git open-video-kit-source
cd open-video-kit-source
npm ci
npm run build
```

На момент підготовки цієї інструкції GitHub-репозиторій приватний: оператор має отримати доступ і автентифікувати Git своїм акаунтом. Доступу до нашого тестового сервера чи його секретів не потрібно. Усі наступні команди, якщо не вказано інше, виконуйте з кореня цього checkout. Для відтворюваного розгортання можна перед `npm ci` перейти на обраний commit через `git checkout COMMIT_SHA`.

## 2. Створіть окремий runtime і користувача

```sh
id -u open-video-kit >/dev/null 2>&1 || sudo useradd --system --user-group --home-dir /var/lib/open-video-kit --shell /usr/sbin/nologin open-video-kit
sudo install -d -m 755 /opt/open-video-kit
sudo install -d -m 700 -o open-video-kit -g open-video-kit /var/lib/open-video-kit
sudo cp -a dist node_modules public library scripts package.json /opt/open-video-kit/
sudo install -m 755 "$(command -v node)" /opt/open-video-kit/node
sudo chown -R root:root /opt/open-video-kit
sudo chmod -R a+rX /opt/open-video-kit
```

Збірка залишається в окремому checkout; сервіс читає стабільну копію. Копія перевіреного Node потрібна також тоді, коли ваш Node встановлений через nvm у домашній папці, яку системний сервіс не читає.

Встановіть Chromium і його системні бібліотеки у каталог, доступний сервісу:

```sh
sudo env PLAYWRIGHT_BROWSERS_PATH=/opt/open-video-kit/browsers /opt/open-video-kit/node /opt/open-video-kit/node_modules/playwright/cli.js install --with-deps chromium
sudo chmod -R a+rX /opt/open-video-kit/browsers
sudo -u open-video-kit env HOME=/var/lib/open-video-kit PLAYWRIGHT_BROWSERS_PATH=/opt/open-video-kit/browsers /opt/open-video-kit/node /opt/open-video-kit/dist/cli/index.js doctor
```

Doctor має підтвердити Node, FFmpeg, кодеки, Chromium, шрифти та renderer. Можливість capture публічних сторінок залежить також від підтримки Chromium sandbox на хості; для монтажу власних матеріалів capture не потрібен.

## 3. Створіть приватну конфігурацію

Замініть домен; використовуйте HTTPS-origin без додаткового шляху. Для цього домену далі налаштовується проксі.

```sh
export OVK_PUBLIC_URL='https://video.example.com'
sudo env OVK_PUBLIC_URL="$OVK_PUBLIC_URL" /opt/open-video-kit/node --input-type=module <<'NODE'
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const url = new URL(process.env.OVK_PUBLIC_URL);
if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error('Set an HTTPS origin.');
const config = {
  root: '/var/lib/open-video-kit/workspace',
  authFile: '/var/lib/open-video-kit/private/oauth.json',
  publicUrl: url.origin,
  port: 5173,
  host: '127.0.0.1',
  studioPassword: randomBytes(24).toString('base64url'),
  mcpToken: randomBytes(32).toString('base64url')
};
writeFileSync('/etc/open-video-kit.json', JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o640 });
console.log('Studio login: kit\nStudio password: ' + config.studioPassword);
NODE
sudo chown root:open-video-kit /etc/open-video-kit.json
sudo chmod 640 /etc/open-video-kit.json
```

Збережіть надрукований пароль у менеджері паролів. Команда відмовиться перезаписувати наявний конфіг. Секрети й OAuth state розміщені поза медіапростором; у Git їх додавати не потрібно. Власник сервера отримує свої нові облікові дані, незалежні від інших інсталяцій.

## 4. Увімкніть автозапуск

Готовий шаблон: [open-video-kit.service](deploy/open-video-kit.service).

```sh
sudo install -m 644 docs/deploy/open-video-kit.service /etc/systemd/system/open-video-kit.service
sudo systemctl daemon-reload
sudo systemctl enable --now open-video-kit.service
sudo systemctl status open-video-kit.service --no-pager
curl -fsS http://127.0.0.1:5173/.well-known/oauth-protected-resource/mcp
```

Остання команда має повернути JSON з вашим `https://.../mcp`. Метадані публічні; редактор і виклики MCP вимагають входу. Якщо сервіс не запустився: `sudo journalctl -u open-video-kit.service -n 80 --no-pager`.

## 5. Налаштуйте HTTPS

Направте DNS A/AAAA вашого домену на сервер. Для нового сервера з вільними портами 80/443 встановіть Caddy за [офіційною інструкцією для Debian/Ubuntu](https://caddyserver.com/docs/install#debian-ubuntu-raspbian). Офіційний пакет містить службу `caddy`.

Скопіюйте наш [Caddyfile](deploy/Caddyfile) і змініть у ньому `video.example.com` на той самий домен, що в `publicUrl`:

```sh
sudo install -m 644 docs/deploy/Caddyfile /etc/caddy/Caddyfile
sudoedit /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
```

Ці команди призначені для нового Caddy. Якщо проксі вже обслуговує інші сайти, додайте лише цей site-блок до чинної конфігурації. Наявний Apache/Nginx також підходить: передавайте весь сайт на `127.0.0.1:5173`, зберігаючи Host, Authorization, Origin і Cookie. Не закривайте OAuth metadata, `/register` та `/token` додатковим входом проксі: Kit сам перевіряє доступ до редактора й підтвердження OAuth.

Caddy отримує й поновлює HTTPS-сертифікат для налаштованого домену; для цього DNS і вхідні порти мають бути доступними. [Опис reverse proxy та HTTPS](https://caddyserver.com/docs/quick-starts/reverse-proxy). Зовнішнім користувачам потрібен порт 443; порт Kit 5173 у цій конфігурації слухає лише loopback.

## 6. Перевірте редактор і Claude web

```sh
curl -fsS "$OVK_PUBLIC_URL/.well-known/oauth-protected-resource/mcp"
curl -I "$OVK_PUBLIC_URL/video-editor"
```

Очікується JSON із правильним доменом та `401` для редактора без входу. Відкрийте `https://YOUR-DOMAIN/video-editor`, введіть `kit` і свій пароль. Створіть сцену з власним текстом, перевірте кадр, експортуйте MP4 і відкрийте завантажений файл.

У Claude web: **Customize → Connectors → Add custom connector** → `https://YOUR-DOMAIN/mcp` → OAuth / **Register automatically**, якщо є вибір. Підтвердьте доступ через той самий браузерний вхід. Увімкніть connector у розмові. [Докладний сценарій і команди агента](remote-studio-uk.md#підключення-claude-web).

Claude отримує інструменти сервера; папку й Claude Code на комп'ютері кінцевого користувача встановлювати не потрібно. Для вкладень до 1 ГіБ є `create_upload_link` / `get_upload`; проксі має пропускати `PATCH` із тілами 8 МіБ та заголовки `x-upload-token`, `Upload-Offset`. [Інструкція передавання](remote-upload-uk.md). Вхід саме у ваш акаунт Claude завершується вами; автоматична перевірка протоколу не підміняє цей крок.

## Дані, резервна копія й оновлення

| Шлях | Що зберігає |
| --- | --- |
| `/opt/open-video-kit` | Runtime, Node, Chromium; відтворюється зі збірки |
| `/var/lib/open-video-kit/workspace` | Проєкти, матеріали, Library, експорти й завдання |
| `/var/lib/open-video-kit/private/oauth.json` | Реєстрації клієнтів і стан OAuth |
| `/etc/open-video-kit.json` | Домен, шляхи, пароль Studio та окремий MCP-ключ |

Для узгодженої резервної копії дочекайтеся завершення експортів, зупиніть сервіс і скопіюйте **весь `/var/lib/open-video-kit` та `/etc/open-video-kit.json`** у приватне сховище резервних копій, після чого запустіть сервіс. Відновлюйте дані разом і повертайте користувачу `open-video-kit` права на каталог даних. Перенесення на інший домен потребує зміни `publicUrl`, проксі й повторного підключення connector.

Для оновлення спочатку зберіть новий commit в окремому checkout через `npm ci` та `npm run build`. Зупиніть сервіс після завершення експортів; замініть у runtime каталоги `dist`, `node_modules`, `public`, `library`, `scripts` і `package.json` підготовленими версіями, зберігши попередній runtime для відкату. За зміни Playwright повторіть установлення Chromium у той самий каталог. Повторіть doctor від користувача сервісу й запустіть `sudo systemctl start open-video-kit.service`. Каталог даних і конфіг при звичайному оновленні залишаються на місці.

Не запускайте `setup` чи `build` поверх активного runtime. У разі відкату поверніть попередній runtime і його сумісні браузери; відновлення даних із backup потрібне лише якщо змінювався їхній формат. Платні AI-провайдери налаштовуються окремо за [інструкцією агента](agent-start-uk.md#озвучка-й-розпізнавання-через-v4v).

## Межі перевірки

HTTP MCP, OAuth, native browser consent, оновлення спільного проєкту й MP4 перевірені на тестовому HTTPS-розгортанні; [Linux/macOS/Windows CI для коду `d0f7daf`](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41891968967) успішний. Перевірено синтаксис семи shell-блоків, генерацію конфігу й відмову перезаписувати його, локальні посилання та systemd unit із підставленими наявними виконуваними файлами. `caddy validate` прийняв шаблон в офіційному контейнері Caddy без мережі. Окрема інсталяція чистої ОС за всіма командами документа ще не проходила приймання.
