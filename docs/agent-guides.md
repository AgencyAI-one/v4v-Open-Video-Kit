# Versioned MCP guides / Версійовані MCP-довідки

From 0.1.31, local Kit and V4V expose the same shared guide content as both tools and resources. Discover the installed server rather than assuming that a hosted deployment already contains this version.

| Tool | Resource | Content |
| --- | --- | --- |
| `get_motion_guide` | `v4v://motion-api` | Schema version, engine version, actual motion/animation/effect/transition JSON Schemas, native and HTML examples, time/geometry units, prepare/renderAt/dispose lifecycle and renderer limits |
| `get_editor_troubleshooting` | `v4v://troubleshooting` | Recovery for actual revision, media, validation, runtime, render, font, text, audio, permission, capacity, Cloud and cancellation failures |
| `get_safe_area_guide` | `v4v://safe-areas` | Versioned destination guides and custom profile schema; these guides alone do not move content |

Call the tools with `{}`. Each JSON resource has the same content as its tool; `version` describes the guide contract and `engineVersion` identifies the installed engine. These read-only tools require only `v4v:read` in V4V OAuth. Reading a guide does not edit, retry, render or spend credits.

For an executable introduction, create an empty project, read its revision, then pass the motion guide's example `operations` to `edit_editor_project`. The two examples add native and HTML scenes to the standard `visual` track for seconds 0–4 and 4–8. Existing projects may use different track IDs or already contain these example clip IDs: adapt IDs and placement deliberately. Preview at seconds 1 and 5, inspect the actual frames, then review an export before accepting the motion. Writes require permission and the current revision. The native/HTML props are editable; no arbitrary script installation is supported.

On failure, use the actual code/message and current saved state. For a revision conflict, reload and preserve concurrent edits. A guide is not proof that a repair succeeded. Missing source files, wrong words, unreadable text and unintelligible speech need their corresponding checks and review. Do not restart an explicitly cancelled job or create a new paid attempt merely because a previous response was lost.

## Українською

Спочатку прочитайте `get_editor_guide`, а для motion-сцен — `get_motion_guide`. Він повертає чинні схеми, правила часу й координат та два приклади операцій, які можна виконати у порожньому проєкті. Локальний MCP і V4V використовують одну реалізацію довідки.

`get_editor_troubleshooting` допомагає вибрати наступну дію за фактичною помилкою. Він сам нічого не виправляє й не запускає. Після правки перевірте збережений таймлайн, реальні кадри й звук. Зміна ревізії вимагає повторного читання проєкту; права читача не дозволяють запис навіть тоді, коли операції взяті з прикладу.


From 0.1.32, `schemas.mask` describes portable circle/ellipse/rounded-rectangle clip masks. `recipes.parallax.operations` adds two native layers with unequal horizontal displacement to an empty project. Mask IDs are searchable under `kind=effect`; their mutation is `set_mask`, not `set_effects`. See [masks and parallax](clip-masks.md).
