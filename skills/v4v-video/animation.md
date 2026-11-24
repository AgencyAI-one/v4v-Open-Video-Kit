# Animation and timing

Use `get_creative_item` with `kind: "block"` to look up a composition and its props. Pass the composition ID as `props.recipeId` to `plan_library_scene`. Its result uses a native `motion.blockId: "library"`. Apply the revisioned operations with the editor.

- Supply photo points and regions in original image coordinates from 0 to 1. A region is `[left, top, width, height]`. Put the image and its marks inside the same composition. Pan or scale the clip with ordinary keyframes and the marks follow it. The photo composition uses a gentle push-in with `editorial.camera.focal` and `zoom`. Set `hold: true` for a fixed picture.
- Give a mark, dimension, window or icon a local `at` in seconds, or give it a `wordIndex` with the plan's `voiceClipId`. The planner reads the retained source words and resolves them to scene seconds. Plan again if you retime narration.
- Keep headlines in the brand font. Use `editorial.words.stagger` between 0.08 and 0.12 seconds and `highlightWord` as a zero-based index. Use `kinetic-words` for a title over media or `transparent: true` to overlay the title.
- When available, apply `apply_editorial_animation` once to ordered clips on a single layer. The `premium` preset uses light joins and gentle scale on stills. The `lesson` preset alternates punch-ins and skips camera scenes. The `app` preset uses a short push-up. Dry-run first. Preserve deliberate holds, manual keyframes and established joins.
- Use genuine speech timestamps. For a take with a pronunciation spelling, `align_editor_narration` can map it back to the script with explicit aliases. Treat unmatched spans as review items.
- For compact captions, group at most three timed words. Break on punctuation, long phrases and new takes. Set `stylePreset: "caption-brand-pill"` when adding the cues to use the project’s brand accent.
- Pass explicit frame times to `preview_editor_project` when checking an appearance cue or the midpoint of a join. On Kit, omitting times makes a single sheet using the opening, scene samples and ending. Use the current connector schema for the available review formats.
