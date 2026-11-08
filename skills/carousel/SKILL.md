---
name: carousel
description: Build a coherent sequence of editable carousel slides or short animated panels with Open Video Kit and V4V. Use for a multi-slide story with one idea per slide, consistent brand rules and exported images or videos. Ukrainian and English.
license: Apache-2.0
metadata:
  languages: uk,en
---

Before a new production or substantial creative re-edit, follow [production clarification](../../docs/production-brief.md). Reuse the conversation and confirmed project choices; ask missing consequential questions together and wait for answers. A precise trim, text correction or settled export needs only its relevant details.

# Carousel / Карусель

## English

1. Record audience, one overall takeaway, slide count, language, aspect and destination. Default to 4:5 or 1:1 only when the destination supports it and the user left format open. State the chosen dimensions; do not crop a vertical video and call it a designed carousel.
2. Write an outline with a clear first slide, one useful idea per middle slide and a closing action. Confirm source-backed claims in `facts.json`. Avoid repeating the same headline on every slide or splitting a sentence merely to increase slide count.
3. Create an editable timeline with one scene per slide and a consistent installed style. Use explicit slide names and boundaries in `storyboard.json`; avoid transitions for static exports. Set still scenes to fully visible states at their sample times. For animated panels use deliberate entry/hold/exit and export one project per panel, preserving shared tokens.
4. Preview each slide at its intended still time. Local `v4v snapshot --project ID --revision N --output DIR --times ... --json` produces PNG frames and a contact sheet; split requests when the host limits frame count. MCP preview may return review JPEGs rather than publication PNGs: verify the actual output and use the local snapshot exporter for original PNG delivery. Do not relabel JPEG bytes as PNG.
5. Apply the nine roles: producer, researcher, writer, director, designer, editor, technical reviewer, creative critic and release judge. Check continuity, reading order, text fit, safe areas, glyphs and source attribution. Inspect every slide, not only the cover. Allow at most two repair cycles.
6. Deliver correctly numbered files, the editable project, cover/contact sheet and review report. Animated panels additionally need completed MP4/WebM jobs and real timing/audio checks. Keep content language consistent and accessible. Do not upload the carousel to social accounts without an instruction to publish.

## Українською

Зафіксуй аудиторію, головну думку, кількість слайдів, мову та формат. Побудуй послідовність: зрозуміла обкладинка, одна корисна думка на кожному середньому слайді та завершальна дія. Зв'яжи твердження з джерелами; не додавай слайди лише заради кількості.

Створи редагований таймлайн зі спільними токенами й окремою сценою на слайд. Для статичних кадрів вибирай час, коли текст уже повністю видимий; переходи не потрібні. Експортуй PNG через локальний `v4v snapshot`. MCP-прев'ю може бути JPEG: не перейменовуй формат і не видавай його за PNG. Для анімованих панелей створи окремі проєкти зі спільним стилем та дочекайся завершення експорту.

Пройди дев'ять ролей і переглянь кожен слайд: порядок читання, текст, джерела, safe areas, українські символи та єдність стилю. Максимум два цикли виправлень. Видай пронумеровані файли, редагований проєкт, контактний аркуш і звіт. Публікація в соцмережі потребує окремого доручення.
