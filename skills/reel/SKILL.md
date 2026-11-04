---
name: reel
description: Produce a focused short vertical reel in Ukrainian or English with Open Video Kit or V4V. Use for a hook, concise evidence, readable captions and one closing action, with an editable timeline and verified export.
license: Apache-2.0
metadata:
  languages: uk,en
---

# Reel / Короткий ролик

Read the editor guide and installed capabilities. This workflow makes a concise film, not an automatic purchase of voice, music or footage.

## English

1. Record the intended viewer, one takeaway, target duration and source materials. Use 9:16 unless the user specifies otherwise; preserve supplied speech when it carries the story. The opening should communicate the subject immediately, without unsupported promises.
2. Build a three-part outline: a concrete opening, a demonstration or evidence, and one useful next step. Let actual content determine scene lengths. Do not fill every beat with a transition or decoration.
3. Prepare `brief.json`, `facts.json`, `script.md` and `storyboard.json`. Review them through producer, researcher, writer, director and designer roles before editing. All claims require supplied or captured sources; commentary is labelled as opinion.
4. Create an editable project using `v4v init my-reel --language en --json` or MCP project/edit tools. Start empty and add the user’s own content; demonstration templates are opt-in learning material. Apply one installed style; use trims, intentional punch-ins and a restrained transition vocabulary. Keep essential text and faces inside the chosen safe-area profile.
5. For speech, import genuine word timings or sentence-level SRT. Preview at an active word and at scene cuts. Keep typography readable at phone size; never manufacture timestamps to imitate karaoke. Discover local/cloud speech capabilities before choosing a provider. Local `get_speech_guide` describes optional voice synthesis, source transcription, durable polling and revision-safe caption application. Check the returned warnings and compare the transcript with the script; recognition is not proof of correct pronunciation. Spending requires existing explicit authorization; a failed paid job is not automatically retried.
6. Technical reviewer checks assets, timing, levels and export properties. Creative critic checks clarity, rhythm, readability and whether the closing action follows from the story. Release judge records both reports, allowing at most two repair cycles. Preserve unresolved issues instead of declaring a perfect score.
7. Export MP4/WebM as requested, monitor the persistent job, and deliver the file, editable project, cover and quality report. State when audio or motion has not actually been reviewed. Posting is a separate authorized action.

## Українською

Сформулюй одну думку для конкретного глядача. За відсутності іншого формату починай із 9:16. Побудуй короткий вступ, доказ або демонстрацію та одну завершальну дію. Не замінюй зміст безперервними ефектами.

Створи brief, перевірені факти, сценарій і монтажний лист. Пройди ролі продюсера, дослідника, сценариста, режисера й дизайнера; після монтажу — технічного рев'юера, критика та відповідального за випуск. Локальний старт: `v4v init my-reel --language uk --json`. Наповни порожній таймлайн власними сценами; демонстраційні приклади додавай лише на окреме прохання.

Зберігай реальні слова й таймінги озвучки, перевір читабельність на телефоні та безпечні зони. Виконай максимум два цикли виправлень. Видай перевірений файл, редагований проєкт, обкладинку й звіт. Не називай неперевірені звук або рух перевіреними; не запускай платні генерації без чинного бюджету й не публікуй ролик без доручення.

## Voice/music balance

When voice and music share the timeline, discover `propose_editor_audio_ducking`, select their actual clip IDs and measure at the current revision. Review the measured before/after margins and warnings, listen, then explicitly apply the returned operations. Do not substitute a fixed music volume for a measured balance check. Recalculate after voice timing/level changes. RMS is not a pronunciation or intelligibility review.
