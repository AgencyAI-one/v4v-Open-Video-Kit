# Файл із чату → Open Video Kit MCP

Доступно у віддаленому Kit від 0.3.2. Локальний stdio-сервер продовжує працювати з файлами на своєму комп’ютері; HTTP-завантаження надає remote gateway.

1. Створіть або виберіть проєкт. Викличте `create_upload_link({project_id, filename, size_bytes, sha256?})`. Ліміт — **1 073 741 824 байти (1 ГіБ)**; більші файли відхиляються до передавання. SHA-256 необов’язковий; коли переданий, сервер перевіряє точну відповідність.
2. Відповідь містить `upload_id`, `upload_request`, `status_request`, `complete_request`, `upload_url`. Посилання діє **60 хвилин**, дозволяє один файл і не містить головного MCP-ключа чи пароля Studio.
3. Виконайте `HEAD` із `x-upload-token`, прочитайте `Upload-Offset`. Передавайте оригінальні байти через `PATCH` по **8 МіБ**, задаючи `Content-Type: application/octet-stream` та поточний `Upload-Offset`. Скрипт у середовищі агента виконує весь цикл. Не передавайте base64 через модель і не робіть MCP-виклик для кожного шматка.
4. Після останнього шматка виконайте `POST` на `complete_request.url`, потім `get_upload({upload_id})`. Отримаєте `asset_id`, перевірені тип/тривалість/розмір/хеш і ревізію. Файл уже прикріплений до проєкту: використайте його ID у кліпі, не викликайте імпорт шляху повторно. Перед монтажною зміною перечитайте актуальну ревізію.
5. Після обриву або невідомого результату `PATCH` знову виконайте `HEAD` і продовжте з підтвердженої позиції. Повторний `POST /complete` повертає той самий матеріал. `cancel_upload` видаляє незавершене передавання. Завершене медіа не видаляється скасуванням.

Приклад Python: збережіть об’єкт відповіді `create_upload_link` у приватний `upload.json` і вкажіть фактичний шлях до файла. Не друкуйте токен або байти файла в чат. Після обриву скрипт можна запустити знову з тим самим оригіналом; строк дії не подовжується.

```python
import json, os, sys, urllib.request
slot = json.load(open(sys.argv[1]))
source = sys.argv[2]
assert os.path.getsize(source) == slot["size_bytes"]
base = slot["upload_request"]["url"]
headers = slot["status_request"]["headers"]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None
http = urllib.request.build_opener(NoRedirect)
with http.open(urllib.request.Request(base, headers=headers, method="HEAD"), timeout=180) as r:
    offset = int(r.headers["Upload-Offset"])
with open(source, "rb") as f:
    f.seek(offset)
    while data := f.read(slot["chunk_bytes"]):
        h = {**headers, "Content-Type": "application/octet-stream", "Upload-Offset": str(offset)}
        with http.open(urllib.request.Request(base, data=data, headers=h, method="PATCH"), timeout=180) as r:
            offset = json.load(r)["uploaded_bytes"]
with http.open(urllib.request.Request(slot["complete_request"]["url"], data=b"", headers=headers, method="POST"), timeout=180) as r:
    result = json.load(r)
print(json.dumps({"project_id": result["project_id"], "asset_id": result["asset_id"], "revision": result["revision"]}))
```

Якщо Claude повідомляє `host_not_allowed`, попросіть дозволити домен Kit у мережевих налаштуваннях або відкрийте `upload_url`. MCP-конектор не гарантує, що конкретний клієнт може прочитати байти вкладення. Посилання відкриває окрему сторінку з вибором файла, прогресом і продовженням передавання; вхід до Studio для неї не потрібний.

Частини пишуться на диск, копіювання та SHA-256 виконуються потоково. Сервер не накопичує 1 ГіБ у Buffer. Одночасно приймаються/перевіряються два файли, відкритих слотів — до восьми. Слоти прив’язані до MCP-доступу; відкликання OAuth grant або зміна постійного MCP-ключа припиняє передавання. Тимчасові файли й хеші scoped-токенів лежать **поза** монтажним workspace, поруч із приватним OAuth state. Захист `Path is outside the project root` залишається чинним.

Проксі має пропускати `HEAD`, `PATCH`, `POST`, `x-upload-token`, `Upload-Offset` і тіла 8 МіБ. JSON-ліміт MCP залишається 8 МіБ. Передавання не витрачає кредити генерації та не змінює таймлайн; після нього агент додає кліпи окремою revision-checked операцією. Ліміт прямого старого Studio multipart upload залишається 100 МіБ; для великих файлів використовуйте це MCP-посилання.

Перевірки: справжній 1-ГіБ MP4 через HTTP і точний SHA-256 після імпорту; відновлення після перезапуску; повторне завершення без дубліката; ручні правки таймлайна під час передавання; неправильні offset/розмір/хеш/Origin/токен; браузерне завантаження без пароля Studio. Фактичне підключення й доступ до вкладень у конкретному акаунті Claude перевіряє його власник.
