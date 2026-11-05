# Product scenes, brand fonts and keyword cuts

These are editable bundled scenes under **Design → Scenes → More animated layouts**. Import your own images/video in Media, choose a scene, enter your content and attach its media. Edit the same fields in Scene content after adding it. Preview actual frames and run the text/layout check before exporting.

| Scene ID | `blockId` | Main controls |
| --- | --- | --- |
| `hf-screen-focus` | `product` | `cropX`, `cropY`, `cropWidth`, `cropHeight` select a region in the source image. `highlightX/Y/Width/Height` select the outline **within that crop**. All coordinates are 0–1. `dim` controls the full-screen dimming. |
| `hf-image-camera` | `product` | `fromX/Y` → `targetX/Y`, `fromZoom` → `zoom`, `moveSeconds`. Points are relative to the source image. The pin marks the destination. |
| `hf-media-hook` | `title` | `title`, `subtitle`, `label`, `dim`. Optional `wordTimes` supplies one increasing local reveal time per title word; otherwise the reveal is a visual entrance, not claimed speech synchronization. |
| `hf-color-card` | `title` | `title` for a slogan or supplied number, plus `subtitle` and `label`. Uses the brand accent as the full-frame background. |
| `hf-brand-outro` | `end-card` | `items` for up to six tags, `cta` for button text, `title`, `subtitle`, `glow`. Attach the logo as scene media, or set `brand.logoAssetId`. |

The three earlier HyperFrames scenes also remain installed. Their headings are now larger and centred. Text minimums use output pixels per 1080-pixel short edge: 28 at 1080, 14 at 540. Explicit scene layout minimums take precedence; an overlong heading still needs editing when it cannot fit legibly.

For the floating-card effect, inspect the screenshot before choosing coordinates. For example, crop a company card with `{ "cropX": 0.12, "cropY": 0.25, "cropWidth": 0.65, "cropHeight": 0.3 }`, then outline its title using coordinates inside that crop. The scene reuses the actual image pixels. It does not reconstruct, invent or recognize UI automatically. For a map, inspect the actual map projection and supply its normalized target point; the helper does not geocode place names.

## Brand fonts

Set the exact red or other accent in **Design → Styles → Brand colors & font**. Use **Import brand font** for permitted WOFF2, WOFF, TTF or OTF files. A font may contain multiple faces/subsets, up to 2 MiB total. The project embeds the bytes and their hashes so local preview, HTML raster export, server export and portable ZIP do not depend on the product site remaining online.

Public-page capture preserves supported font responses that the page actually loaded, links them to its `@font-face` declarations and offers **Use captured font**. It also saves `fonts/font-N.json` and the original font files in the capture directory. Unloaded, unsupported or oversized fonts remain observations. A capture records the source; it does not determine the font's license.

```sh
v4v brand-font PROJECT --revision N --file .v4v/captures/CAPTURE/fonts/font-1.json
v4v brand-font PROJECT --revision N --file brand.woff2 --family "Product Brand" --license "Your license reference"
```

MCP: `import_editor_brand_font` accepts a workspace-relative file path and the current project revision. Importing a brand font applies it to editable scenes and unlocked text; locked treatments remain preserved. Individual text clips can select the project brand font in their font dropdown. Imported font changes are ordinary saved, undoable edits in Studio.

## Keyword assembly

Supply actual source word timestamps, then select the words that should trigger a new visual. Use a word index to distinguish repeated occurrences. `voiceClipId` identifies the saved audio/video narration clip; `words` can be omitted only when genuine source timings are already saved on that clip.

```json
{
  "voiceClipId": "voice",
  "trackId": "visual",
  "words": [
    { "text": "France", "start": 0, "end": 0.4 },
    { "text": "Sweden", "start": 1.2, "end": 1.6 },
    { "text": "Join", "start": 2.4, "end": 2.8 }
  ],
  "beats": [
    { "wordIndex": 0, "keyword": "France", "sceneId": "hf-screen-focus", "mediaAssetId": "screen", "props": { "title": "France", "cropX": 0.1, "cropY": 0.2, "cropWidth": 0.6, "cropHeight": 0.3 } },
    { "wordIndex": 1, "keyword": "Sweden", "sceneId": "hf-image-camera", "mediaAssetId": "map", "props": { "title": "Sweden", "fromX": 0.4, "fromY": 0.6, "targetX": 0.6, "targetY": 0.2, "zoom": 2.5 } },
    { "wordIndex": 2, "keyword": "Join", "sceneId": "hf-brand-outro", "mediaAssetId": "logo", "props": { "items": ["FREE", "ONLINE"], "cta": "JOIN NOW · FREE" } }
  ]
}
```

The example words and copy illustrate the schema. Replace them with the actual narration, media and verified claims.

```sh
v4v keyword-scenes PROJECT --revision N --file plan.json --dry-run
v4v keyword-scenes PROJECT --revision N --file plan.json
```

MCP: `build_keyword_scenes` with `project_id`, `revision`, `plan` and `dry_run` (defaults to true). The shared core also exports `buildKeywordScenes(timeline, plan)` for scripts.

The builder converts `voice.start + (word.start - voice.trimStart) / voice.speed` to the nearest frame. A scene ends at the next selected keyword; the last ends with the retained narration. It rejects out-of-range words, mismatched keywords, duplicate/reversed indices, cuts too short to render, locked/hidden tracks and overlaps with existing clips. It preserves narration and existing edits. The output includes operations, original source times, frame boundaries and warnings for holds above `maxHoldSeconds` (default 1.5). Review the proposed cuts, then apply them at the same revision. No transcription, paid generation or publication is performed.
