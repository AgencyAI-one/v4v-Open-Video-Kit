# Original product-category benchmark fixtures

Three fictional product concepts, authored specifically for the approved plan's
three-category advertisement check: stationery, food/drink packaging and home
lighting. Code, copy and vector illustrations are original Apache-2.0 works.
No purchased Factory material, real customer product, provider generation or
third-party photograph is included. Brand names are fictional fixture labels,
not a claim of trademark availability.

`cases.json` records copy, formats and narrowly supported design observations.
Each SVG is the source for a whole-product view and a detail view. Both PNGs are
rasterized with Chromium; rendering loads no network resources. Video text stays
editable in the timeline. No physical material, health, price, certification or
performance claim is inferred from an illustration. The films are intentionally
silent and do not certify speech, music or human creative acceptance.

From a built checkout:

```sh
node scripts/verify-product-categories.mjs --output .cache/product-categories --stage prepare
# Inspect each actual preview/contact-sheet.png before rendering.
node scripts/verify-product-categories.mjs --output .cache/product-categories --stage render
```

The second command produces three 18-second MP4s, editable ZIPs, source/fact files,
full-decode results and exact portable-project comparisons. Review the actual
outputs and save a separate review; the script never labels its own creative
work accepted. Use a new output directory for each candidate. Dependencies must
already be built; running this benchmark does not rebuild a live renderer.
