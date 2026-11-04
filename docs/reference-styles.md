# Original styles from a reference / Власний стиль за референсом

`style from` measures an authorized local video/image or a direct public media URL. An explicitly selected public page uses the sandboxed capture runtime. It creates private evidence, then an agent or person describes an **original** design. No vision model, paid generation or automatic creative approval runs behind these commands.

```sh
v4v style from ./reference.mp4 --id reference-01 --root .v4v --json
v4v style get reference-01 --root .v4v --json
v4v style frame reference-01 --time 0 --output frame.png --root .v4v
v4v style guide --json
# Write review.json using the returned review schema and actual inspected frames.
v4v style review reference-01 --file review.json --output profile.json --root .v4v
v4v style apply reference-01 --profile-id PROFILE_ID --project PROJECT --revision REVISION --dry-run --root .v4v
v4v style apply reference-01 --profile-id PROFILE_ID --project PROJECT --revision REVISION --root .v4v
```

For a webpage, use `style from https://example.com --source-type page --id page-01`. This analyzes a **still screenshot**, not an embedded web video. Direct media types can be explicit with `--source-type video|image`; authenticated sites, streaming playlists and platform video downloading are unsupported. Public downloads use DNS-pinned, bounded requests and redirect checks. Local MCP file inputs must remain inside its configured workspace root; CLI users can explicitly supply another local file.

Measurements: complete source ≤100 MiB and ≤600 seconds, FFmpeg decode at 2–12 sampled frames/s (default 6), 96×54 RGB, quantized color frequencies, adjacent pixel/histogram changes, tentative abrupt boundaries and estimated shot lengths. A one-sample flash returning to the preceding image is excluded from cut candidates. Sample precision is ±1/sampleFps seconds. Pans, lighting changes and longer flashes can still produce false boundaries; dissolves and small accents can be missed. Pixel change is not camera motion or optical flow. Still references report no motion or rhythm. Font recognition, OCR and semantic scene recognition are not implemented.

The initial token proposal is a starting design, not an identified source style. In particular, Inter, layout, motif and transition choices are proposals. Inspect **every recorded evidence frame**, cite its exact time/hash, and supply typography, layout, motion, transition and rhythm rules, chosen full tokens, reviewer identity and limitations. You can request additional frames around uncertain changes. Evidence remains immutable; changed inputs require a new reference ID. Exact analysis/review retries recover the original saved result. A captured URL/file is not reread just because the caller retries the same ID.

The resulting `v4v-style-profile` contains original design parameters, review text and provenance hashes. It has no reference images, video, source page text, URL, filesystem path or executable code. Use your own wording and do not copy logos, characters, scenes or scripts. Profiles are private design data, not automatically licensed Apache-2.0 contributions or verified public packs.

In Studio and V4V open **Design → Styles → Your style profiles**: import the JSON, inspect its actual rendered thumbnail and affected-clip summary, apply, undo or download it. A project can embed at most 20 immutable profiles. Changing a saved profile requires a new ID. `add_style_profile` plus `apply_style` can be one atomic editor edit. Profiles round-trip inside `.v4v.zip` without the reference footage. Locked clips retain their treatment; ordinary brand/manual overrides keep precedence.

Native motion blocks adopt compatible palette, bundled font, layout, motif and entry-motion parameters. HTML packages retain their reviewed composition while adopting compatible colors, font and entry motion. Zero intensity makes entry/motif motion static; intentional data animation such as a counter or technique study is still governed by that block. Applying a profile never changes clip text, sources, start/duration or audio timing. A `cut` preference removes eligible existing joins; other transitions change eligible existing joins. Neither operation invents joins or automatically retimes the film to the estimated reference rhythm. Review the actual result.

MCP: `get_reference_guide`, `analyze_reference_style`, `get_reference_analysis`, `get_reference_frame` (actual PNG content), `review_reference_style`, `get_reference_profile`, `apply_reference_style`; resource `v4v://reference-style`. Application defaults to dry run in MCP. CLI commits unless `--dry-run` is supplied. V4V accepts owned Library asset IDs or explicit public URLs, persists encrypted private evidence, and requires read/write OAuth scopes for analysis/review/application; no generate scope or credits are involved. V4V project revisions can start at zero, local revisions at one.

## Український робочий порядок

1. Візьміть власний або дозволений відеореференс. Запустіть аналіз зі стабільним ID; для нового джерела використайте новий ID.
2. Перегляньте всі доказові кадри. Палітра виміряна з пікселів; склейки й ритм — попередні оцінки. Статична сторінка не дає даних про рух чи монтаж.
3. Сформулюйте власні правила типографіки, композиції, руху, переходів і ритму. Оберіть вбудований ліцензований шрифт. Позначте невпевнені висновки та обмеження; не називайте пропозицію автоматично впізнаним стилем.
4. Збережіть профіль із посиланнями на час і SHA-256 усіх переглянутих кадрів. Перевірте план застосування, потім застосуйте до поточної ревізії.
5. Перегляньте власний ролик. Референс залишається приватним джерелом аналізу; у переносний проєкт потрапляють параметри й хеші, без його кадрів або музики.
