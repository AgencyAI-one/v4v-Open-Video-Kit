# Implementation ledger

Goal: implement stages 1–5 of the approved V4V Open Video Kit plan and specification, with a working shared V4V/local editor, tested rendering, CLI/MCP, skills and library. Public launch campaigns are outside this implementation run.

Source specifications: `/opt/projects/VideoModelProduct/docs/v4v-open-video-kit-plan-uk.md` and `tmp/ai-video-factory/TZ-v4v-Open-Video-Kit.pdf`.

## Decisions

- Apache-2.0, following the approved plan's recommendation. Single upstream package with core/renderer/editor/local/MCP entrypoints; V4V consumes a versioned distribution.
- Preserve v1 projects. Version 2 introduces motion/shot/capture, effects, keyframes, styles and explicit transitions.
- Existing V4V media/caption mathematics remain authoritative. Storage, credentials and credits stay behind adapters.
- Do not import purchased Factory code, prompts, characters or media.
- UI: a focused editing workspace, preview as the visual anchor, a restrained timeline and inspector. Motion communicates playback, selection and progress; no marketing hero inside the editor.

## Work remaining

- [x] Shared core extraction, v1 regression, v2 schema, operations, JSON Schema, validators.
- [x] Deterministic native + motion rendering, HTML host/proxies, local MP4/WebM, audio, snapshots.
- [x] Local project/asset store, atomic revisions, portable bundles, sandboxed product capture and reviewed private reference-style profiles.
- [x] Shared React editor, local Studio, V4V integration and creative panels.
- [x] CLI and local MCP parity, editor capability/library discovery, resumable nine-role factory.
- [x] V4V shot-generation host integration, discovery, quotes, cumulative budgets and durable submission/resolution. Deployed bounded-provider acceptance remains separate from the tested local/server implementation.
- [x] Original 30 style packs, 150 technique teaching studies, 20 transitions, previews, gallery and data-pack validation.
- [ ] Separate AI-provider example quality and editorial/human acceptance. Teaching studies do not substitute for paid model evidence.
- [x] Original UA/EN skills, structured role pipeline, evidence and review artifacts.
- [x] Speech adapters and verified language/model/license coverage: Ukrainian Piper Lada/Tetiana, English LJSpeech, uk/en Whisper; actual inference on three OS. Human pronunciation and word-boundary acceptance remain open; see [speech evidence](speech.md).
- [x] Technical aspect/fps/offline/A-V matrix: 96 actual exports on three OS, ≤0.54 measured frames; disconnected runtime and current M2 full-resolution benchmark verified.
- [x] Versioned destination safe-area guides and sampled native/motion/HTML text measurement. Official platform overlays and baked-in media text still require frame review.
- [x] Explicit backward-compatible scene content layout and regenerated/reviewed 30 style examples: 392 measured combinations pass; see [audit](scene-layout-audit-uk.md). Human viewing remains a separate gate.
- [x] Plan §8 `/edit`: measured silence-cut suggestions and explicit all-track ripple edits; source PCM, revisions, locks, source speed, captions and ZIP covered. See [pause contract](silence-cuts.md).
- [x] Plan §9: actual voice/music measurements and reviewed dynamic ducking across Studio/CLI/MCP/V4V, with portable sample-accurate audio envelopes. Human intelligibility review remains separate.
- [x] Plan §6.3: portable geometric masks in shared native/HTML rendering, UI/MCP and ZIP; measured two-layer parallax in actual frames/MP4 on three OS and V4V. See [contract](clip-masks.md) and [evidence](benchmarks/2026-11-04-clip-masks-0.1.32.json).
- [ ] Human beta, pronunciation/phonetic word-boundary acceptance and final editorial review. Technical evidence does not replace these checks.
- [x] Technical implementation commits, V4V integration and verification reports. External beta and paid-provider acceptance remain explicitly open above.

## Verification evidence

2026-11-03, Linux x64 / Node 24.12.0 / Chromium 145.0.7632.6 / FFmpeg 4.4.2:

- `npm test`: 24 passing tests across 5 files. Real browser/encoder and stdio MCP execution, not mocked exports.
- v1 compositor regression: six frames match the original V4V compositor pixel for pixel, including rotation, opacity, Ukrainian titles and timed word highlighting. Reference commit: `b4ba7e4c1dc891eedcfe7b571b189e21641fef02`.
- MP4 with source trimming/speed, captions and measured normalized audio; silent MP4; 60 fps WebM; deterministic seeks and motion splits; every transition family renders.
- Revisions and competing writers, direct JSON reconciliation, path/symlink boundaries, hash verification and portable media round trip.
- CLI→MCP→CLI edit parity, canonical guide resource, real preview images and a detached background worker rendering its frozen revision while the project changes.
- `doctor --json`: Node, FFmpeg/FFprobe/codecs, Chromium, 12 bundled font families and renderer bundle all pass.
- Original 35-second Ukrainian product demonstration: 540×960, 30 fps, 1,050 frames, 465,543-byte MP4, 21,704 ms render time. No audio in this demonstration; audio is exercised separately in the integration test. Artifacts under `.cache/first-product.*` are local evidence, not a published demo.

Additional 2026-11-03 evidence:

- `npm test`: 27 tests across 7 files pass after the shared Studio integration. Browser tests edit style, Ukrainian scene content, an effect amount, keyframes and transitions, reload saved state, and complete a local MP4 export. Local API session/origin/Host checks are exercised.
- Native effects now filter a composited clip once; this fixes a browser-discovered slowdown from filtering every paper-texture primitive separately.
- Long audio test crosses a 30-second mixing boundary and measures fade continuity; real MP3 exports retain Ukrainian ID3 metadata and attached cover, and static-cover MP4 retains the intended duration and dimensions.
- Updated SDK 1.32.2, Zod 4.6.7 and Vitest 4.1.12 after reading upstream advisories/migration guidance. `npm audit` and runtime-only audit return zero known vulnerabilities. Native Zod JSON Schema generation replaces the converter dependency.
- Extracted the existing React editor behind a per-instance host adapter. Added creative panels and editable block fields; local Studio and its asset API run on loopback with browser sessions, content-addressed media and background render recovery.

Additional integration evidence:

- Version 0.1.4 passed the complete CI matrix on Ubuntu 24.04, macOS 15 and Windows 2022: [run 41709225102](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41709225102). This includes real Chromium/FFmpeg execution on each platform. Canonical workspace paths and modern FFmpeg filter-script arguments resolve the platform failures found during the first runs.
- Version 0.1.5: 32 tests across 8 files pass locally. Portable ZIPs now work through CLI, MCP and Studio, with bounded decompression, metadata/hash/probe validation, nested media remapping and a browser download/reopen round trip. See [portable projects](portable-projects.md). The V4V archive adapter is the next integration step.
- V4V consumes the versioned upstream package and uses the same React editor and renderer. New frozen-revision jobs have ownership checks, cancellation, recovery leases and idempotent Library results. Its full regression run passed 1,759 tests; one unrelated migration timeout passed on its isolated rerun. Production standalone packaging and browser export are being verified separately; they are not implied by the unit tests.

Implemented foundations: versioned core, native compositor, motion blocks, styles/effects/keyframes, transitions, disk project/asset store, directory and ZIP bundles, CLI, local MCP tools, persistent snapshot export jobs and V4V adapters. The checklist remains open where a workstream includes unfinished integration or capabilities. Full library packs, speech/cloud adapters and agent workflows are still in progress.

Do not mark goals complete based on file counts or generated documentation alone. macOS/Windows runs and human beta testing require actual evidence; Linux automation cannot stand in for them.

## Capture checkpoint (0.1.6)

Public-page capture now uses sandboxed Chromium, DNS-pinned public-only requests, bounded resources, explicit provenance and unverified fact candidates. Local Studio, CLI and MCP use the same implementation. Linux root hosts can configure an unprivileged worker with no inherited credentials. Captured media imports atomically; concurrent edits preserve source files without overwriting the timeline. Real Chromium fixtures exercise browser UI capture and reload. All 42 tests passed; 12 focused capture/network/Studio tests passed again after resource concurrency hardening. A real public capture also passed both under a regular user and through the root host’s isolated worker. See [capture setup](capture.md).

## HTML composition checkpoint (0.1.7)

Three original reviewed HTML packs now use a shared Shadow DOM composition host with explicit prepare/renderAt/dispose. Native layers keep their Canvas renderer; mixed projects use the same DOM order in Studio preview and Chromium export. All 47 tests pass across 11 files, including pixel comparison, seek/split, transparency, transitions, changing source bitmaps, UI capture and real MP4. Pixelation of HTML remains an explicit P0 limitation pending raster proxies; arbitrary third-party scripts are not accepted. Exact-state caching preserves all encoded frames while avoiding repeated screenshots. See [HTML motion](html-motion.md) and the reproducible Apple Silicon benchmark workflow.

## HTML raster checkpoint (0.1.8)

Pixelation now uses a real raster of the reviewed HTML DOM with embedded, hash-verified fonts and media pixels. A glyph readiness check prevents empty titles caused by early SVG decode completion. All three packs and twelve fonts pass DOM/Canvas pixel comparison; split/seek with animated pixelation and actual browser MP4/WebM encoding pass. All twenty transitions are enabled for HTML. The 0.1.7 mixed 35-second fixture also passed its Apple M2 Pro CI performance targets: 14.705 seconds at 540p and 26.825 seconds at 1080p; see the report linked from HTML motion. Full-library, speech, Cloud, structured factory and human-beta gates remain open.

The cross-platform follow-up is **0.1.10**, verified on all three OS runners in [run 41729160618](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41729160618). Readiness now uses actual supported cmap glyphs in fixed cells; CSS ranges and SVG run spacing had produced false font failures. A lost save acknowledgement also no longer restores an identical stale browser draft over a newer saved revision. Earlier 0.1.8/0.1.9 CI failures are superseded by this passing run.

## Factory checkpoint (0.1.11)

Nine roles now have a persistent, revisioned coordinator accessible through CLI and stdio MCP. Stage order, source/claim references, approved scripts, storyboard timing, editable scene mapping, requested audio, actual preview hashes, P0/P1 acceptance and two repair passes are enforced. Previous artifacts survive repair; exact operation retries are idempotent. Export verifies real output and writes a portable ZIP, cover and Ukrainian/English review. Creative/factual review remains explicitly reviewer-reported; it is not inferred from a successful encoder.

All 53 tests across 13 files passed locally, including a complete real MCP/CLI factory run, actual MP4 and artifact delivery, concurrent writers, modified evidence, stale montage revisions and bounded repair. The video skill validates. This does not claim human-beta acceptance, a paid Cloud generation test or speech-quality acceptance. See [factory contract](factory.md).

## Style packs and gallery checkpoint (0.1.12)

All 30 original native styles now have a strict data pack: five editable scene examples, a transition, original labelled illustration, 12-second MP4, poster/contact sheet, UA/EN descriptions, prompt, rubric, provenance and file hashes. All 150 scene frames were visually inspected by the coding agent; review files explicitly record accepted limitations and do not claim human beta or voice acceptance. Product packs demonstrate the shared native scene family and require real user footage/claims for a campaign. This does **not** complete the separate 150-technique library.

Studio and the shared editor expose one gallery with real films, filters, downloads and an application plan. CLI/MCP import the same source examples and return exact schemas. Style dry runs enforce revisions and perform no write. Manual motion overrides, locks, timing and existing brand names survive style changes. Contrast-aware labels and neutral image letterboxing fix issues found during visual review.

60 tests across 14 files pass after the final override fix. They cover all 30 real MP4 probes and hashes, four aspect × four fps structural combinations, real representative aspect renders, tampering and symlinks, CLI/MCP parity, gallery playback/import, mobile width, modal cancellation and existing render regressions. The static gallery also ran under a URL subdirectory with local fonts/media and no browser/network errors. `npm run gallery:build` prepares an artifact only; no website has been published. Full quality-matrix audio/speech and human-beta gates remain open.

Final 0.1.12 checks: 31 tests across core, complete style packs, real MCP/CLI and Studio passed after the final changes; the preceding full 60-test run also passed. A new poster-regression test now renders every registered style against its reviewed actual PNG (mean 8-bit channel difference below 2.5, plus separation from a rendered missing-headline negative control), bringing the suite to 61 tests. Font license validation found and corrected three Roboto Slab manifests to Apache-2.0; original license files were already retained correctly. Selected-scene styles now change only their incoming transitions, and example projects attach all probed sources in one initial revision.

Cross-platform source packs preserve LF bytes through `.gitattributes`; Windows checkout conversion must not invalidate signed file hashes. macOS poster comparison explicitly tolerates native glyph antialiasing (observed maximum 1.98/255) and requires the complete scene to remain materially closer to its reference than a scene with its headline removed. Deterministic repeated frames within one environment remain byte-identical.

The final 0.1.12 matrix passed all 61 tests on Ubuntu 24.04, macOS 15 and Windows 2022: [run 41736773486](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41736773486), commit `4aefb12`. Windows source-pack hashes and macOS negative-control poster checks now pass alongside the existing HTML/native render, export, factory, capture and Studio tests.

## Optional Cloud checkpoint (0.1.13)

The explicit Cloud adapter discovers account models, quotes exact inputs, creates/reads/closes a server-owned cumulative ceiling and records paid shot intent before the network call. Lost acknowledgements retry the same key. Persistent per-shot claims prevent concurrent duplicate attempts; confirmed terminal failure never starts an automatic replacement. Actual image/video results are downloaded without credentials, probed, hashed and attached with the shot in one project revision. Conflicts preserve the remote receipt and source rather than overwriting newer montage edits. CLI, local MCP and the Node package share the implementation and `v4v://cloud` contract.

All 68 tests across 15 files passed locally after this checkpoint. New HTTP fixtures exercise exact recovery, parallel attempts, quote/budget separation, five-second polling, actual PNG/MP4 bytes, short footage, portable source round trip and MCP. V4V separately verifies its actual MongoDB reservation ledger and OAuth scope gates with model providers stubbed. No paid generation or provider-quality acceptance is claimed. Cross-platform CI for 0.1.13 is still pending; the prior 0.1.12 matrix is recorded above. Studio Cloud controls, the remaining technique/speech library and final acceptance work remain open. See [Cloud contract](cloud.md).

The 0.1.13 Cloud checkpoint passed all 68 tests on Ubuntu 24.04, macOS 15 and Windows 2022: [run 41739225432](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41739225432), commit `962f281`. The matrix includes the controlled HTTP/MCP Cloud fixtures with real source bytes and codecs; it does not call paid providers.

## Local speech checkpoint (0.1.14)

Optional pinned Piper/Whisper installation, offline process adapters, bounded durable jobs, actual WAV imports and source-hash-checked captions are available through CLI, MCP and local Studio. Revisions, lost-response recovery, cancellation, changed requests, short/source-time bounds and portable media are covered. No Python runtimes or weights are shipped inside npm. See [contract and license evidence](speech.md).

All 74 tests across 16 files passed locally, including the full browser voice → Library → timeline → captions → reload flow with controlled inference fixtures. Both updated video/reel skills validate. A separate real Linux run synthesized Ukrainian speech, recognized 21 actual word intervals, reported 3 lexical differences, and rendered a measured MP4; [machine-readable pilot report](benchmarks/2026-11-03-speech-linux.json). Real VAD on two seconds of digital silence returned zero words/cues. The explicit pinned Piper download also passed size/hash verification. Native speech inference on macOS/Windows and human pronunciation review remain open; this checkpoint is not full speech-quality acceptance.

The pilot frame review exposed oversized default captions on a 540-pixel canvas. The pilot montage was manually fitted and inspected; resolution-aware caption defaults and a broader text-overflow gate remain part of the unfinished quality matrix. The 150-technique catalogue, Studio Cloud controls, complete agent acceptance and human beta also remain open.

The 0.1.14 checkpoint passed all 74 tests on Ubuntu 24.04, macOS 15 and Windows 2022: [CI 41742790243](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41742790243), commit `ed6db50`. Native model inference was measured separately on Linux; cross-platform CI uses explicitly controlled speech fixtures and real browser/media handling.

## Caption sizing follow-up (0.1.15)

New captions/titles and explicit text-preset changes now scale their font, outline, shadow and panel radius against the canvas's short edge, using the existing 1080-pixel preset as the reference. Loading or rendering an existing timeline does not rewrite its saved text properties. Manual font sizes remain preserved when applying a creative style.

An actual Chromium regression compares Ukrainian words at 1080×1920 and 540×960 for pop, marker and panel captions. The visible text bounds and line wrapping agree within 0.8% of the canvas; a deliberately oversized control fails the proportional-height check. This resolves the pilot's resolution-dependent default size. It does not replace full text-fit, platform-safe-area or text/media-overlap review.

All 75 tests across 17 files passed locally after this fix, including existing v1 render parity, style packs, HTML motion, speech Studio and Cloud fixtures. Cross-platform verification for 0.1.15 is tracked separately from the completed 0.1.14 matrix above.

All 75 tests subsequently passed on Ubuntu 24.04, macOS 15 and Windows 2022: [CI 41743768438](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41743768438), commit `862cfde`.

## Native speech validation work (0.1.16)

The Python adapter explicitly uses UTF-8 for piped Ukrainian output, including Windows. A separate manual three-OS workflow installs the actual pinned runtimes/weights and executes `scripts/speech-native.mjs`: voice → measured word transcription → revision-bound editable montage/ZIP → normalized MP4, plus a no-speech silence control. Its uploaded evidence records lexical differences and never labels pronunciation as human-approved.

The script and six lifecycle/browser fixture tests pass locally. Repeated native Linux takes produced 19–20 recognized words and 6 normalized differences against the 21-word script. These variable results keep the pronunciation-quality gate open. V4V currently consumes the separately verified 0.1.15 package, whose shared rendering/text code is unchanged here.

Actual pinned Piper/Whisper inference subsequently passed on Ubuntu 24.04, macOS 15 and Windows 2022 in [native CI 41745299457](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41745299457), commit `dd907f9`. Each run produced WAV, real word intervals, editable ZIP and normalized MP4; digital silence yielded zero words. The three stochastic takes had **7/21, 8/21 and 4/21 lexical differences**, respectively. These are not controlled comparisons of OS speech quality and do not pass pronunciation acceptance. Nine actual output frames were visually inspected; captions fit without colliding with the heading, but retain the recognizer's lexical errors. See the [machine-readable report](benchmarks/2026-11-04-speech-native-three-os.json). All 75 normal tests also passed on all three platforms in [CI 41745149540](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41745149540).

## Audio review and A/V matrix work (0.1.17)

Factory review now records an actual normalized WAV mix with trim/speed/fades and track state, its hash and measured loudness. A requested sound stream containing digital silence cannot pass review. MCP `preview_factory_audio` returns a bounded actual WAV excerpt for listening; changed audio evidence or a changed montage invalidates review. Release measures the encoded file's sound again. Non-silence never implies speech or correct pronunciation; reviewer-reported listening remains distinct from technical checks.

Factory tests exercise digital silence, a real sound file, tampering, stale revisions and bounded excerpts. The real stdio MCP scenario listens through the new tool before recording its explicitly simulated reviewer response and releasing an actual film. No human beta or pronunciation acceptance is claimed.

A separate `scripts/av-matrix.mjs` and manual three-OS workflow encode 32 files: four aspects × four frame rates × MP4/WebM. The authored source includes three synchronized flashes/tones, trim, speed 1.25, nonzero start and a split. Measurements use decoded samples and video presentation times; a deliberately delayed control must fail. Small canvases keep this correctness matrix practical; full-resolution performance, word alignment and platform-safe-area review are separate gates. See [A/V matrix](av-matrix.md).

The full local suite passed 75 tests with one failing new fixture argument (`-t .5`, unsupported by the installed FFmpeg). Changing that literal to `0.5` made all six real MCP/CLI tests pass. After adding sample-energy detection for sub-R128-window sounds, all twelve affected factory/MCP/audio tests passed, including a real 150 ms tone and digital silence; the suite now contains 76 tests. The video skill validates. The final Linux A/V matrix passed all 32 encodes with a maximum 0.588-frame difference; its 80 ms delayed control measured 4.95 frames. Three-OS results for this checkpoint are tracked independently.

All **76 tests** then passed on Ubuntu, macOS and Windows in [CI 41748085131](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41748085131), commit `c6c3397`. The separate [A/V CI 41748102766](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41748102766) passed all 96 encodes, with maximum measured difference 0.54 frames and 4.95-frame delayed controls. Downloaded reports and twelve inspected actual frames support this checkpoint; no human listening or beta acceptance is implied.

## Cloud Studio checkpoint (0.1.18)

Local Studio now discovers enabled image/video models and their actual input schemas, saves a planned scene before quoting, exposes shared credit ceilings, and submits only on an explicit priced action. The exact paid intent survives reload; local receipts can also be listed/retried through MCP. Polling stays at five seconds or more. Actual results attach through the shared revision guard; concurrent edits are retained. Authenticated Cloud credentials remain server-side, behind Studio session/Host/Origin checks.

All nine focused Cloud tests pass locally, including real Chromium, a lost paid acknowledgement followed by page reload, exact recovery with one fixture charge, malformed structured inputs, actual PNG import/hash and closing the budget. Browser output was visually inspected. These tests use a controlled HTTP provider and do not spend real credits. Full cross-platform verification for this checkpoint is recorded separately; the previous 0.1.17 matrix passed 76 tests on all three platforms. The V4V Cloud-shot convenience wrapper and other final acceptance work remain open.

The complete local 0.1.18 suite subsequently passed **78 tests across 17 files** in 108 seconds. Three-OS CI is still pending for this exact checkpoint.

The exact 0.1.18 commit `47cabaf` passed all **78 tests** on Ubuntu 24.04, macOS 15 and Windows 2022 in [CI 41751781915](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41751781915). Controlled Cloud tests and the real browser/media path passed; no paid provider was called.


## Technique catalogue checkpoint (0.1.19)

The separate **150-technique** collection now has original Ukrainian/English names, definitions, use cases, visual direction, constraints, bounded prompt variables and model-guide citations. Its ten categories cover camera, framing, angle, composition, lighting, optics, time, atmosphere, effects and transitions. Registered IDs are validated in shot, motion and factory storyboard data. CLI/local MCP expose discovery, prompts, editable examples and the canonical `v4v://techniques` resource.

Each pack contains a four-second silent 640×360/24 fps MP4, editable timeline, three sampled frames, poster, prompt, rubric, review and hash manifest. The native teaching renderer uses authored geometry, projection, seeded particles and time-driven composition; it is not a provider-generated clip, a physical lens simulator, or a generic effect on imported footage. Three actual frames per entry (450 total) were inspected by the coding agent. Review records explicitly distinguish this from continuous human playback, beta testing and AI-provider quality acceptance. All 150 MP4s decoded successfully: **14,400 frames and 600 seconds**; hashes and scope are recorded in [the Linux evidence](benchmarks/2026-11-04-techniques-linux.json).

Local validation passed **84 tests across 18 files** in 136.90 seconds: all installed packs and real probes, altered files/symlinks/unlisted code, every poster against the actual renderer, exact seek/split phase, measured camera behavior, four-aspect rendering, real stdio MCP/CLI parity, and the Studio gallery-to-editable-project path. The first focused browser test used a one-second poll shorter than the editor's existing 1.4-second autosave debounce; its bounded wait now matches the other Studio tests. Full library validation and static gallery build pass. A separately served `/kit/` gallery played its real video, built a custom prompt and fit 390-pixel width without JavaScript errors; screenshots were inspected. Video/style skills validate.

The exact new three-OS matrix and V4V package/route/MCP integration are tracked next. No paid model, external publishing or human beta is claimed by this checkpoint.

## Next.js package boundary (0.1.20)

The V4V production build caught an import preceding `"use client"` in the new CreativePanel. Local Studio/esbuild accepted the file, but Next correctly rejected the emitted ESM module. The directive now comes first. The package build checks emitted client modules for misplaced directives before bundling browser assets, so the same packaging regression fails locally and in CI. This patch does not change the reviewed 0.1.19 technique media; their original renderer hashes remain accurate. Updated host/browser checks are recorded after execution.

All 25 affected Studio, Cloud, style-library and technique tests pass on 0.1.20 in 79.37 seconds. A deliberately malformed emitted client module is rejected by the new build guard before bundling. The prior 0.1.19 full suite passed locally and on Ubuntu/macOS; the exact 0.1.20 three-OS run is the acceptance target for the package patch.

The 0.1.19 Windows CI failed after the Chocolatey feed returned HTTP 504: its install command reported success while installing zero packages, then tests correctly reported missing FFmpeg/FFprobe. Ubuntu and macOS passed. Windows setup now requires both actual executables, checks that they run and retries a missing install at most three times; it fails setup explicitly if the feed remains unavailable. All Windows workflows share this setup. This infrastructure failure is not recorded as a passed Windows test.

The exact package implementation and Windows setup passed [CI 41757523154](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41757523154), commit `950d23f`, on Ubuntu 24.04, macOS 15 and Windows 2022: **83 passed + 1 conditional skip**, 18 files on each OS. The skip is the root-only unsandboxed-capture refusal check; it passed in the full 84-test local root run. Earlier suite-size counts should not be read as evidence of that root-specific check executing on hosted non-root runners.

V4V now consumes 0.1.20 with technique media routes, gallery-to-private-project creation and the same MCP guide/prompt/example tools. Its 72 targeted tests, TypeScript and isolated standalone production build pass. The actual browser workflow passed in 53.25 seconds, including original MP4/ZIP/capture/HTML/style flows plus a technique example, a second study, reload and an actual eight-second 192-frame MP4 in Library. Four UI screenshots and the exported study frames at two/six seconds were inspected. V4V Cloud-shot/factory wrappers and the broader outstanding acceptance gates remain separate work.

## 0.1.21 — measured native text layout (2026-11-04)

Shared actual-font observer reports sampled glyph/panel bounds, assigned-box overflow, safe-guide violations, scaled size, long-word squeezing, conservative cross-clip overlap and opaque own-panel contrast. Studio has editable guides, seek-to-finding and explicit static-text fit proposals with undo. CLI `check-text`/`fit-text` and MCP `inspect_editor_text`/`propose_editor_text_fit` share Chromium measurement; neither edits or spends credits. Geometry/word movement, media backdrop contrast, motion/HTML text and audio-reactive amplitude retain explicit visual-review limits. See [the contract](text-layout.md).

Linux: full 89 tests in 19 files pass (146.99 s), including unchanged v1 render goldens, 12 fonts × 4 actual-pixel comparisons, overflowing Ukrainian text, animated/overlap/contrast negative controls, fit refusal, real stdio CLI/MCP parity, browser fit/save/undo. Both modified skills validate. This is a coding-agent technical review; no human beta or official platform safe-area approval is claimed. Three-OS CI is recorded after completion.

Three-OS acceptance: [CI 41762004020](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41762004020), code `2632002` + test-fixture correction `fa7a73b`, succeeds on Ubuntu, macOS and Windows. Each OS has **88 passed + 1 conditional skip**, 19 files. The skipped case requires root and passed in the local Linux 89-test run. Initial CI `41761284827` passed the new text tests everywhere but macOS exceeded a 10-second beforeAll while spawning FFmpeg to create a tiny capture PNG. The correction checks in the same original purple fixture and removes that unnecessary process; it does not change capture or renderer runtime behaviour. V4V 0.1.21 production/standalone browser also passed: 75 targeted V4V tests, TypeScript/build, fit/save/undo/redo/reload and a real 640×360, 30-frame MP4 in Library. The decoded fitted-title frame was visually inspected; guides are absent from export.

## 0.1.22 — V4V Cloud host integration (2026-11-04)

The shared Cloud panel supports owner-only hosts and revision-zero projects. A budget can only be created after the project is saved, so its recovery key survives the new-project remount. A confirmed failed receipt can explicitly prepare its matching queued shot for a new quote without another charge. The V4V host uses session authentication, its durable MongoDB shot receipt and the existing bounded credit ledger; local Studio keeps its environment-only API credentials.

All **90 local tests in 19 files pass**, 142.97 s. Ten Cloud tests include the existing real Chromium lost-acknowledgement/resolve flow and a new budget-key/failed-shot preparation scenario. Models remain controlled fixtures; no paid provider output or human creative acceptance is claimed. The V4V host has separate real-database concurrency/credit/media/ACL tests and production UI checks. The exact three-OS CI result is recorded after it finishes.

Commit `ee625ea` passes [CI 41765549280](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41765549280) on Ubuntu, macOS and Windows: **89 passed + 1 conditional root-only skip**, 19 files per OS. The root-only capture refusal check passed in the local 90-test run. Durations: Ubuntu 114.25 s, macOS 75.53 s, Windows 146.69 s.

## 0.1.23 — shared factory gates and verified V4V release (2026-11-04)

The nine-stage validator is now a browser-safe core function with explicit verified-artifact/project/evidence ports. Local FactoryStore and the V4V MongoDB coordinator use the same facts, assembly, audio, P0/P1 and judgement rules. All captured frames must be inspected. V4V assembly revision zero is valid; local ProjectStore revision semantics are unchanged. Shared local helpers render actual frame/audio evidence and fully decode the final MP4/WebM before release, checking dimensions, fps, duration, decoded frame count and required non-silent audio. Corrupt/truncated video and incorrect geometry have negative controls.

Full local verification passes **91 tests across 19 files**, 148.90 s, including six real factory tests. The video skill validates and describes local/V4V recovery without authorizing paid generation. V4V separately tests persistent owner-only runs, immutable operations, expired leases, actual PNG/WAV/MP4/WebM/ZIP, source/output tampering, bounded repairs, OAuth and session HTTP routes. Creative review values in those tests are controlled fixtures, not human beta acceptance. The exact three-OS CI and production host result will be recorded after execution.

Exact code `b4ce377` passed [CI 41770683927](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41770683927) on Ubuntu 24.04, macOS 15 and Windows 2022: **90 passed + 1 conditional root-only skip**, 19 files per OS. The skipped unsandboxed-capture refusal check passed in the local 91-test root run. Durations: Ubuntu 132.27 s, macOS 74.60 s, Windows 186.85 s. V4V consumes the 39,169,319-byte package with SHA-1 `f4b1e477ef8f0a85ca1b99e96c21ab6ee392cf44`.

## 0.1.24 — reference measurements and private portable styles (2026-11-04)

`style from`, seven local MCP tools and `v4v://reference-style` now support actual bounded video/image analysis, explicit sandboxed page capture, quantized RGB palettes, tentative cut/shot-length measurements, immutable PNG evidence and reviewed original profiles. Profiles embed only design parameters/review/provenance hashes in timeline v2, use bundled fonts, retain locks/brand precedence and round-trip through ZIP. Studio's shared Design panel imports, renders, applies, downloads and undoes them. Candidate rhythm never automatically retimes a montage. HTML packages retain their own reviewed composition.

Local build/typecheck and **97/97 tests in 20 files** passed (155.42 s). Six new tests exercise actual cuts/colors, flash rejection, still-source limitations, immutable retries, all-frame review/hash checks, tampering/root-escape/SSRF rejection, native profile pixels, ZIP without reference footage, actual MCP images/CLI and browser import/apply/download/undo. `/tmp/v4v-reference-profile-024.png` was visually inspected: the applied Ukrainian title/subtitle and the matching profile thumbnail render correctly. Existing v1, HTML, library, factory and export tests remain included in the full run.

An additional real 12-second original Paper Notes video was analyzed: 72 samples, source SHA-256 `294dc2c3e71efc8cd7d0d71c94b0fdedc815626d5cf989f769497916f7109fb2`. All five recorded frames and an additional 0.8 s frame were inspected by the agent. Palette measurement is useful; gradual scene changes were not detected as abrupt cuts. The source timeline has five 2.4 s scenes, so the single estimated 12 s interval is explicitly **not** accepted as one verified shot. A reviewed original profile was saved under `.cache/reference-demo/`; this is agent evidence, not human beta acceptance or complete motion-quality approval. See [workflow and limits](reference-styles.md).

Three-platform verification for code `bd01ddc`: [CI 41775325938](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41775325938) succeeded on Ubuntu, macOS and Windows: **96 passed + one conditional root-only skip**, 20 test files on each OS. The root-specific capture check was exercised in the local 97/97 run. Test durations: Ubuntu 158.31 s, macOS 77.55 s, Windows 194.44 s. The video skill validator also passed.

The agent-reviewed reference profile was then applied, with an explicit dry run, to a new original mixed native/HTML film. Actual export: **1080×1920, 30 fps, 3 s, 90 frames**, 125,195 bytes, SHA-256 `a96c229f6ff7787d094aaed71f3d99340e8374a815de97f5e817965687b97b88`, elapsed 10.879 s. Independent full FFmpeg decode confirmed all 90 frames. Native and HTML frames at 0.8 and 2.2 s were visually inspected; original Ukrainian headlines/subtitles are legible. Local artifacts: `.cache/reference-demo/original-film.mp4`, `profile.json`, `review.json`, `decode.json`, `film-frames/`. The 3 s piece checks rendering and portability, not a claim that this short pacing suits a finished editorial film.


## Ukrainian/English voice selection and actual speech timing (0.1.25)

Local speech now offers installed Tetiana (Ukrainian), compact Lada (Ukrainian), and LJ Speech (US English) through the same CLI/MCP service and Studio selector. Model/language mismatches are rejected. Omitted Ukrainian model selection preserves legacy receipt hashes and operation retries; English defaults to LJ Speech. Missing models never trigger inference-time downloads or silent fallback. Exact model bytes/hashes and original trainer/dataset attribution are recorded; weights and Python runtimes remain external.

All **98 tests across 20 files passed locally in 154.50 seconds**, including installed-voice discovery, language/default compatibility, actual persisted lifecycle and English selection → import → captions → reload in the browser with controlled inference fixtures. Runtime code: `a59b16d`. These fixtures are not pronunciation measurements.

A separate [real Linux model probe](benchmarks/2026-11-04-speech-languages-linux.json) created all three WAVs, 1080×1920 MP4s, portable ZIPs and nine inspected frames. Every encoded video decoded fully. Independent source-time resampling and 1 ms speech-envelope correlation measured **0 ms offset in all nine windows** after trim/start/speed; a deliberately delayed export measured **80 ms / 2.4 frames** in all three windows. Digital silence produced no words in either language. Lada/Tetiana/LJ Speech had **6/21, 5/21, 0/26** lexical differences respectively. No human pronunciation or phonetic-boundary acceptance is claimed. The local run began before the version bump; each artifact correctly records engine 0.1.24, while the separate CI runs target the exact committed 0.1.25 code.

The first expanded macOS probe exposed a 24 ms punctuation remainder after trimming. Timeline clips have a documented 40 ms minimum; the acceptance probe now records such omitted intervals explicitly and still requires exact order/times for every retained word and every expected interval of at least 40 ms. It does not pad/invent word times. Script correction: `8aa5dd5`; the original failed run is not counted as acceptance.


The final expanded [native CI 41778494793](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41778494793) passed on all three OSes at `8aa5dd5`: nine real 1080×1920 speech videos, full decodes, ZIPs, 27 measured speech windows at 0 ms offset, three detected 80 ms delay controls, and six no-speech controls. Downloaded MP4/WAV hashes match all 18 report values. Lada had 4–6/21 lexical differences; Tetiana 4/21; LJ Speech 0/26. [Durable measurements](benchmarks/2026-11-04-speech-languages-three-os.json) retain the actual transcripts and no-human-review flags. Standard [CI 41778055376](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41778055376) passed 97 tests plus one conditional root-only skip per OS (20 files); the skipped case passed locally under root. This is technical acceptance, not completion of the human beta or pronunciation review.

## 0.1.26 — agent acceptance and nested portable exports (2026-11-04)

Three actual agent-led stdio MCP scenarios reached all nine Factory stages and `completed`: original 35 s portrait idea/UI film, 20 s landscape product-page film from a real sandboxed V4V capture, and a 12 s square 60 fps montage of owned MP4/PNG files. Every recorded Factory frame was inspected; 168 decoded frames around cuts were reviewed, with full decode/timestamp checks for all 2,270 main-output frames. This is a disclosed decoded-sequence review, not human real-time playback or beta. The file montage needed one recorded typography/safe-inset repair. All three have MP4/ZIP/cover/REVIEW and source/fact/storyboard artifacts. See [Ukrainian acceptance report](agent-acceptance-uk.md) and [machine evidence](benchmarks/2026-11-04-agent-acceptance.json).

Three applied styles preserve timeline timing, copy, media and the actual Studio subtitle edit. Local ZIP → isolated V4V production UI → local MCP preserves both media hashes and every timeline field except the intentionally changed heading. The returned project has a new 720-frame MP4. 103 actual MCP calls, including four rejected requests, have verified response hashes. The raw evidence and deliverables are kept privately under `VideoModelProduct/tmp/ai-video-factory/acceptance-2026-11-04/`.

The walkthrough found a real ZIP export ENOENT for missing parent directories. MCP/CLI now create those directories; exclusive file creation and MCP root checks remain. A regression first reproduced the failure, then verified nested export/import, no overwrite and symlink escape refusal. Runtime commit `679296d`: **99 local tests in 20 files**, 158.73 s; [three-OS CI 41782390851](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41782390851) succeeds with **98 passed + one root-only skip** per OS. The root case passed locally. Ubuntu 171.33 s, macOS 82.58 s, Windows 139.54 s.

Fresh [M2 Pro benchmark 41783037177](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41783037177) on 0.1.26: **24.974 s at 1080×1920**, **13.928 s at 540×960** for the 35 s mixed HTML/native fixture; both targets pass. Apple M2 Pro (Virtual), 5 CPUs, 14 GiB; setup excluded, OS caches not cleared. Both actual downloaded videos match their hashes and decode to 1,050 frames. [Full measurements](benchmarks/2026-11-04-m2-pro-0.1.26.json).

A prepared 35 s project also rendered in a Linux network namespace with only loopback and no routes, without Cloud credentials. Its MP4 is byte-identical to the connected export. This confirms offline rendering after dependency/media preparation; capture/setup are separate. At this checkpoint, versioned safe-area profiles with an explicit reference size remained open; 0.1.27 below implements them. Human beta/pronunciation, full editorial acceptance and the separately budgeted AI-provider examples remain open. Stage 6 publication is not included.


## 0.1.27 — portable safe-area profiles and scene text measurement (2026-11-04)

A v2 project saves a versioned editorial or named custom destination guide. Four format presets have explicit reference canvases; `spec-portrait-1080` interprets the specification's 168–1330 px band on 1080×1920, proportionally 84–665 on 540×960. Side insets are editorial, not a current platform claim. Aspect mismatch produces P1. The revision-checked operation changes guides only; real native/HTML frames remain byte-identical and existing v1 defaults stay intact.

Studio saves profile selection, custom margins/minimum/destination, supports undo and reload; ZIP preserves the binding. CLI `safe-area profiles|set|clear`, MCP `get_safe_area_guide`, `v4v://safe-areas` and shared `set_safe_area_profile` expose one contract. Per-inspection options remain transient. Actual Canvas draw calls measure native motion glyphs (including technique blocks); HTML packages use isolated DOM line boxes with no media loads. Reports identify measurement methods, incomplete coverage and review limits for scene contrast, rotated/internal clipping, transitions, media text and browser placeholders. Font-size proposals remain limited to static native text.

Linux full suite: **104/104**, **22 files**, **170.72 s** (`/tmp/ovk-027-full-tests.log`). New coverage includes reference scaling/mismatch, immutable clip data, actual native/HTML pixels, animated off-canvas text, tiny labels, HTML clipping, no media requests, CLI/MCP discovery/write/revision parity, portable ZIP, browser save/undo/reload. Both changed agent skills validate. Three-OS CI [41787352293](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41787352293) passed for runtime `649bb49`: 103 passed + one conditional root-only skip on each OS, 22 files (Linux 165.32 s, macOS 83.12 s, Windows 207.66 s). The root-only capture case passed locally. V4V integration passed: 47 targeted tests / 9 files (86.24 s), a 17-test MCP subset rerun after a test type guard (5.73 s), root TypeScript, zero npm audit vulnerabilities, isolated production build, and a real standalone browser run (55.49 s; 57.03 s total). The browser saves/reloads the profile, preserves it through ZIP, and exports native/HTML/Pixelate, gallery examples and fitted text into Library. Vendor archive: 39,274,077 bytes, SHA-1 `b85027c7e27a6c9456ce9f19bc9ef459a4953f1d`. Runtime speech/A-V/M2 evidence was not rerun; those reports retain their original versions. The repository remains private.

The new inspector also audited all 30 bundled style examples and exposed previously unmeasured small labels and safe-area crossings. This is open content-layout work, not a failed renderer contract. See the [quantitative audit and repair requirements](scene-layout-audit-uk.md); prior frame review is not acceptance against these newly measured rules.

## 0.1.28 — explicit readable scene layout (2026-11-04)

`motion.layout` stores versioned clip-relative content insets and a visible minimum font size. A separate `set_scene_layout` operation applies or clears it without changing copy, media, timing, seed or keyframes. The full background/motif stays intact. Older scenes without the field retain the former renderer; removing it restores that composition. Studio offers a measured proposal, explicit apply, undo/redo and restore; CLI `fit-scene` and read-only MCP `propose_editor_scene_layout` share the same saved-guide contract. Moving/rotated geometry and unreadable overflow are rejected by the automatic proposal; changing the guide never refits existing content.

New authored templates opt in explicitly. All 30 style previews and five scene frames per style were regenerated and reviewed, with updated manifests and measured-layout evidence. Full decoding verifies 30 × 360 = 10,800 video frames. The actual Chromium audit passes 392 cases: 240 style/aspect/resolution combinations, eight UA/EN templates and 144 HTML/font/aspect combinations. Minimum measured size is 28 px per 1080 short edge. Native fitting preserves Ukrainian diacritics and side bearings. DOM measurement excludes invisible trailing wrap spaces; true clipped-word negative controls remain. Scene contrast still requires actual frame review.

168 old-project native/HTML PNG frames match 0.1.27 byte for byte, including animated fractional HTML widths and reverse seeks. New-layout tests cover actual pixels, long-text refusal, clipping, versions/locks, split continuity, Studio save/undo/redo/reload/restore, CLI/MCP parity, stale revisions and ZIP. See [audit evidence](scene-layout-audit-uk.md). This closes the measured example-layout gap; it does not claim human beta, pronunciation or paid AI-provider acceptance.

CI на macOS та Windows виявив інший автоматичний перенос заголовків Soft Spectrum і Dot Process: виміряні 422/423 px були майже на межі блоку 422,28 px. У двох авторських прикладах збережено явні переноси без зміни слів, повторно згенеровано MP4/кадри, виконано повний аудит 392 випадків та порівняння 168 старих кадрів. Рендерер і пороги pixel regression не послаблювали.

Local runtime verification: **109/109 tests in 22 files, 180.83 s**; after the two authored headline breaks, all six style-library tests passed again (37.41 s), all 392 layout cases and 168 legacy frames were rechecked, and all 30 final preview MP4s were fully decoded. Both changed skills validate. The static gallery was rebuilt from the final packs.

V4V consumes the final 0.1.28 archive: **38,551,157 bytes**, SHA-1 `9bd6cf5e14a846d31f8839b463b4e00fb6959134`. 48 unique targeted integration tests passed: 45 in the combined run and three unchanged reference tests in an isolated rerun after their setup hook exceeded ten seconds during concurrent dependency installation. TypeScript, zero-vulnerability npm audit and an isolated production build passed. The production-browser test passed in **70.38 s** (71.92 s total), exercising measured native/HTML scene proposals, explicit apply, undo/redo, persistence, ZIP, actual Library MP4s, Pixelate, gallery and static-text fitting. Actual screenshots were inspected. The existing live service was not rebuilt or deployed.

Fresh [0.1.28 M2 Pro benchmark](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41799390919): **28.949 s at 1080×1920**, **17.001 s at 540×960** for the 35 s mixed HTML/native composition with explicit scene layout. Apple M2 Pro (Virtual), five CPUs, 14 GiB. Both downloaded outputs match their SHA-256 and fully decode to 1,050 frames. Setup/capture/probing/project creation are excluded; OS caches were not cleared. [Machine report](benchmarks/2026-11-04-m2-pro-0.1.28.json).

Final [three-platform CI 41800368704](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41800368704), commit `ff9523d`: **108 passed + one root-only skip** in 22 files on each OS, then **392/392 actual scene measurements on each OS**. Linux 172.67 s, macOS 84.38 s, Windows 225.30 s for the tests. Downloaded full reports match their recorded hashes and share renderer SHA-256 `ef243691ad490a42e98ffe9b0597f2a4192ee8d448191e211f6cc34066acdbc5`. The root-only case passed in the local 109-test run. The preceding Windows run had one transcription lifecycle failure; its cause was not exposed by that assertion and is not claimed to be fixed. The assertion now includes job-error diagnostics, and the unchanged implementation passed the final run. The failed log is retained in the private evidence bundle.

The final local Studio on port 4260 is configured with the existing unprivileged capture worker and speech Python runtime. A fresh sandboxed public capture succeeded and its actual screenshot was inspected. `doctor` reports the configured capture capability and all render dependencies ready. This local setup is not a deployment of V4V or a public release.

## Three product categories and a concrete beta candidate (2026-11-04)

A requirement audit distinguished the three workflow scenarios from the separate plan §9 benchmark for advertisements in three product categories. Added original fictional stationery, food/drink packaging and home-lighting concepts, each with authored SVG assets, source-backed design observations, four editable scenes and a disclosed fictional label. `scripts/verify-product-categories.mjs` reproduces preparation, text measurements, actual render/decode and exact ZIP round trips without provider calls or rebuilding the renderer. [Machine report](benchmarks/2026-11-04-product-categories-0.1.28.json).

All three 18-second / 30 fps MP4s pass full decode: **1,620 frames**, at 1080×1920, 1080×1080 and 1920×1080. The agent inspected 108 decoded frames sampled at 2 fps, three full-resolution detail frames and all 12 scene previews. No measured text-size/box/safe-area findings; sampled contrast and composition were reviewed. Both source-image hashes and the entire timeline survive ZIP import unchanged. Actual stdio MCP discovery lists all three editable projects. These silent illustrated concept ads are not real product photography, AI-provider evidence or human creative acceptance.

The private V4V workspace contains `tmp/ai-video-factory/beta-candidate-0.1.28.zip`: the exact tested tarball, Ukrainian first-run instructions/protocol, three editable product examples, three original historical speech WAVs with source text/metadata and empty session/review sheets. All 62 ZIP entries passed CRC checks and embedded file-hash verification. A fresh npm directory installed the archive with zero audit vulnerabilities; CLI created/rendered a 20 s 540p project (600 fully decoded frames, 13.883 s), and the installed stdio MCP read the same revision. Only PATH/HOME were passed to those CLI/MCP processes. The host already had FFmpeg/Chromium: this is a package smoke, not a clean-OS or human-beta session. The candidate has not been distributed and records zero participants.

The same audit found a still-open functional requirement: plan §8 asks `/edit` to propose silence cuts. Current trim/split and manual volume controls do not implement measured pause proposals. This remains development work, independently of the external beta and budget gates; no all-technical-work-complete claim is made.


## 0.1.29 — measured pause proposals (2026-11-04)

Shared `remove_time_ranges` closes reviewed, frame-aligned intervals across all tracks atomically. Source audio/video trims, playback speed, word timestamps, motion time offsets and geometry-animation offsets survive slicing. Locked affected layers reject the operation. Intersected transitions and changed fades are reported for review. An entirely quiet source does not receive an applicable proposal. No clip schema change or paid inference is required.

Streaming source measurement preserves up to eight separate channels, uses 20 ms PCM windows, per-channel RMS and a peak guard, and retains configurable padding. Local Studio, CLI and actual stdio MCP use the same proposal. The V4V adapter uses project/media ACL, bounded private storage reads, rate limits and a revision/access recheck after analysis. The shared Audio panel supports interval selection, seek for listening, explicit apply and Undo/Redo. [English/Ukrainian contract](silence-cuts.md).

The first complete Linux suite passed 115 tests in 23 files (193.80 s). Further actual MP4 inspection exposed an extra final frame caused by accumulated fractional time arithmetic after a ripple cut. The operation now derives segment durations from their mapped end boundaries, with a dedicated regression assertion. A final synthetic source uses red/tone → blue/silence → green/tone, `trimStart=1` and `speed=1.25`. The edited MP4 fully decodes to exactly **80 frames**; green and tone resume at **1.066667 s**, with **0 ms measured difference**, and source bytes/timeline round-trip through ZIP exactly. This measures one synthetic boundary, not human speech quality. Reproduce with `node scripts/verify-silence.mjs NEW_DIRECTORY`; the three-OS workflow now runs this check and retains its artifacts.

Final [CI 41808621679](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41808621679), runtime commit `dd0c005`, passed on Linux/macOS/Windows: **115 passed + 1 root-only skip** in 23 files, followed by 392 scene measurements and the actual silence A/V acceptance on each OS. The root-only case passed in the local full run. All six downloaded artifact archives match GitHub SHA-256 digests, and the three final MP4s fully decode to 80 frames with 0 ms measured boundary difference. [Machine evidence](benchmarks/2026-11-04-silence-0.1.29.json). V4V passed **105 targeted tests**, TypeScript, zero-vulnerability npm audit and its isolated production build. Both production-browser scenarios passed in **49.02 s total**, covering private source upload, proposal/apply/undo/reload/ZIP and the existing composition/gallery/text/Library export workflow. The installed 38,589,393-byte archive has SHA-1 `2b0354afc1ac9005b0a3a763c830c18d3908711e`. The earlier 0.1.28 beta ZIP remains an immutable historical candidate; it does not contain this feature. Dynamic ducking, human beta/pronunciation and separately authorized provider examples remain open.

## Measured music automation checkpoint (0.1.30)

Shared v2 audio envelopes support actual voice/music measurements and explicit reviewed ducking. Studio, CLI and MCP return the measured original and proposed RMS balance without saving. Applying replaces prior selected music automation, retains gain/fades and survives ZIP, split, trim, seek and synchronized ripple cuts. The native mixer multiplies sample-level gain; Web Audio uses a separate gain node so visual fades remain unaffected. [Full bilingual contract](audio-ducking.md).

The full local Linux suite passed **122/122 tests in 25 files**, 205.17 s. New tests compare native and browser audio across a 30-second processing boundary, preserve saved offsets, exercise actual stdio MCP/CLI parity and Studio proposal/apply/Undo/Redo/reload. The four updated skills validate. The actual normalized MP4 fixture fully decodes to 120 frames: encoded voice/music margins **11.9805 / 11.9797 dB** against a 12 dB target; pause recovery **20.0066 / 20.0053 dB**. Repeating the proposal returns no operations. The synthetic tones do not certify speech intelligibility. Reproduce with `node scripts/verify-ducking.mjs NEW_DIRECTORY`.

V4V integration and three-OS acceptance are tracked separately below when completed; this local checkpoint does not claim their completion or human listening.


Final [0.1.30 CI 41814839678](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41814839678), runtime commit `7ee6f8479fa359e22cd09ad4e57b93176e8a5ea3`, passed on Linux/macOS/Windows: **121 passed + 1 root-only skip in 25 files** each, with the root-only case passing locally. Durations: 202.27 / 95.57 / 229.62 s. Each OS also passes all 392 text cases, the 80-frame silence A/V check and the new 120-frame normalized ducking MP4. Encoded voice/music margins range **11.927–11.986 dB**, pause recovery **19.980–20.011 dB**. Nine downloaded artifact archives match GitHub SHA-256; all six MP4s were fully decoded again. [Machine evidence](benchmarks/2026-11-04-ducking-0.1.30.json).

V4V passed **106 targeted tests in 13 files**, 87.43 s, TypeScript, zero-vulnerability npm audit and an isolated production build. **Three production-browser scenarios passed**, 67.29 s total: existing rendering/gallery/Library, pause review and music review, including an actual HTTP MCP measurement of private sources. Explicit apply/Undo/Redo/reload/ZIP, stale/origin rejection and unchanged zero-credit balance passed. The installed archive is **38,621,394 bytes**, SHA-1 `535e1d6ce6f2d0b398d9bf533db3824dcb248bf6`; upstream, installed and standalone runtime bytes match. The final CLI/stdio MCP subset passed **13/13**, 69.55 s, after guide updates.

A separate fresh npm-directory install of that archive rendered the 20-second 540p template in **13.796 s**, decoded all 600 frames and read the same project through actual stdio MCP with PATH/HOME only. FFmpeg/Chromium were already prepared; this is not a clean-OS or human usability result. The private 0.1.30 beta packet contains the exact package, explicit historical examples and the new synthetic audio example. It has not been distributed. Human beta, speech/editorial approval and separately authorized provider examples remain open; the stage 1–5 goal is not complete.

## Versioned agent guides (0.1.31)

Plan §7.1 now has dedicated shared `v4v://motion-api` and `v4v://troubleshooting` JSON resources with equivalent `get_motion_guide` and `get_editor_troubleshooting` tools. They include a version/engine version, actual core schemas, editable native/HTML examples, lifecycle/units and recovery for actual errors. Reading never edits, retries or spends. The general V4V MCP documentation also lists safe areas, measured text/scene proposals and music automation.

The local real stdio MCP/CLI suite passed **14/14** in **72.32 s**, including applying both guide examples, rendering actual native/HTML preview frames, generating a real revision conflict, reading its recovery guidance and confirming the saved project remains unchanged. Cross-platform and V4V verification for this exact checkpoint are recorded after their completion. Renderer/audio behavior is unchanged from 0.1.30; human beta and pronunciation/editorial/provider acceptance remain open.

The exact runtime commit `45295c7` passed [CI 41818400943](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41818400943): on each of Linux/macOS/Windows, **122 passed + one root-only skip**, 25 files. Each OS also passed 392 text-layout cases and actual 80-frame silence / 120-frame ducking acceptance. Nine downloaded artifact ZIPs match GitHub digests; six MP4s were fully decoded again. Root-specific capture behavior was previously exercised on 0.1.30 and is unchanged here.

V4V passed **56 MCP/OAuth tests**, TypeScript, production build and **one actual HTTP MCP test** applying/rendering both guide examples with a real private account, revision conflict and zero credits. Both resulting native/HTML frames were inspected. Installed package smoke: 600 decoded frames from a 20-second 540×960 reel in 14.566 seconds; fresh npm directory, existing FFmpeg/Chromium, no V4V credentials. The renderer and Studio bundles are byte-identical to 0.1.30. See [checkpoint evidence](benchmarks/2026-11-04-agent-guides-0.1.31.json).


## Hosted V4V binary MCP transfers (0.1.31 runtime unchanged)

V4V commit `676c18fd1b2ab0499b121e4ebdafe07c1d097320` adds a discoverable transfer guide/resource and binary ZIP import/export requests. Scoped short-lived tokens, live key/OAuth and project checks, revision checks during export, bounded reads, upload leases and recoverable stable project IDs prevent unbounded reads and duplicate imports after lost acknowledgements. Local filesystem tool contracts and the 0.1.31 package are unchanged; see [portable projects](portable-projects.md).

Verification: **92/92** V4V regression tests; after final bound/cancel handling, **8/8** focused tests; TypeScript and isolated production build pass. **2/2 actual HTTP MCP tests** (9.09 s) include local ZIP → private V4V → local Kit, byte-identical source media and equal timeline, one imported project after replay, revocation and zero credits. Actual preview frame inspected. This is a hosted adapter change, not a new Kit runtime or a public deployment. The geometric-mask/parallax work listed above and human/provider gates remain open.


## Geometric masks and layered parallax (0.1.32, verification in progress)

Circle, ellipse and rounded-rectangle masks follow clip transforms and apply after effects, before transitions. Shared `set_mask` operations, v2 promotion, audio/lock validation, inspector controls, discovery and motion-guide schemas preserve one timeline across GUI/MCP. Masks survive split/ripple and portable ZIP. Text inspection flags masked content instead of claiming it fits inside a curved shape.

Local targeted checks: **18/18** core/render/v1 regression tests, followed by **11/11** final mask/Studio tests after correcting the accessible select name and waiting for the editor's actual 1.4-second autosave. Native/HTML and Canvas-raster comparisons cover three shapes with no effect, blur and pixelate; seek/split are deterministic. The guide recipe's actual pixels move 10 px in the background and 40 px in the foreground between 1 and 3 seconds on a 500 px canvas. Real MP4s fully decode to 180 mask/transition frames and 120 parallax frames; the latter preserves the same measured shifts. These are technical fixtures, not human/editorial acceptance.

The full local suite, three-OS CI and exact V4V package integration are recorded after completion.


Final 0.1.32 runtime `34b9e10` passed **128/128** local tests (26 files, 244.15 s). [CI 41826879844](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41826879844) passed Linux/macOS/Windows: **127 passed + 1 root-only skip** each; root-only passes locally. Every OS also passes 392 text measurements, 80 silence frames, 120 ducking frames, 180 mask/transition frames and 120 parallax frames. All 12 downloaded artifact ZIPs match GitHub hashes; all 12 MP4s fully decode. Parallax remains exactly 10 px / 40 px between 1 and 3 seconds on a 500 px canvas in each encoded movie.

V4V runtime `d33ea82` passes **100/100** targeted tests, TypeScript, isolated production build and zero-vulnerability npm audit. A real production GUI + HTTP MCP case passes (15.95 s): mask controls, Undo/Redo/reload, revision conflict, private frames, ZIP and a fully decoded 120-frame MP4 saved once in Library, with zero credits. Separate real HTTP guide and binary-transfer cases pass. The initial browser assertion incorrectly expected a hosted capabilities field; it was corrected to the existing host contract. Frame review led to an explicit content-layout adjustment in the test scene, followed by a successful rerun; no runtime change was needed.

The exact 38,658,512-byte package (SHA-1 `7d051418d1ed26f1616f7c334219c812a703eacb`) matches installed/build/standalone runtime bytes. A fresh npm directory with prepared FFmpeg/Chromium renders 600 frames in 14.086 s and discovers mask/guide contracts through actual stdio MCP with PATH/HOME only. [Machine evidence](benchmarks/2026-11-04-clip-masks-0.1.32.json). The new private candidate is separate from previous archives; no distribution, public deployment, paid examples or human-beta completion is claimed.

## Own scenes and folder onboarding (0.1.33)

Styles now report their actual effect, seek an affected visible clip, and offer a separate path to create the user's scene. Empty projects select a look for future scenes without importing gallery media. Native and HTML scene choices open an explicit content form; only Add scene commits it. New fields are blank/empty instead of falling back to teaching slogans, and successful insertion seeks inside the added clip. Technique studies live under the explicitly labelled Learn entry. Existing examples and renderer defaults retain compatibility.

The source checkout includes original AGENTS.md/CLAUDE.md, Ukrainian first-run instructions, `npm run setup`, Studio/MCP shortcuts and a cwd-independent stdio launcher. A shell-capable agent can use CLI without registering MCP. Setup checks external Node/FFmpeg, installs pinned dependencies, builds and prepares Chromium; connecting MCP never installs packages. Optional V4V voice/transcription is documented as a two-server agent workflow, not a completed unified voice-provider UI.

Local checks: 26/26 Studio, actual MCP/CLI and agent-start tests passed after the final content correction (78.73 s). The earlier style/technique/Studio run passed 20/20. A fresh source folder containing a space completed setup without V4V credentials. The MCP launcher ran from another cwd and shared its workspace with CLI; a user-authored 3-second 540×960 MP4 rendered and fully decoded (90 frames, 3.438 s). This is technical acceptance, not a new human-beta session. Final host/CI results are recorded separately after completion.

Final runtime `e2b7300` passed [CI 41848040227](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/actions/runs/41848040227) on Linux/macOS/Windows: **130 passed + one root-only skip**, 27 files each. Text-layout, silence, ducking, masks and parallax acceptance also pass. V4V passed **88/88** targeted tests, TypeScript, an isolated production build, and a real browser case creating an own-content scene without demo assets, seeking it immediately, undoing/redoing/reloading and exporting one fully decoded 90-frame MP4 to Library with zero credits. The exact 38,677,385-byte tarball has SHA-256 `ec6c9f13979de1bd2a6638507c3546fff01b590fe7fbbb98e38689c76168e45f`; source, installed, build and standalone JS/CSS hashes match. See [machine evidence](benchmarks/2026-11-04-scenes-onboarding-0.1.33.json). Subsequent changes are onboarding instructions, a silent-MCP setup hint and verification records. This is not a public deployment or human-beta completion.

## Private HTTPS Studio and remote MCP test (4 November 2026)

At the user's explicit request, the unchanged 0.1.33 editor/renderer now runs behind an authenticated gateway on port 5173 at `https://h5173.kitpes.com`. The separate systemd service uses an unprivileged account, an isolated runtime and workspace, and autostart/restart. This is a private test deployment, not the public package launch or an update of the V4V production application.

The gateway exposes stateless Streamable HTTP, the existing tools plus remote workspace/export-link guides, and the same Studio projects. SDK-based OAuth provides discovery, DCR, PKCE S256, explicit browser consent, single-use codes, persistent hashed opaque tokens, refresh rotation and grant revocation. Browser login and the optional static MCP credential are separate. Origins, Host, request sizes, concurrent MCP calls and state-file placement are checked. A single owner controls the workspace; no multi-user isolation is claimed. [Setup and Claude web instructions](remote-studio-uk.md).

Verification: TypeScript and **5/5** focused integration tests, including real-browser consent. Actual HTTPS deployment checks discover 75 tools, complete browser login/consent and PKCE, create an original-content project, render a preview, export/download and fully decode a 3-second H.264 **540×960 / 90-frame** MP4. A separate actual HTTPS browser edit is read through MCP and Undo is persisted; the loaded timeline and preview were visually reviewed. Browser testing caught and fixed null form Origin under `no-referrer` and CSP blocking the registered callback redirect. The callback uses a synthetic client; the owner's actual Claude account connection remains theirs to perform. Paid calls: zero. [Evidence](benchmarks/2026-11-04-remote-mcp-5173.json).
