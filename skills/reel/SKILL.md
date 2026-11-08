---
name: reel
description: Produce a focused short vertical reel in Ukrainian or English with Open Video Kit or V4V. Use for a hook, concise evidence, readable captions and one closing action, with an editable timeline and verified export.
license: Apache-2.0
metadata:
  languages: uk,en
---

Before a new production or substantial creative re-edit, follow [production clarification](../../docs/production-brief.md). Reuse the conversation and confirmed project choices; ask missing consequential questions together and wait for answers. A precise trim, text correction or settled export needs only its relevant details.

# Reel / Короткий ролик

Read the editor guide and installed capabilities. This workflow makes a concise film, not an automatic purchase of voice, music or footage.

## English

1. Record the intended viewer, one takeaway, target duration and source materials. Use 9:16 unless the user specifies otherwise; preserve supplied speech when it carries the story. The opening should communicate the subject immediately, without unsupported promises.
2. Build a three-part outline: a concrete opening, a demonstration or evidence, and one useful next step. Let actual content determine scene lengths. Do not fill every beat with a transition or decoration.
3. Prepare `brief.json`, `facts.json`, `script.md` and `storyboard.json`. Review them through producer, researcher, writer, director and designer roles before editing. All claims require supplied or captured sources; commentary is labelled as opinion.
4. Create an editable project using `v4v init my-reel --language en --json` or MCP project/edit tools. Start empty and add the user’s own content; demonstration templates are opt-in learning material. Apply one installed style; use trims, intentional punch-ins and a restrained transition vocabulary. Keep essential text and faces inside the chosen safe-area profile.
   Show what is said at each meaningful keyword. For a product reel, zoom into the real UI instead of holding an unreadable full screenshot. Use a centred word reveal over dimmed source media for the hook, a lifted screen detail or target-camera move for evidence, a full-colour statement for a supplied slogan/number, and a tags/logo/button ending for the action. Carry the brand's actual colour and permitted font through the sequence. [Product scene controls and keyword builder](../../docs/product-scenes.md).
5. For speech, import genuine word timings or sentence-level SRT. Preview at an active word and at scene cuts. Keep typography readable at phone size; never manufacture timestamps to imitate karaoke. Discover local/cloud speech capabilities before choosing a provider. Local `get_speech_guide` describes optional voice synthesis, source transcription, durable polling and revision-safe caption application. Check the returned warnings and compare the transcript with the script; recognition is not proof of correct pronunciation. Spending requires existing explicit authorization; a failed paid job is not automatically retried.
   With word-level timings, select keyword indices and use `build_keyword_scenes` to place editable scenes on the spoken beats. Aim for a visible change every 1–1.5 seconds in a fast promotional cut, then adjust for comprehension; do not cut every word mechanically or hold each sentence by default. The builder accounts for narration trim/speed and reports long holds. Sentence-level SRT alone is insufficient for exact keyword cuts.
6. Technical reviewer checks assets, timing, levels and export properties. Creative critic checks clarity, rhythm, readability and whether the closing action follows from the story. Release judge records both reports, allowing at most two repair cycles. Preserve unresolved issues instead of declaring a perfect score.
7. Export MP4/WebM as requested, monitor the persistent job, and deliver the file, editable project, cover and quality report. State when audio or motion has not actually been reviewed. Posting is a separate authorized action.

## Українською

Сформулюй одну думку для конкретного глядача. За відсутності іншого формату починай із 9:16. Побудуй короткий вступ, доказ або демонстрацію та одну завершальну дію. Не замінюй зміст безперервними ефектами.

Створи brief, перевірені факти, сценарій і монтажний лист. Пройди ролі продюсера, дослідника, сценариста, режисера й дизайнера; після монтажу — технічного рев'юера, критика та відповідального за випуск. Локальний старт: `v4v init my-reel --language uk --json`. Наповни порожній таймлайн власними сценами; демонстраційні приклади додавай лише на окреме прохання.

Зберігай реальні слова й таймінги озвучки, перевір читабельність на телефоні та безпечні зони. Виконай максимум два цикли виправлень. Видай перевірений файл, редагований проєкт, обкладинку й звіт. Не називай неперевірені звук або рух перевіреними; не запускай платні генерації без чинного бюджету й не публікуй ролик без доручення.

Показуй сказане на змістовних ключових словах: збільшуй реальний UI, рухай камеру до потрібної точки, розміщуй великий центрований хук поверх затемненого власного кадру. Використовуй колір і дозволений шрифт бренду, кольорові слогани та фінал із логотипом і дією. `build_keyword_scenes` ставить сцени за справжніми мітками слів з урахуванням trim/speed. Орієнтир швидкого проморолика — зміна кожні 1–1,5 с; залишай достатньо часу для читання UI. Речення з SRT не перетворюються автоматично на точні мітки слів. [Практичний посібник](../../docs/product-scenes.md).

## Voice/music balance

When voice and music share the timeline, discover `propose_editor_audio_ducking`, select their actual clip IDs and measure at the current revision. Review the measured before/after margins and warnings, listen, then explicitly apply the returned operations. Do not substitute a fixed music volume for a measured balance check. Recalculate after voice timing/level changes. RMS is not a pronunciation or intelligibility review.
