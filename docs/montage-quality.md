# Montage quality: evidence, timing and taste

Read `get_montage_quality_guide` (MCP) or `v4v montage guide --json` before a creative montage. The shared rules live in `packages/core/montage-taste.ts` and are included in the local agent's instructions. References depend on the task: a previous V4V AI-editor advertisement can be a baseline, but is not automatically an approved golden example. Existing-recording treatments remain hypotheses until reviewed on real recordings.

Use the tools with the current `project_id` and `revision`:

- `plan_montage_beats`: `voiceClipId`, optionally genuine source-time `words`. Uses the clip's stored word timings otherwise. Produces frame-aligned visual beats at 1.5–2.5 seconds without cutting or accelerating speech. The model chooses the picture on each beat.
- `plan_compact_captions`: `source_clip_id`, optional genuine source-time `words`, `max_words` 1–3. Apply the resulting cues with the normal caption operations and one style. This plan does not alter the source.
- `analyze_ui_regions`: `asset_id` of an owned still image. Returns measured region IDs, confidence, a pixel fingerprint and an annotated preview. Geometry cannot identify semantic UI content reliably; inspect the image.
- `rectify_ui_region`: the same `asset_id`, `fingerprint`, and `region_id` from analysis. Removes perspective using the detected corners and an inner inset. Creates a new image at the current revision; preserves the source and timeline. Review the crop before placement. Rejects stale fingerprints and arbitrary coordinates. Images are limited to 16 megapixels and output to 2048 pixels per side.
- `detect_media_scenes`: `asset_id`, `source_start`, `duration` up to 600 seconds. Measures visual shot changes with local FFmpeg; returns source-time cuts, never semantic chapters or automatic edits.
- `compare_narration_transcript`: `audio_asset_id`, completed local `speech_run_id`, `script`, optional `names` (`written`, `spoken`, `confirmed`). Verifies the owned transcript/source/revision and compares actual words. Missing or changed words need review/repair. ASR does not prove pronunciation stress or naturalness: listen to the final audio.
- `preview_editor_project`: 8–12 frame `times` and `contact_sheet: true` returns one contact sheet for one visual review. Include the opening, changed sections and ending. Review the explicit questions in the guide. A contact sheet cannot establish audio quality or motion continuity.

CLI equivalents: `montage beats --project ID --revision N --file beats.json`, `montage ui --asset-id ID`, `montage rectify --file region.json` (`assetId`, `fingerprint`, `regionId`), `montage scenes --file window.json` (`assetId`, `sourceStart`, `duration`), `montage compare-voice --file comparison.json` (`script`, `transcript`, `names`). All except `guide` need `--project` and `--revision`. CLI comparison explicitly labels a caller-supplied transcript as unverified; use MCP with a completed speech run for provenance.

Generated narration stays one intact take at speed 1. Write the script to fit the duration; ask about unfamiliar names before recording. Do not fix generated narration by swallowing words or speeding it up. Existing recordings may be cleaned only within the user's request. Paid transcription, regeneration and a separate reviewer follow the connected service's normal quote and authorization flow, without automatic paid retries.

Before delivery review real frames, dated factual sources and the final speech. Match the confirmed output languages, preserve clean UI without outlines, and deliver one chosen final video. Local normalized export targets −14 LUFS and validates the encoded file at ±1 LUFS and true peak ≤−1.5 dBTP; pre-encode headroom is −2 dBTP. Browser audio measurements must be reported separately and may not claim a verified encoded true peak without a meter.

## Product, app and lesson pass

`apply_editorial_animation` plans or applies one native pass at the saved revision. Choose `preset: premium|lesson|app`, up to 50 clip IDs on one visual layer and optional `holdImageIds`. The pass preserves existing scale curves and joins. The CLI equivalent is `montage animate --project ID --revision N --file pass.json --apply`.

`align_editor_narration` maps script spans and written-to-spoken aliases onto saved source words. It supports plain Ukrainian and English cardinal phrases through 999. Review unmatched spans and supply a pronunciation alias for other forms. Use `append_editor_audio.take_options` for explicit edge-silence analysis and a 0.5-second opening offset. The default gap in take mode is 0.45 seconds. The usual intact append remains available.

Use `audioSettings.voiceMastering.trackId` for a selected audible narration track in local server export. It normalizes the voice stem to −14.2 LUFS with true-peak headroom before mixdown. `add_library_music` accepts `loopToFit` and `crossfadeSeconds` for a music bed that ends with the film. Listen through the seams and check the relative voice and music levels.

Omit `times` from the local `preview_editor_project` call for one contact sheet with the opening, sampled scene midpoints and ending. Supply twelve or fewer exact timestamps for a targeted review.
