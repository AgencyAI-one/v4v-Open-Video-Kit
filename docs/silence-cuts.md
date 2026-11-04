# Measured pause review / Перевірка пауз

Available from 0.1.29 in local Studio, CLI, local MCP and the V4V adapter. This is a read-only proposal followed by an explicit, undoable edit. No model or paid transcription is called.

## Workflow

1. Save/read the current project revision and select a real audio/video clip.
2. Studio: Audio → **Propose quiet cuts**. CLI: `v4v silence-cuts CLIP --project ID --revision N --json`. MCP: `propose_editor_silence_cuts` with `project_id`, `revision`, `clip_id` and optional `options`.
3. Review each interval on the original timeline and listen. Low amplitude is not proof of missing speech; whispered words, breaths and deliberate pauses can matter. Select the useful intervals in Studio, or retain a reviewed subset of `ranges` in the returned operation.
4. Apply through `edit_editor_project` at the same revision, or the Studio **Apply … cuts to all layers** button. The `remove_time_ranges` operation closes the gaps on **every track**, including music, B-roll and subtitles. Affected locked layers reject the whole operation.
5. Listen at every new join, inspect surrounding frames and captions, undo if necessary, and export a new saved revision. A stale proposal must be remeasured after conflicting edits.

Options (timeline seconds): `minimumSilence` 0.2–10 (default 0.5), `padding` 0.04–1 on **each** side (default 0.12). `thresholdDbfs` −70 to −20 (default −40) is the source RMS threshold, with a peak guard 6 dB above it. The detector does not infer speech boundaries from text or subtitles.

## Measurement and editing contract

- Decode only the selected source trim, preserving one to eight channels at 16 kHz. Measure 20 ms windows; a quiet window must satisfy both maximum per-channel RMS and the peak guard. Opposite-phase stereo cannot cancel into a false quiet interval. This is band-limited amplitude analysis, not voice recognition or a hearing test.
- Source intervals are relative to `trimStart`. They map to timeline seconds through `speed`, retain padding and round **inward** to project frames. Almost entirely quiet clips produce no applicable operation.
- The report records source SHA-256, timeline hash, revision, channel count, RMS/peak values, exact proposed intervals, removed duration, affected clips and removed transitions. Measurement alone never changes project files or credits.
- Ripple slicing preserves source trims/speed, motion time offsets, geometry animation offsets and genuine word timestamps. Text assembled from the word timestamps is sliced with those words. Manually changed caption text is retained with a review warning.
- Existing fades stay on surviving outer edges, clamped to the retained fragment. New internal cut edges have no fade. A cut intersecting a fade needs explicit audio/picture review. Transitions intersecting a cut or lacking handles are removed and listed. No crossfade is silently invented at a join.
- Ordered non-overlapping frame-aligned intervals only; up to 200 cuts. Operations that leave a fragment shorter than 40 ms, exceed clip-count limits or erase the entire project fail atomically. A source ending before its clip is rejected.
- Source decoding has a two-minute timeout, two concurrent analyses per runtime, bounded diagnostics and cancellation. V4V additionally checks project/source ACL before and after analysis, limits source reads to 100 MiB and applies per-user rate limits. No source paths or storage URLs appear in the report.
- Timeline/ZIP needs no new clip field: `remove_time_ranges` produces ordinary clips compatible with the existing renderer. Existing projects retain their previous rendering until the operation is explicitly applied.

## Українською

Збережіть проєкт і виберіть кліп із голосом. На панелі Audio натисніть **Propose quiet cuts**. Редактор вимірює звук і пропонує тихі інтервали із запасом на краях. Перейдіть до кожного інтервалу кнопкою **Review at …**, прослухайте його та залиште позначеними лише потрібні вирізання.

Кнопка **Apply … cuts to all layers** закриває ці проміжки на всіх доріжках однією операцією. Субтитри, відео й голос зсуваються разом. Заблокована зачеплена доріжка зупиняє операцію. Після застосування прослухайте стики, перевірте субтитри та переходи; за потреби скористайтеся Undo. Тихий звук не означає, що фрагмент зайвий.

Агенти використовують `propose_editor_silence_cuts`, перевіряють `applicable`, інтервали та попередження, потім явно застосовують повернену операцію через `edit_editor_project` з тією самою ревізією. Не вигадуйте паузи з тексту або тривалості кліпу. Цей інструмент не реалізує приглушення музики під голос; це окрема аудіофункція.
