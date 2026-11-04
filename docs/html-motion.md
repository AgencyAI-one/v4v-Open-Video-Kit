# HTML motion composition

Three native HTML packages are bundled: `type-poster` (`blockId: title`), `feature-columns` (`list`) and `browser-stage` (`browser`). They use normal editable motion props, style tokens, seed and media references. Select them in **Design → Scenes**, or discover them in the creative library and set `motion.htmlPackageId` through CLI/MCP. `browser-stage` accepts a real image/video in `motion.mediaAssetId`; without one its media area explicitly asks for a product screen.

Three additional [HyperFrames scenes](hyperframes-uk.md) use the pinned upstream runtime in an opaque-origin sandbox, with a DOM/Canvas mirror for compositing. Their timing is controlled by the host; project JSON cannot supply scripts.

The native HTML composition contract is `prepare()` → `renderAt(seconds)` → `dispose()`. Time comes from the timeline; there are no automatic CSS animations, browser clocks, random global state, inline scripts or remote package URLs. Text is assigned through `textContent`, including strings that resemble markup. A closed Shadow DOM isolates scene layout from Studio/V4V CSS. The registry is part of the reviewed application build; timeline JSON cannot install or execute arbitrary JavaScript or HTML.

The same `CompositionHost` orders native Canvas layers and HTML scenes in preview and the local/server Chromium renderer. It loads the bundled fonts before drawing, supports transparent HTML layouts, held transition handles and clip-relative keyframes. Native-only projects retain their original Canvas export path. Browser-only MP4/WebM export also supports HTML through a raster proxy; it requires compatible Chromium/WebCodecs encoders. Local Studio and V4V background export remain available independently of the user's browser encoders.

HTML supports all ten effects and twenty transitions. Pixelation uses a raster proxy of the reviewed DOM, including actual source-media pixels and embedded licensed fonts. Font files are checked against their manifest SHA-256 before embedding. SVG decoding alone does not guarantee painted fonts: a cropped-out glyph strip must match loaded Latin/Ukrainian glyphs within a small antialiasing tolerance before a frame enters the encoder. Missing fonts fail explicitly. The strip is never included in the video.

Proxy backing images are bounded to 4096 pixels per axis; oversized clip geometry preserves aspect while downscaling its intermediate image. At most eight recently used proxies and one frame per proxy are retained. Normal HTML preview and server export retain the DOM path; clips with pixelation use Canvas in both. Unknown packages or mismatched block IDs produce P0 errors. Arbitrary third-party HTML packages and their execution sandbox are outside the current bundled-package interface.

The readiness strip uses one glyph from each bundled face's actual cmap, intersected with its CSS unicode range. CSS ranges alone can include characters absent from a font. Glyphs occupy fixed cells, avoiding Canvas/SVG differences in run spacing and kerning. A fallback currency symbol must not falsely block a valid font on another OS. DOM/Canvas parity permits less than one average 8-bit channel level for platform antialiasing differences; readiness independently checks actual glyph ink. Glyphs outside the bundled coverage can still depend on the host's fallback fonts; use a bundled family covering the required symbols for portable typography.

The fixed-size export viewport is captured through Chromium's [Page.captureScreenshot protocol](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-captureScreenshot), using a [Playwright CDP session](https://playwright.dev/docs/api/class-cdpsession). A SHA-256 signature covers the post-render DOM and every visible Canvas bitmap. Consecutive identical states reuse one cached PNG; all timeline frames still enter the encoder. The cache holds one frame and is not a temporal approximation. Render reports include the composition backend and captured/reused frame counts.

Tests exercise real Chromium pixels: arbitrary seek, split continuity, transparency, native layers above and below HTML, twenty transitions, inert markup-like text, real media inside the HTML window, changing grain, UI edits, preview/export pixel comparison and a completed background MP4. The raster suite compares all three packs with all twelve bundled font families against DOM captures, checks animated/split pixelation and encodes actual browser MP4/WebM files. These are Chromium checks; other browser engines are not implied by them.

## Benchmark

From the source checkout:

```sh
npm run benchmark
# Or, after building:
node scripts/benchmark.mjs --sizes 540 --output .cache/my-benchmark
```

The reproducible fixture is 35 seconds, 9:16, 30 fps, three HTML and four native scenes, an original fictional product screen and a stereo test tone. It does not assess speech quality. Reports include CPU, OS/architecture, source/output properties, loudness and elapsed render time; dependency installation, source capture and project creation are excluded from that timer. The manual GitHub workflow measures both 540p and 1080p on macOS and preserves reports/videos as private build artifacts.

An initial **silent Linux** pilot at 540 × 960 took 108.8 seconds using per-frame locator screenshots. Direct viewport capture plus exact-state reuse reduced the same pilot to 31.8 seconds (197 captures, 853 reused frames). This is not the Apple Silicon acceptance benchmark; the target remains ≤20 seconds at 540p and ≤60 seconds at 1080p for a 35-second fixture.

The 0.1.7 fixture passed both time targets on **Apple M2 Pro (Virtual), arm64, five CPUs, 14 GiB RAM** in [run 41722122059, attempt 2](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41722122059/attempts/2): **14.705 s at 540×960** and **26.825 s at 1080×1920**. Both outputs contain 1,050 frames and 35 seconds of stereo audio, measured at −14.05 LUFS and −13.03 dBTP. Chromium 145.0.7632.6 and FFmpeg 9.0.2 were used. See the [machine-readable report](benchmarks/2026-11-03-m2-pro-0.1.7.json). Each size ran once after dependency installation and fixture capture; this is a prepared CI host, not a new-user installation measurement or a guarantee for every timeline. The first workflow attempt received no runner and produced no benchmark.
