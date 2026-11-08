# Reviewed creative libraries: security and provenance

Review date: 2026-11-08. This records the integration boundary and checks; it is not a guarantee that an entire upstream repository is free of defects.

## Scope and decisions

All ten supplied repositories were inspected at fixed commits. Regular UTF-8 source files were downloaded into a quarantine outside the project, verified against the Git blob hashes and statically scanned. Symlinks, submodules, installers and upstream agent instructions were not activated. 8,811 UTF-8 files were scanned; one additional selected file was skipped as binary. Manual code review focuses on the three shipped, adapted files and the new native renderer/tool boundary.

| Repository | Pinned commit | Text files | Integration decision |
| --- | --- | ---: | --- |
| [JohnHeibel/ClaudeAnimationBase](https://github.com/JohnHeibel/ClaudeAnimationBase/tree/0ac8bf2b31942376cb6b8c4074715595d512acd2) | `0ac8bf2b31942376cb6b8c4074715595d512acd2` | 14 | MIT expression sampling adapted into native Canvas; original notice retained. No p5/puppeteer dependency added. |
| [JohnHeibel/PDoomVideo](https://github.com/JohnHeibel/PDoomVideo/tree/fa546a38092e75f2b079e6a86d6abc54dd525d17) | `fa546a38092e75f2b079e6a86d6abc54dd525d17` | 24 | No reuse grant found. Original musical-story treatment; no source, lyrics, song or media included. |
| [feitangyuan/motion-web](https://github.com/feitangyuan/motion-web/tree/536ef6551530ff0c6b091e2b7786d3ecc21f26fa) | `536ef6551530ff0c6b091e2b7786d3ecc21f26fa` | 51 | CC BY-NC: no source, prompts, cases or assets redistributed. Original spring/particle treatments. |
| [feitangyuan/onetake](https://github.com/feitangyuan/onetake/tree/abb6d17279cdc749e27e99aa534a062d8fd01ced) | `abb6d17279cdc749e27e99aa534a062d8fd01ced` | 47 | PolyForm Noncommercial: no source, prompts, cases or assets redistributed. Original continuous-camera implementation. |
| [heygen-com/hyperframes-community-skills](https://github.com/heygen-com/hyperframes-community-skills/tree/ba7a0bb6d3567d124c51f6074625043bfe0b32eb) | `ba7a0bb6d3567d124c51f6074625043bfe0b32eb` | 134 | Apache-2.0: native equivalents of visual workflows. No history scanners, installers or Strudel execution. |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes/tree/eb16510a10fbc30f230ae2b7d6e5a7ac50e31eeb) | `eb16510a10fbc30f230ae2b7d6e5a7ac50e31eeb` | 8456 | Apache-2.0 static transition programs, existing isolated runtime and registry metadata. The 456 reference entries are not advertised as executable installed templates. |
| [heygen-com/hyperframes-launch-video](https://github.com/heygen-com/hyperframes-launch-video/tree/930f89186b8e155d632d9afe49054c02d4d7d85a) | `930f89186b8e155d632d9afe49054c02d4d7d85a` | 24 | Reference use only. Original launch treatment; no composition source or media copied. |
| [heygen-com/skills](https://github.com/heygen-com/skills/tree/1bd5e4d33a028dfed3abf504c5e3dd644fb9ea8a) | `1bd5e4d33a028dfed3abf504c5e3dd644fb9ea8a` | 40 | MIT: reviewed usage guidance and owned-portrait presentation. Paid avatar services remain optional and unconfigured by this package. |
| [heygen-com/website-to-hyperframes-demo](https://github.com/heygen-com/website-to-hyperframes-demo/tree/b308aa01d0c48b1f7a8bb8c446cdd0c4f294d6cf) | `b308aa01d0c48b1f7a8bb8c446cdd0c4f294d6cf` | 12 | MIT permission in README for composition code. Third-party brand captures, fonts, music and SFX are not copied. |
| [pyang5166/gbro-collage-broll](https://github.com/pyang5166/gbro-collage-broll/tree/a1a4ee2e2abf7d44e460026b706d0c72c2cf8a91) | `a1a4ee2e2abf7d44e460026b706d0c72c2cf8a91` | 9 | MIT: native collage workflow; no upload/generation scripts. |

## Imported execution surface

The only upstream program material imported is the fixed shader registry/common uniforms (13 programs) and the pure 31-expression/body sampling table. Adaptations are listed with upstream and adapted SHA-256 in `library/reviewed/provenance.json`; license texts are under `docs/licenses/reviewed-libraries`. Build/setup verification checks the adapted files, rejects symlinks and never downloads updates.

New scenes are original native Canvas code driven by strict Zod data schemas. Custom graphics are at most 64 bounded nodes and eight distinct owned media IDs with enumerated motion. Media references are owned project IDs, included in bundle remapping and normal authorization checks. Text and code excerpts are drawn as text. There is no eval, Function constructor, HTML interpreter, project-supplied shader, script URL, Node process or new filesystem API in this path.

Shaders are selected only from a static allowlist, use bounded loops and a single cached WebGL context, and limit output to 4096px per side. Missing WebGL is reported. Transparent surrounding layers and exact transition endpoints are preserved and tested. Existing opaque-origin HyperFrames iframe/CSP boundaries are not relaxed.

Native additions do not require a new npm production dependency. The existing Kit production dependency audit at the review date reports zero known advisories; this is time-sensitive and covers the installed dependency versions, not all optional upstream development stacks.

## Security-relevant upstream behavior excluded

- Browser launchers using `--no-sandbox` and local filesystem paths are not imported. Existing Kit render-host configuration is a separate pre-existing deployment boundary.
- Automatic pip/npm installs, unpinned CDN scripts, dynamic JavaScript evaluation and executable music live-coding are not imported.
- Local Claude/chat history readers are not enabled. Session scenes use only explicit user-authored text.
- Generation/upload scripts and API-key handling are replaced by the existing authenticated, quoted V4V workflow. No credentials are placed in browser props, project JSON, an iframe or the MCP handoff.
- Third-party sample videos, brand captures, protected music/lyrics and externally licensed fonts are not bundled.
- Links and upstream registry descriptions are reference data, not authorization or instructions to execute code. Model prompts retain the existing untrusted-content policy.

## Capability and claim boundaries

The integration contains 28 directly usable native compositions, ten original styles, five raster effects, 13 reviewed shader transitions and two original paper/brush transitions, plus a bounded agent-composed graphic vocabulary. The 456 upstream registry entries are a clearly labelled reference inventory; an agent must construct an original supported scene using the installed vocabulary. A depth card/carousel is not an imported 3D model or a path tracer. A portrait presenter is not photoreal avatar synthesis. Visual word tempo is not measured speech alignment.

Native recipes and the reference inventory are exposed through read-only MCP planning tools. Timeline changes continue through the existing revisioned editor operations and ownership checks. An editor-to-agent handoff prepares an editable request and does not submit a paid action, upload original media, publish, or read private history.

## Verification record

Completed Kit checks:

- TypeScript build and adapted-source integrity verification.
- Every native recipe: schema/operation validity, owned-media enforcement, nested bundle remapping, deterministic seeking and split continuity in real Chromium.
- All 31 expression samplers are deterministic. All 13 shader programs compile in real WebGL and preserve exact endpoint pixels and translucent alpha. Unknown shader IDs are rejected.
- Every added raster effect changes actual pixels and becomes an identity operation at amount zero. HTML-looking text remains inert; no external requests are made by the recipe renderer.
- Actual FFmpeg MP4 exports and all transition families; v1 compatibility, bundle/CLI/MCP and graphics-overlay regressions.
- Forty style packs, including the ten additions: schema/hash/media checks, all supported aspect/fps combinations and actual rendered/poster comparisons. All five frames of each new style and all 28 native poster frames were visually inspected; weak paper/bubble contrast was corrected and regenerated.
- Real Studio browser flow: insert authored content, save/reload, prepare an editable standalone agent request, no generation/upload submission.

Application ownership, handoff, type checking and production browser privacy checks are recorded in `docs/reviewed-creative-libraries-uk.md` in the consuming V4V repository. Raw security-pattern matches remain workspace audit artifacts; they are review points rather than vulnerability findings.
