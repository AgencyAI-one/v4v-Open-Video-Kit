# Sources and third-party components

The timeline, caption and native media foundations were extracted from the owner's V4V repository at `b4ba7e4c1dc891eedcfe7b571b189e21641fef02`. The v1 compositor reference in `tests/fixtures` is retained only for regression tests. New motion blocks, styles, templates, persistence, CLI and local MCP code are original work in this repository. Purchased Factory code, prompts, characters, examples and media are not included.

Direct runtime dependencies retain their upstream licenses. Exact versions and transitive dependencies are locked in `package-lock.json`; their installed license files are authoritative.

| Component | Use | Upstream license |
|---|---|---|
| Zod | Shared validation and tool inputs | MIT |
| Mediabunny | Native browser media decoding/encoding | MPL-2.0 |
| React / React DOM | Shared editor UI | MIT |
| MCP TypeScript SDK | Local agent protocol | MIT |
| Playwright | Deterministic Chromium orchestration | Apache-2.0 |

Bundled Inter, Montserrat, Manrope, Oswald, Rubik, Roboto Condensed, Unbounded, Nunito, Playfair Display, JetBrains Mono and Comfortaa fonts retain SIL Open Font License 1.1. Roboto Slab retains Apache License 2.0. Their license text is adjacent to the files in `public/fonts/editor`; `packages/core/font-manifest.ts` records source URLs, script coverage and individual SHA-256 hashes. The font family names used internally are aliases, not a claim of authorship.

FFmpeg/FFprobe and Chromium executables are external prerequisites. FFmpeg license obligations depend on the selected build and enabled components; a build containing libx264 is commonly GPL-enabled. Check the installed distribution before redistributing executables. The npm/source package contains neither FFmpeg nor Chromium binaries. No Remotion or GSAP dependency is required.

Optional local speech runs separately installed Python processes: Piper 1.8.0 (GPL-3.0-or-later) and faster-whisper 1.2.1 (MIT). Their executables, dependencies and weights are not bundled or relicensed by this package. The pinned Ukrainian Lada model card identifies Apache-2.0 for its dataset while repository metadata identifies MIT; the converted Whisper small model identifies MIT. Optional Tetiana names Roman Stasyshyn as its trainer and Apache-2.0 for the original model/dataset (mirror metadata: MIT). LJ Speech was trained from scratch on the public-domain dataset by Keith Ito and Linda Johnson (model repository metadata: MIT). See [model sources, exact versions and limitations](speech.md). Installation records the actual Python dependency set; model manifests retain upstream revision, size, SHA-256 and license information.

## HyperFrames integration

`@hyperframes/core` and `@hyperframes/sdk` are pinned to 0.9.13 (upstream Apache-2.0). Build copies the upstream runtime, unchanged, into `public/hyperframes/runtime.js`. The original Kit scene definitions use Web Animations and Three.js 0.184.0 (MIT); no GSAP library or upstream catalogue assets are bundled. Source: https://github.com/heygen-com/hyperframes/tree/2679bcdee71aa0b1d706fd845f399fa07fc2c48f and https://github.com/mrdoob/three.js/tree/r184. Licenses are retained in `docs/licenses`; transitive dependencies retain their respective licenses.

## Reviewed creative collections (0.3.7)

See [source and license review](reviewed-libraries-security-2026-11-08.md), [usage and boundaries](reviewed-libraries.md), `library/reviewed/provenance.json` and retained licenses under `docs/licenses/reviewed-libraries/`. Three adapted files have build-time SHA-256 verification. No additional runtime dependency or upstream installer is activated.
