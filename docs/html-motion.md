# HTML motion composition

Three original, reviewed packages are bundled: `type-poster` (`blockId: title`), `feature-columns` (`list`) and `browser-stage` (`browser`). They use normal editable motion props, style tokens, seed and media references. Select them in **Design → Scenes**, or discover them in the creative library and set `motion.htmlPackageId` through CLI/MCP. `browser-stage` accepts a real image/video in `motion.mediaAssetId`; without one its media area explicitly asks for a product screen.

The composition contract is `prepare()` → `renderAt(seconds)` → `dispose()`. Time comes from the timeline; there are no automatic CSS animations, browser clocks, random global state, inline scripts or remote package URLs. Text is assigned through `textContent`, including strings that resemble markup. A closed Shadow DOM isolates scene layout from Studio/V4V CSS. The registry is part of the reviewed application build; timeline JSON cannot install or execute arbitrary JavaScript or HTML.

The same `CompositionHost` orders native Canvas layers and HTML scenes in preview and the local/server Chromium renderer. It loads the bundled fonts before drawing, supports transparent HTML layouts, held transition handles and clip-relative keyframes. Native-only projects retain their original Canvas export path. A project containing visible HTML needs the **local Studio or V4V background worker** for final export; browser-only encoding reports this requirement explicitly.

HTML supports nine effects and 19 transitions. **Pixelate effects/transitions require a raster proxy and are currently blocked by P0 checks for HTML clips.** They remain available on native scenes. Unknown packages or mismatched block IDs also produce P0 errors. Arbitrary third-party HTML packages and their execution sandbox are outside the current bundled-package interface.

The fixed-size export viewport is captured through Chromium's [Page.captureScreenshot protocol](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-captureScreenshot), using a [Playwright CDP session](https://playwright.dev/docs/api/class-cdpsession). A SHA-256 signature covers the post-render DOM and every visible Canvas bitmap. Consecutive identical states reuse one cached PNG; all timeline frames still enter the encoder. The cache holds one frame and is not a temporal approximation. Render reports include the composition backend and captured/reused frame counts.

Tests exercise real Chromium pixels: arbitrary seek, split continuity, transparency, native layers above and below HTML, 19 transitions, inert markup-like text, real media inside the HTML window, changing grain, UI edits, preview/export pixel comparison and a completed background MP4. Missing fonts fail explicitly.

## Benchmark

From the source checkout:

```sh
npm run benchmark
# Or, after building:
node scripts/benchmark.mjs --sizes 540 --output .cache/my-benchmark
```

The reproducible fixture is 35 seconds, 9:16, 30 fps, three HTML and four native scenes, an original fictional product screen and a stereo test tone. It does not assess speech quality. Reports include CPU, OS/architecture, source/output properties, loudness and elapsed render time; dependency installation, source capture and project creation are excluded from that timer. The manual GitHub workflow measures both 540p and 1080p on macOS and preserves reports/videos as private build artifacts.

An initial **silent Linux** pilot at 540 × 960 took 108.8 seconds using per-frame locator screenshots. Direct viewport capture plus exact-state reuse reduced the same pilot to 31.8 seconds (197 captures, 853 reused frames). This is not the Apple Silicon acceptance benchmark; the target remains ≤20 seconds at 540p and ≤60 seconds at 1080p for a 35-second fixture.
