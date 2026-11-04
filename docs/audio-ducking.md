# Measured music automation / Приглушення музики під голос

From 0.1.30, Studio, CLI, local MCP and V4V use the same actual-source measurement and portable audio automation. No provider, transcription or credits are required.

## Review and apply

1. Save the project and read its current revision. Select actual audible voice clips and separate music clips; one source file may legitimately be used by several clips.
2. Studio: Audio → **Music under voice** → select Voice clips / Music clips → **Propose music ducking**. CLI: `v4v duck-music --file request.json --project ID --revision N --json`. The JSON file contains `voiceClipIds`, `musicClipIds`, optional `options`. MCP: `propose_editor_audio_ducking` takes `project_id`, `revision`, `voice_clip_ids`, `music_clip_ids`, optional `options`.
3. Review measured voice/music RMS margins before and after, `targetMet`, phrase intervals, attenuation caps and warnings. The proposed music is actually remixed and measured. No project edit occurs at this step.
4. Listen and explicitly apply `operations` through `edit_editor_project` at the same revision, or click **Apply music ducking**. Undo/Redo and **Clear selected music automation** are available in Studio. Read-only V4V collaborators can request measurements but cannot save edits.
5. Review the full exported mix. Recalculate after changing voice timing, volume, sources or music placement. Saved curves follow their music clip; they do not continuously analyze unrelated clips during playback.

RMS level differences and amplitude activity **do not certify speech intelligibility**. Music containing vocals, noise, whispers, room tone and short consonants need listening. The default detection threshold is adjustable; silence or only activity shorter than 60 ms rejects the proposal instead of inventing speech.

## Options and limits

| Option | Default | Range / meaning |
| --- | --- | --- |
| `targetMarginDb` | 12 | Voice above music, 3–30 dB |
| `thresholdDbfs` | −40 | Voice RMS threshold, −70…−20 dBFS; peak guard +6 dB |
| `minimumReductionDb` | 0 | 0–24 dB, no greater than maximum |
| `maximumReductionDb` | 30 | 3–48 dB; unmet target is reported |
| `attack` | 0.12 s | Lower music before voice, 0.02–1 s |
| `hold` | 0.20 s | Maintain reduction after voice, 0–2 s |
| `release` | 0.30 s | Return to base volume, 0.04–2 s |

Select up to 500 voice clips and 20 music clips; unique, disjoint IDs. The mixer permits at most 64 source clips intersecting each 30-second processing window. At most 400 merged phrases and 2,000 automation knots per clip. The source must contain its declared trim/speed range. Muted/hidden/zero-volume sources and locked target music are rejected. Two analyses per runtime, three-minute timeout and cancellation. V4V also checks project/media access before and after, limits each source to 100 MiB and all sources to 512 MiB, and applies a per-user rate limit. Reports expose source hashes, not private paths.

The analyzer mixes voice at its current trims/speed/gain/fades and existing voice automation. It resets existing **selected music** automation to measure the baseline, computes reductions by phrase, then measures the actual proposed music. Repeating an unchanged proposal returns no operations; attenuation never accumulates by repeated calculation. Manual music automation is replaced only by explicit application. Base volume and fades are retained.

## Portable timeline and renderer

`set_audio_envelope` stores optional v2 clip data: `audioEnvelope = { version: 1, sourceDuration, timeOffset, purpose, points: [{ time, gain }] }`. Here `sourceDuration` is the original **clip timeline duration**, not media duration. Times are clip-local seconds, gain is linear 0–1; points cover 0 through `sourceDuration`. `null` removes the curve. The same envelope multiplies existing gain/fades in Web Audio and sample-by-sample FFmpeg mixing. Visual opacity is unaffected.

Split, trim and synchronized ripple cuts preserve the original curve and adjust its time offset. Extending beyond its stored range requires clearing or recalculating automation. Moving a music clip moves its curve. The field survives `.v4v.zip` export/import; pre-existing projects without this optional field retain their old audio behavior. A renderer older than 0.1.30 does not implement this new audio feature.

## Українською

У панелі Audio виберіть кліпи голосу й музики та натисніть **Propose music ducking**. Редактор виміряє звук з урахуванням обрізання, швидкості, гучності й fades. Він покаже фактичний баланс до та після запропонованого приглушення. Якщо граничного зниження недостатньо, з’явиться попередження.

Прослухайте й застосуйте результат кнопкою **Apply music ducking**. Музика слабшатиме перед голосом і відновлюватиметься в паузах. Зміна зберігається у проєкті, підтримує Undo/Redo й переноситься в ZIP. Після перестановки голосових кліпів або зміни їхньої гучності повторіть вимірювання. Це перевірка рівнів, а не автоматичний висновок про розбірливість слів.
