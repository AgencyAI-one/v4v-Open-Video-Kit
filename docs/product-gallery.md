# Original product examples and hooks

Studio serves `/hooks` and `/product-videos` on its printed local address. The same shared gallery is integrated into V4V; public availability follows deployment. Both use the installed library, rather than remote preview files.

The hook library contains 40 original English/Ukrainian formulas, first-frame direction, timing, product filters, fact requirements and a bad example. Each three-second video demonstrates one opening. The recipe library contains 12 structures with nine-second examples, an MP4 and a portable `project.zip`. Import the ZIP through Studio or V4V's project import. `example.json` is the editable timeline for inspection; the ZIP also includes its media.

All pictured screens are actual Open Video Kit Studio captures from an authored local project. The maker example uses an actual screen recording, without claiming a filmed founder or a customer testimonial. Evidence examples demonstrate the verifiable three-opening feature; they do not invent customer ratings or revenue. Hook previews are silent. Recipe films use an original included track. No purchased template assets, outside footage or reference music are included.

The gallery is a catalogue of structures, not a promise of advertising performance. Choose a formula that fits the product, replace its placeholders with natural language, check numerical/price claims against a source, and inspect the resulting film. A verified claim cannot be replaced by an invented one just to fit a template.

Agents can discover the installed, reviewed films with `list_product_examples` and deliberately import one with `create_product_example`. Both local and V4V MCP use the same checked ZIP; V4V copies its media into the signed-in account. CLI equivalents are `v4v examples list` and `v4v examples create ui-explainer --kind recipes --root .v4v`. Ordinary film creation still starts with the user's own brief and material.

## Reproduce and review

Build Kit before starting captures or renders. Never rebuild its browser bundle underneath a running Studio or renderer.

```sh
npm run build
node scripts/capture-product-gallery.mjs
node scripts/capture-product-result.mjs
node scripts/build-product-gallery.mjs
```

The capture script uses only the actual local Studio and original content. `library/product-media/manifest.json` records source hashes and the Apache-2.0 license. The renderer uses the same recipe planning, scene runtime, text checker, music import and ZIP export as CLI/MCP. It checks editable text at 28 px minimum, rejects size/overlap/bounds failures, fully decodes each MP4 and checks ZIP integrity. Image-backed contrast still requires actual frame inspection.

Generated entries start as `rendered-awaiting-visual-review`. View their posters/contact sheets, play the films, inspect text, source crop, transitions and any audio; record the actual evidence and limitations in `review.json`. Only then set the manifest status to `reviewed`. Public discovery and agent onboarding list reviewed entries with present artifacts. A build hash and per-file hashes prevent silent reuse after source changes.

```sh
node scripts/build-product-pages.mjs
# Private preview while reviews are in progress:
node scripts/build-product-pages.mjs --draft
```

The output is `.cache/product-pages`. Serve it over HTTP and open `/hooks/` or `/product-videos/`. A draft has a visible label and `noindex`. Neither command publishes a site. V4V uses the same React component with its allowlisted, range-enabled public library route.

## Owned reference/remix pairs

`library/remixes/definitions.json` records three original demonstrations. Each starts with a reviewed V4V film and its authored project. The measured reference and actual frame review produce a portable recipe; the remix uses new copy, independently supplied Studio captures and a different original music track. Both editable projects, both MP4s, the abstract recipe and the actual comparison sheet are included.

The source MP4/poster/ZIP are stored once under their original recipe. `bundledReferencePairFile` resolves the allowlisted gallery URLs to those same hash-verified bytes; remixes keep their own files. This keeps the installed package smaller without dropping either editable project.

```sh
node scripts/build-reference-pairs.mjs prepare
# Inspect every inspection-*.png in .cache/reference-pairs/references/gallery-*/.
# Record inspection.json with accepted=true, reviewer, sourceSha256 and frameHashes.
node scripts/build-reference-pairs.mjs render
```

Inspect the resulting comparison sheets and play both films. Record the result in each pair's `review.json` before marking its manifest reviewed. The ordinary reference tool keeps comparisons private; this build script prepares only the explicitly owned, licensed demonstration sources for the gallery. It is not a publishing path for customer or third-party references. These examples document the free agent-review workflow; they are not a paid-model or speech-timing benchmark.
