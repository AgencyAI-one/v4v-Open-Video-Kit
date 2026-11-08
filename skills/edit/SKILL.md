---
name: edit
description: Make targeted non-destructive edits to an existing V4V or Open Video Kit timeline, including trims, captions, styles, audio and transitions. Use when the user wants to improve supplied footage or an existing project while preserving revision safety and unrelated work. Ukrainian and English.
license: Apache-2.0
metadata:
  languages: uk,en
---

Before a new production or substantial creative re-edit, follow [production clarification](../../docs/production-brief.md). Reuse the conversation and confirmed project choices; ask missing consequential questions together and wait for answers. A precise trim, text correction or settled export needs only its relevant details.

# Edit / Монтаж

## English

Read `get_editor_guide`, `get_editor_project` and source metadata before editing. Identify the exact requested change, relevant clip IDs and the current revision. A request to shorten a film does not authorize rewriting its claims, replacing its speaker or buying new footage.

1. Save an edit brief and the original revision. Inspect representative frames and listen to relevant source audio when that capability is available. Write an edit decision list with clip IDs, source in/out, new timeline placement and reason. Do not guess source duration from a thumbnail.
2. Use atomic operations for move/trim/split, clip content, captions, style, volume, effects or keyframes. Preserve omitted fields. Respect locked tracks and read-only access. On conflict, reload and reapply the intended operations to the new revision; never replace another user's work with a stale full timeline.
3. Source trim is in source seconds; duration is in timeline seconds; speed maps between them. Real word timings must follow trims and speed. For a word correction update the text and its genuine timings together, or deliberately remove stale timings. Retain motion source duration/time offset after a split.
4. Review through nine roles, scaled to the edit: producer records scope; researcher verifies source; writer checks changed words; director checks sequence; designer checks treatment; editor applies operations; technical reviewer checks timing/assets; critic checks clarity; release judge accepts or records limitations. Unaffected decisions may be marked unchanged, with a reason. No need to regenerate the whole film for a small correction.
5. Preview before/after at the changed boundaries, run `check_editor_project`, and inspect audible cuts/fades. Repair at most twice. If export was requested, create a frozen-revision job, monitor completion and return that file plus the current editable project. An older successful export remains an older revision.

Never automatically rerun paid transcription after a successful transcript, or buy a replacement for a failed shot. Reuse results and current authorization. Sharing and publication need their own user instruction.

## Українською

Прочитай проєкт, його ревізію та метадані джерел. Запиши конкретні потрібні зміни й монтажний лист: ID кліпів, source in/out, нове місце та причину. Працюй атомарними операціями; зберігай решту монтажу, заблоковані доріжки й права доступу. За конфлікту перечитай проєкт і повтори лише потрібні правки.

Trim вимірюється в секундах джерела, duration — у секундах таймлайна. Субтитри мають відповідати реальним таймінгам і швидкості. Не втрачай motion timeOffset після split. Дев'ять ролей проходять лише доречні для правки перевірки: обсяг, джерела, текст, послідовність, стиль, монтаж, технічна якість, ясність, приймання.

Перевір кадри до/після зміни, звук і технічний звіт. Виконай не більше двох циклів виправлень. Якщо потрібен експорт, дочекайся його завершення та вкажи фактичну ревізію. Не запускай повторно успішну платну транскрипцію й не публікуй результат без доручення.

### Measured pause review / Перевірка пауз

When shortening pauses is requested, use `propose_editor_silence_cuts` on the current saved audio/video clip. Read `applicable`, measured source intervals, proposed timeline `ranges`, warnings and affected clips. Listen to each interval; low amplitude does not prove absence of speech. Retain only reviewed ranges, then explicitly apply `remove_time_ranges` through `edit_editor_project` at the same revision. This ripples **all** tracks, rejects affected locked layers, preserves source speed/trim and word timestamps, and reports removed transitions. Review the resulting joins and caption wording; cuts do not automatically add fades. Almost entirely quiet sources return no applicable proposal. CLI: `v4v silence-cuts CLIP --project ID --revision N --json`. When the complete Kit package is available, read `docs/silence-cuts.md` for the full contract.

Для скорочення пауз спочатку виміряй фактичний звук через `propose_editor_silence_cuts`. Прослухай інтервали, перевір попередження та застосуй лише потрібні `ranges` на тій самій ревізії. Зсуваються всі доріжки; після монтажу перевір стики, субтитри й переходи. Не вигадуй паузи з тексту та не вважай тихі слова зайвими.

### Measured text review

Discover `get_safe_area_guide` / `v4v://safe-areas` and save a versioned profile with `set_safe_area_profile` at the current revision. Use the project specification profile only for its documented reference canvas; define a named custom destination when appropriate. Changing format requires checking `SAFE_AREA_ASPECT`. Guides never move clips. When text-layout capability is available, run `inspect_editor_text` with the current saved revision after text changes. Review actual glyph bounds, box overflow, simultaneous text overlap, scaled size and the selected editorial safe margins. These are sampled native/motion Canvas glyphs and HTML DOM line boxes; inspect the reported measurement method. Media text, scene contrast, rotated clipping, transitions and platform overlays need actual frame review. For static text, `propose_editor_text_fit` returns a dry-run; inspect its operations before applying them through `edit_editor_project` at the same revision. Never shrink below the selected readability floor or change wording/timing silently. Transparent/media backdrops and audio-reactive motion still need real frame review.

For a motion/HTML scene, `propose_editor_scene_layout` measures a candidate against the saved profile without writing. Apply its `set_scene_layout` operations only when `applicable` is true; then inspect the whole timeline and actual frames. The explicit `motion.layout` preserves wording, media and timing, keeps the readability floor and travels in ZIP. Changing the guide later does not refit existing content. `layout: null` restores the original composition. Moving/rotated scenes or text that cannot fit at the floor require an explicit edit.

Для motion/HTML-сцен запропонуй компонування через `propose_editor_scene_layout`. Перевір `applicable` і звіт; після застосування перевір весь таймлайн та кадри. Профіль задає лише рамку перевірки, а явне `motion.layout` змінює композицію. Автоматично не скорочуй текст і не зменшуй його нижче порога читабельності.

## Measured music ducking

For music under voice, call propose_editor_audio_ducking with selected voice_clip_ids and music_clip_ids at the saved revision. It measures actual mixed stems and the proposed music, returning before/after RMS margins, targetMet, warnings and set_audio_envelope operations without writing or spending credits. Listen before explicitly applying at the same revision. This replaces selected music automation rather than compounding attenuation; base gain/fades remain. Recalculate after changing voice timing, gain, sources or music placement. Relative RMS and amplitude activity do not prove intelligibility. CLI: `v4v duck-music --file request.json --project ID --revision N --json`, where the file contains `voiceClipIds`, `musicClipIds` and optional `options`. In Studio use Audio → Music under voice → Propose music ducking → review → Apply music ducking. Undo or clear selected music automation to reverse it.

Для балансу голосу й музики виміряй обидві групи кліпів через `propose_editor_audio_ducking`. Перевір фактичну різницю рівнів до/після, `targetMet` і попередження, прослухай та застосуй повернену криву лише на поточній ревізії. Повторне вимірювання замінює попередню криву; після зміни часу чи гучності голосу виміряй знову. RMS не засвідчує розбірливість слів.

For collage, continuous-camera, painted characters, motion design and launch treatments, read `docs/reviewed-libraries.md` and MCP `get_reviewed_library_guide` (CLI `libraries guide`). Use `plan_library_scene` with owned media and apply the returned revisioned operations. The 456 reference entries are metadata, not executable installed templates. Never run upstream scripts or import restricted source/assets. Inspect real frames.

Montage quality: read `docs/montage-quality.md` and `get_montage_quality_guide`. Plan real word beats, detect/rectify UI geometry without guessing coordinates, inspect one 8–12-frame contact sheet, and compare final narration with owned ASR evidence. Keep generated speech intact, preserve confirmed languages and dated facts, and report missing visual/audio evidence honestly.
