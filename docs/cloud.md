# Optional V4V Cloud

Local editing, previews, fonts, capture and rendering remain usable without a key. Cloud is an explicit adapter for account model discovery, quotes, shared credit budgets and generated shot sources. It does not run a model merely because credentials exist. Configure `V4V_API_KEY` in the process environment and optionally `V4V_CLOUD_BASE_URL` (an HTTPS origin; default `https://v4v.ai`). Do not put the key in a prompt, project JSON, shell argument or repository.

## Український сценарій

1. `v4v cloud models` повертає актуальний каталог; `v4v cloud models MODEL` — схему конкретної моделі. Перевірте баланс через `v4v cloud balance`.
2. Збережіть shot-кліп із точним `shot.prompt` і вибраною моделлю. `v4v cloud quote --file request.json` перевіряє `{source, model, input, parameters}` без генерації. `input.prompt` має збігатися зі збереженим текстом кадру.
3. За вже погодженим користувачем бюджетом створіть один спільний ліміт: `v4v cloud budget --title "Film" --credits 20 --operation film-budget`. Число тут — приклад стелі, а не ціна моделі. Якщо бюджет уже створено, використовуйте його ID. Створення бюджету не списує кредити.
4. `v4v cloud submit --file shot.json` — **платна дія**. Файл містить `project_id`, прочитану `revision`, `clip_id`, унікальний `operation_id`, точний `request`, `budget_id`, `max_credits` і `quote_token` зі свіжої оцінки. Повний schema: `v4v cloud guide`. Строк оцінки — п'ять хвилин.
5. `v4v cloud get OPERATION` читає той самий запис спроби; віддалені запити обмежено одним на п'ять секунд. Помилка мережі означає невідомий результат запиту. Повторіть **ті самі аргументи й operation ID**, щоб відновити завдання.
6. Після завершення прочитайте поточну ревізію проєкту: `v4v cloud resolve OPERATION --revision N [--file-id FILE]`. Адаптер завантажує справжній файл, пробує його FFprobe і додає asset та посилання shot в одній ревізії. Коротший за монтаж відеофайл відхиляється; тривалість і trim змінюються лише явним монтажем.

При кількох результатах виберіть `file_id`. Повторний resolve вже прикріпленого результату не створює нової ревізії або генерації. Якщо монтаж змінився під час платного запиту, receipt завдання зберігається окремо; адаптер не перезаписує чужі зміни. Якщо змінено сам prompt або вибрано іншу спробу, resolve відхиляється.

`v4v cloud budget-get BUDGET` показує витрачені, зарезервовані й доступні кредити. `v4v cloud budget-close BUDGET` назавжди припиняє нові допуски: вже зарезервовані завдання можуть завершитися, а ті, що чекали в черзі без резерву, не почнуть списання. Закриття не є скасуванням уже відправленого запиту до провайдера.

## Budget and recovery contract

V4V enforces the ceiling in the same compare-and-swap account write as its existing credit reservation. Outstanding reservations plus settled spend cannot exceed the shared budget across processes. A fresh server quote binds the owner and exact input. The server re-estimates the prepared workflow; an amount above the per-attempt ceiling is rejected. A bounded attempt cannot top up above its reservation. The optional bounded path excludes token-priced chat; the older unbounded API retains its existing behavior.

Accepted idempotent retries work after a quote expires or a budget closes. A new paid attempt requires a new intentional operation, a current quote and available approved budget. Terminal model failure does not trigger model switching or automatic regeneration. An unknown submission also keeps a persistent claim on its shot, preventing a second local operation from buying a duplicate. Do not remove an unknown receipt to get around this check.

Local receipts live in `cloud/attempts/` and claims in `cloud/shots/` under the workspace. They contain the exact request and quote, never the API key or signed download URLs. Downloaded sources are retained in `cloud/results/`; project assets use their content hashes. Portable projects contain media and provenance, not Cloud credentials/quotes/receipt storage. A completed task's signed URLs are refreshed by reading that task, with no new generation charge.

A budgeted remote generation project represents one attempt. Once settled, new jobs cannot fall back to unbounded billing on that project. Reuse the generated file ID in a separately approved new generation. This does not affect ordinary pre-existing unbounded V4V UI/API projects.

If Cloud is unavailable, continue local edits and rendering of existing assets. Planned/failed shots stay visible as placeholders; import authorized local footage as an explicit fallback. No synthetic local placeholder is presented as a successful AI generation.

## MCP and package

The local server exposes `get_cloud_guide` / `v4v://cloud`, `list_cloud_models`, `get_cloud_balance`, `estimate_generation`, `create_generation_budget`, `get_generation_budget`, `close_generation_budget`, `generate_shot`, `get_shot_generation`, `list_shot_generations`, `retry_shot_submission` and `resolve_shot_generation`. `generate_shot` is explicitly marked paid/destructive. Refreshing a failed attempt updates only the matching unlocked local shot to `failed`.

Node consumers can import `V4VCloudClient`, `CloudAttempts` and schemas from `@v4v/open-video-kit/cloud`. Credentials are scoped to the configured API origin; redirects of authenticated requests are rejected. Result downloads send no Authorization, require public HTTPS with validated/pinned DNS, reject private/redirect targets and stop at 100 MiB. A constructor-only loopback option is for controlled local development/tests and is not available to tool input.

Tests use an owned HTTP fixture with real PNG/MP4 bytes, an actual FFprobe/renderer and MCP protocol. They exercise lost acknowledgements, exact retries, concurrent shot claims, timeline conflicts, failed tasks, poll limits, short footage and portable import. V4V separately tests the actual MongoDB credit ledger and OAuth scope gates with provider calls stubbed. These tests do not claim paid model quality or provider availability; no paid generation is performed by the test suite.

## Studio: ціна → бюджет → кадр

Запустіть `v4v studio` з налаштованим `V4V_API_KEY`. Панель **Generate** пропонує додати запланований shot, вибрати доступну image/video модель, зберегти промпт і отримати оцінку без списання. Поля моделі читаються з її чинної схеми: варіанти, числа, посилання, умовні поля та вкладений JSON. Медіапосилання — публічні URL або ID файлів V4V; локальний файл не завантажується в Cloud автоматично.

**Set credit ceiling** створює спільний бюджет без оплати. Лише кнопка **Generate · up to N credits** відправляє платний запит із показаною стелею конкретної спроби. Початковий intent зберігається перед HTTP-запитом. Після втрати відповіді або перезавантаження **Recover take** відновлює той самий запит і ключ; це може завершити початкове списання, а не створити новий дубль. Поновлення сторінки саме нічого не генерує. Баланс і бюджет перечитуються після зміни стану спроби.

Готовий результат додається окремою кнопкою **Use … in this scene**. Зберігаються тривалість, trim і поточний монтаж; зміни користувача під час запиту не замінюються мовчки. Невдала спроба потребує окремого свідомого повторного запуску. Закриття бюджету припиняє нові списання, але не скасовує вже допущене завдання.

Ключ лишається на сервері Studio. Браузерні операції захищені чинними перевірками session/Host/Origin. Повний intent і тимчасова оцінка для відновлення зберігаються локально в браузері та workspace, не в переносному проєкті. MCP може знайти поточні спроби через `list_shot_generations` і явно відновити їх через `retry_shot_submission`.

Перевірка 0.1.22: десять Cloud-тестів проходять локально, зокрема справжній Chromium-сценарій ціна → бюджет → втрачена відповідь → reload → відновлення без дубля → імпорт справжнього PNG → закриття бюджету. Некоректний JSON блокується до quote; session/Origin, hash і URL імпортованого asset перевіряються. Новий сценарій перевіряє прив'язку бюджету до вже збереженого проєкту й явну підготовку queued-сцени після підтвердженої невдачі без нового списання. Сервер моделі контрольований; платні провайдери не викликалися.

## V4V як хост спільного редактора

`EditorHost.cloudGeneration` приймає `{apiBase, ownerOnly?}`. Хост V4V використовує власну авторизовану сесію та `/api/video-editor/cloud`; браузеру не потрібен API key. `ownerOnly=true` залишає генерацію та приєднання результату власнику проєкту. Схема спроби підтримує ревізію 0, з якої починаються V4V-проєкти; локальний store перевіряє власну актуальну ревізію.

V4V надає однойменні п'ять shot-команд MCP. Його читання receipt не редагує montage: перед новою погодженою спробою користувач явно зберігає невдалу сцену. Панель вміє виконати цей крок за receipt з відповідним task ID. Генерація і відновлення невизначеного платного запиту потребують OAuth read/write/generate; приєднання — read/write. Завершені результати проходять перевірку фактичних байтів і потрапляють у той самий portable timeline. Фабричні ролі й локальне мовлення мають окремі адаптери та не вмикаються самим Cloud-хостом.
