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

## Larger brand and UI beats

In **Tags, logo & button**, choose **Large centred brand reveal** (`variant: "reveal"`). `titleSize` is a fraction of the canvas short edge (default 0.2 for reveal, 0.09 for the ordinary outro); `titleY` is the heading's vertical centre (0–1). The ordinary outro keeps its previous layout when these options are omitted. `subtitleSize` uses the same short-edge units, and `subtitleY` is the subtitle’s vertical centre. For example, `titleSize: 0.2`, `subtitleSize: 0.1`, `titleY: 0.4`, `subtitleY: 0.62` makes a short subtitle about half the title size. Text still fits its available width and respects the minimum; omitted subtitle controls preserve the previous layout.

Subtitle coordinates are explicit, not automatic spacing. A wrapped title extends below its centre: measure its bottom with the actual brand font, then leave a visible gap before the subtitle. For a two-line portrait reveal at `titleSize: 0.2`, `titleY: 0.46` and `subtitleSize: 0.1`, inspect `subtitleY: 0.64` as a starting point; `0.59` can collide. Neither value is universal. `check-text` and Studio's **Measure text layout** report `TEXT_OVERLAP` between separate HTML text elements inside one scene, naming both elements. This also runs during transitions; only overlaps between different transition clips are excluded. The check reports line boxes rather than exact painted ink, and never changes saved positions. Preview the frame after editing.

## Long words and store screenshots

Hook and colour-card scenes also accept `titleSize` (fraction of the short edge, default 0.19) and `titleY` (vertical centre, default 0.5). A colour card with a counter keeps its smaller heading above the value unless you supply these controls. The requested size is an upper bound: titles shrink to fit complete words and the available height. Only at the readable minimum may an unbreakable word split. `check-text`, Studio's **Measure text layout**, and V4V MCP `inspect_editor_text` then report `TEXT_WORD_BREAK`. Ordinary wraps between words and hyphenated parts are allowed. HTML line measurements remain sampled; text baked into a screenshot is not checked.

For an App Store / Play screenshot, inspect the actual source and identify the phone's screen rectangle, excluding its marketing heading and bezel. Divide its left/top/width/height in pixels by the original image width/height. Example: in a 1000×1600 image, a screen at `(100,500)` sized `800×1000` becomes `[0.1,0.3125,0.8,0.625]`.

- `hf-screen-focus`: set `backgroundCrop` to that rectangle. It fills the backdrop from this source region while `cropX/Y/Width/Height` still select the lifted card from the **original** source.
- `hf-image-camera`: `backgroundCrop` defines the allowed source region for the moving image. Use it instead of the separate `safeX/Y/Width/Height` fields. Targets and pins still use original-source coordinates.
- `hf-media-hook`: set `mediaCrop` to the phone-screen rectangle. The selected region fills the frame behind the words.

The fill uses cover scaling, so a different frame aspect can trim edges inside the selected region. No image file is changed; the original bytes and all crop controls travel in the project ZIP. Select the region by inspecting the source: these controls do not automatically detect a phone screen.

## Exact ratings and consecutive detail beats

For ratings, prices and scores that must be correct in every frame, use `counterDuration: 0`, for example `{ "counterTo": 4.8, "counterDecimals": 1, "counterSuffix": " / 5", "counterDuration": 0 }`. The target appears from the first frame, regardless of `counterFrom` or `counterStart`. Ordinary count-up animation remains available for appropriate quantities. Starting near a target still produces intermediate numbers; it does not guarantee an accurate thumbnail.

In a keyword plan, set `continueCard: true` on the second and subsequent `hf-screen-focus` beats to keep the same card in place while moving its outline:

```json
{
  "wordIndex": 1,
  "sceneId": "hf-screen-focus",
  "mediaAssetId": "your-screen",
  "continueCard": true,
  "props": {
    "backgroundCrop": [0.1, 0.3125, 0.8, 0.625],
    "cropX": 0.2, "cropY": 0.4, "cropWidth": 0.6, "cropHeight": 0.35,
    "highlightX": 0.05, "highlightY": 0.38,
    "highlightWidth": 0.9, "highlightHeight": 0.24
  }
}
```

The preceding beat must use the same media, card crops, maximum sizes and backdrop settings. Its entrance must have settled (default 0.65 s; `moveSeconds` adjusts it). The builder sets `holdCard: true`, records the preceding outline in `highlightFrom` (and corresponding second/third-card fields), and animates to the new highlight over `highlightDuration` (default 0.22 s, bounded by the beat). It continues video source time through `trimStart` and preserves narration timing. The incoming plan-level transition is omitted for a continued card; an explicit non-null transition on that beat is rejected. A new crop needs a normal beat. Generated clips remain editable, split-safe, undoable and portable; later edits to an earlier highlight do not regenerate following clips automatically.

Screen focus now accepts `maxWidth` and `maxHeight`: the maximum fraction of the frame occupied by the lifted card or complete card stack. Defaults remain 0.85 / 0.52; use 0.95 for a nearly full-width detail. `card2Crop` and `card3Crop` add up to three cards from the same source image/video. Each is `[left, top, width, height]` in normalized **source** coordinates. `card2Highlight` and `card3Highlight` use the same four values relative to their individual crops. The first card retains the original `cropX/Y/Width/Height` and highlight fields. The stack fits inside the chosen maximum size and keeps gaps between cards; choose appropriate crops and check the actual frame.

```json
{
  "cropX": 0.1, "cropY": 0.2, "cropWidth": 0.8, "cropHeight": 0.15,
  "card2Crop": [0.1, 0.4, 0.8, 0.15],
  "card3Crop": [0.1, 0.6, 0.8, 0.15],
  "maxWidth": 0.95, "maxHeight": 0.8
}
```

## Animated numbers and percentage bars

On `hf-color-card` or `hf-screen-focus`, supplying `counterTo` enables the counter. `counterFrom` defaults to zero; `counterStart` and `counterDuration` are local scene seconds, defaulting to 0 and 1. `counterDecimals` controls 0–4 decimal places; prefix/suffix are literal text. Values interpolate linearly by default. `counterEasing: "ease-in-out"` selects cubic easing (equivalent to GSAP `power2.inOut`). Both modes seek deterministically, including backwards. They are authored values, not live product data.

```json
{
  "counterFrom": 50, "counterTo": 69.89, "counterDecimals": 2,
  "counterSuffix": "%", "counterDuration": 1,
  "counterBar": true
}
```

`counterY` controls the vertical centre of the number. `counterBar` adds a 0–100 percentage fill; the displayed numeric value is preserved, while fill is bounded to that range. Optional `barRegion: [left, top, width, height]` places the bar inside the **first lifted crop** for screen focus, or relative to the **frame** for colour cards. This lets an authored bar line up with the actual UI. A colour card can contain only the counter, with no heading.

For a defender/attacker split, `barColors` supplies exactly two six-digit hex colours (left fill, right remainder). `counterComplement: true` adds **100 minus the displayed main value**, using the same decimals and prefix/suffix. With `counterInsideBar: true` and `counterBar: true`, both numbers sit inside the bar; otherwise they appear in the standalone counter. `barOpacity` (0–1, default 1) affects only the fills, so the real UI stays visible while labels remain opaque. Choose a sufficiently tall `barRegion` for the inside numbers. Text-only audits use placeholder crop geometry without loading the screenshot; review actual media frames as well.

```json
{
  "counterFrom": 50, "counterTo": 69.89, "counterDuration": 1,
  "counterDecimals": 2, "counterSuffix": " %", "counterBar": true,
  "counterComplement": true, "counterInsideBar": true,
  "barColors": ["#c63638", "#244d8f"], "barOpacity": 0.6,
  "barRegion": [0, 0.627, 1, 0.288]
}
```

This moves from **50.00 % / 50.00 %** to **69.89 % / 30.11 %**; at local time `(63.63 - 50) / (69.89 - 50)` it shows **63.63 % / 36.37 %**. The region is relative to the first lifted crop; supply the actual battle screenshot and its crop separately. Existing single-value counters retain their defaults.

To match a reference that starts at absolute 14.6 s and runs for 1.4 s, set `counterStart` to `14.6 - clip.start`, `counterDuration: 1.4` and `counterEasing: "ease-in-out"`. With 50 → 69.89 and two decimals, absolute 15.4 s then shows **63.63% / 36.37%**. Keep `counterStart` local to the clip, including its actual frame-aligned start.

## Text overlaps during transitions

`check-text` excludes cross-clip overlap warnings involving transition scenes within the compositor’s exact window: from `incoming.start − duration/2` (inclusive) to `incoming.start + duration/2` (exclusive). A whip intentionally brings both scenes onto the frame. Other text checks remain active, overlaps between unrelated layers remain reported, and genuine overlaps after the transition still require review. Inspect actual transition frames as well.

## Camera bounds, independent pins and tags

`safeX`, `safeY`, `safeWidth`, `safeHeight` define the part of the source image that the camera may expose. Omitted width/height extend to the source edge. For a phone capture, `safeY: 0.07` excludes the top 7% throughout the move. The camera covers the frame using this safe region and clamps both endpoints and intermediate positions to it. Target/start and pin coordinates remain relative to the **original source**, so existing coordinates retain their meaning.

`pinX` / `pinY` default to `targetX` / `targetY`; set them separately when the pin should sit away from the camera centre. Targets near an edge may remain off-centre because exposing pixels outside the safe region is disallowed.

All eight scenes accept `tags: ["FREE", "ONLINE", "PLAYER-RUN"]` and optional `tagsY` (top of the row, 0–1). The outro's existing `items` remains supported; explicit `tags` takes precedence. Tags are editable overlays, so they can remain visible during a map or UI beat. Use only verified product claims.

## SVG logos

Import self-contained SVG files through ordinary Media upload, `media` CLI, or the media MCP tool. SVGs are decoded as images in Chromium, including non-zero `viewBox` origins; FFprobe is not used to determine their dimensions. Their original bytes and MIME type are preserved in portable ZIP. The renderer rasterizes vectors at up to a 2048-pixel long edge for crisp scene media. SVG imports are limited to 8 MiB / 40 megapixels, and external image/font dependencies should be embedded before import.

## Transitions on keyword cuts

Add `transition` to the keyword plan to set the default for incoming cuts. A beat can override it with its own `transition`, or use `transition: null` for a hard cut. The first beat has no incoming transition. For example:

```json
{
  "transition": { "kind": "whip-left", "duration": 0.25 },
  "beats": [
    { "wordIndex": 0, "sceneId": "hf-brand-outro", "mediaAssetId": "logo", "props": { "title": "YOUR BRAND", "variant": "reveal" } },
    { "wordIndex": 4, "sceneId": "hf-image-camera", "mediaAssetId": "map", "props": { "targetX": 0.6, "targetY": 0.2 }, "transition": { "kind": "zoom-through", "duration": 0.3 } }
  ]
}
```

Combine this fragment with `voiceClipId` and actual word timings. `whip-left` / `whip-right` slide both scenes with blur; `zoom-through` enlarges the outgoing logo/scene while the incoming scene appears. Existing transition kinds also work. Transitions use symmetric held handles around the selected keyword and preserve all cut frames, narration timing and total duration. The builder rounds transition duration down to frames and caps it to the shorter adjacent scene; each atomic build supports at most 100 operations, counting scenes and transitions. All transition controls also remain available in Studio's Transitions panel.

## Applying a style to a product film

Open **Design → Styles** and select a style. Studio renders four frames of the
current film before applying it. **Use style colours** is the gallery default.
**Keep brand colours** uses the saved palette with the style's scene treatment.
Previewing preserves the current revision. Applying is one Undo step.

```sh
v4v style preview blueprint-lines --project demo --revision 7 --output review
v4v apply-style blueprint-lines --project demo --revision 7 --colors style --dry-run
```

The local MCP equivalents are `preview_editor_style` and `apply_style`.
A dry run reports changes to each visible scene and warns with
`STYLE_NO_VISIBLE_EFFECT` when the requested treatment has no visible effect.
Locked scenes keep their styling. Source media, text, timing and audio remain
editable and the style can be changed again.

Set a colour card's `surface` to `accent` or `background` to override the
automatic choice. The renderer chooses readable ink for that surface and for
the outro button. For an exact native counter use `counterDuration: 0`, with
`counterDecimals` if a fixed number of places is needed. The timeline's optional
`language` selects English or Ukrainian number formatting.

Under **Media → Extract a screen or UI card**, select a screenshot, detect
its edges and choose a region. Use **Adjust corners** to drag four handles
when the automatic boundary is unclear. Review the candidate before saving a linked
flat image. Run detection again on that flat image to extract a smaller card.
Use the derived image as a scene source. If the detector reports ambiguous
edges, confirm the marked boundary visually before using it. CLI
`montage ui` / `montage rectify` and local MCP
`analyze_ui_regions` / `rectify_ui_region` use the same geometry. Rectification
accepts a detected region ID or eight normalized corner coordinates, clockwise
from the top-left corner.

A camera heading accepts `titleSize` and `titleY`. To check verified UI text
positions, supply `uiTextAspect` (source width divided by source height) and
`uiTextRegions` (normalised left, top, width, height values, four per box).
`check-text` projects these boxes through the camera and reports a heading
over a box or a partial frame-edge crop. The checker uses the supplied
geometry and does not perform OCR.
