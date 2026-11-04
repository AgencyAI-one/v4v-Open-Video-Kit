# Clip masks and layered parallax / Маски кліпів і паралакс

From 0.1.32, a visual or text clip may carry one `mask`. Existing clips without it keep their renderer path and appearance. `set_mask` promotes a project to timeline v2; `mask:null` clears it. Audio clips reject masks and locked layers reject changes. The same operation is used by Studio, V4V and MCP; ordinary CLI `edit` accepts it too.

```json
{"type":"set_mask","clipId":"your-clip","mask":{"shape":"rounded-rect","x":0.1,"y":0.1,"width":0.8,"height":0.8,"radius":0.15}}
```

The version is 1. Shapes: `circle`, `ellipse`, `rounded-rect`. Bounds default to the whole clip: x/y=0 and width/height=1. Coordinates are fractions of the clip box, not the canvas. Bounds must stay within that box, width/height ≥0.01. The rounded corner radius defaults to 0.15 of the shorter mask edge, range 0–0.5. A circle uses half the shorter edge as its radius and remains round on a rectangular clip. Unknown fields/versions/shapes fail validation.

Content is rendered with effects first, then the mask clips the result, then transitions composite layers. This prevents blur or pixelation leaking outside a mask. The mask rotates and scales with the animated clip, and is shared by native Canvas, HTML composition and raster proxies. It does not retime media or change sound. Split, trim, ripple edits, revision handling, Undo/Redo and portable ZIP preserve it. Masks have no feathering, inversion, path animation or tracking; those are separate capabilities.

In Design → Effects, select **Mask shape** and adjust its bounds or corner radius in percent. **Clear mask** restores the complete clip. Text inspection reports `TEXT_MASK_REVIEW`; automatic text/scene fit cannot promise that words fit inside a curved mask. Inspect actual frames.

Agents discover `get_creative_item(kind="effect", id="mask-circle" | "mask-ellipse" | "mask-rounded-rect")` or `get_motion_guide` / `v4v://motion-api`. The guide exposes the actual mask JSON Schema and a `recipes.parallax` operation list. Apply on an empty project with unlocked `visual` and `overlay` tracks; adapt IDs for an existing project. Reading a guide does not apply anything or spend credits.

The parallax recipe animates two layers' `x` at different rates for four seconds. Between 1 s and 3 s, the grid moves by 2% of canvas width and the foreground by 8%. The oversized background covers its edges throughout. This is editable 2D layer movement; it does not infer depth from a single photo. Both layers can be edited in Design → Animate using the existing position keyframes.

## Українською

Маска — збережена форма видимості кліпу: коло, еліпс або заокруглений прямокутник. Вона застосовується після ефектів, рухається й обертається разом із кліпом та переноситься через ZIP. У панелі Design → Effects виберіть форму, змініть межі у відсотках і перевірте кадри; **Clear mask** прибирає маску. Звук залишається тим самим. Криві маски можуть приховувати слова, тому автоматична перевірка тексту позначає потребу перегляду.

Для простого паралаксу розмістіть передній і задній плани на різних доріжках та задайте їм різне зміщення через ключові кадри позиції. Готові редаговані операції є у `get_motion_guide.recipes.parallax`. Рецепт не потребує генерації чи кредитів. Перевірте краї фону, кадри на початку/всередині/наприкінці та повний експорт.

Reproduce pixel/round-trip checks with `TEST_MASK_ARTIFACTS=NEW_DIRECTORY npx vitest run tests/clip-mask.test.ts` after building. The real encoded-video check is `node scripts/verify-masks.mjs NEW_DIRECTORY`.
