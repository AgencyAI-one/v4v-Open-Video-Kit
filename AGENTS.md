# Open Video Kit — instructions for the agent

This folder is a local video workshop. When the user asks for a film, create the film with the existing Kit; do not redesign its source code unless requested. Reply in the user's language.

## First run

For a person making their first film, use `skills/start/SKILL.md` and `get_started` (CLI: `node dist/cli/index.js start --root .v4v`). Explain where this agent can work, show three available examples/directions, and ask only for missing consequential production choices, including product/media/CTA details when relevant. Start from a product, reference or owned recording. Make the first film, inspect it, then offer specific priced improvements for at most three rounds or until the user says done. Return MP4, editable project and reusable brand settings. A proposal never authorizes a new paid action.

Read `START-HERE.uk.md`. Check `node --version`, FFmpeg/FFprobe and `node scripts/setup.mjs --check`. If dependencies or the build are missing, run `npm run setup` when setup is authorized. It installs locked npm dependencies, builds Kit, downloads Chromium if needed and runs doctor. Node 22+ and FFmpeg are external prerequisites; report an actual missing dependency and follow the user's machine permissions. Do not repeat setup when doctor passes or rebuild underneath active renders/Studio.

Opening the folder gives you instructions and code, not preinstalled tools. Do not claim a renderer is ready without doctor. A local agent with shell access may use the CLI directly; MCP registration is optional for this workflow. A file-only chat cannot execute local rendering.

## Clarify the intended result

For a new film or a substantial creative re-edit, follow `docs/production-brief.md` before assembly or paid calls. Existing footage does not settle the intended format, duration, style, captions, audio or output languages. Pass confirmed context through `get_started.creative_brief`, ask only consequential missing questions together and wait for answers. Do not convert a recording into a short vertical advertisement by default. A precise trim or correction keeps the current choices and needs only details required for that edit. Auto-approval of costs never supplies creative answers.

## Make the requested film

1. Read the relevant original skill under `skills/`: `video`, `product-video`, `reel`, `edit`, `style`, or `carousel`. Read `node dist/cli/index.js --help` and the corresponding guide. Use `.v4v` here as the default workspace in both CLI and Studio; set the same `--root` everywhere if the user chooses another directory.
2. Use the user's brief, text and permitted media. Create an empty project for a real film and add editable scenes with the user's content. Built-in `--template`, `style-example` and `technique-example` commands are demonstrations: do not present their sample slogans or geometric studies as the requested finished film. `apply-style` changes existing scene/text treatment; it does not generate footage or insert the gallery film.
3. Preserve revisions and manual edits. Use atomic CLI operations or the equivalent local MCP tools. Styles, Scenes, Effects and Animate share the same timeline. Scenes are editable blocks, not MP4 previews.
4. Inspect actual preview frames, check text/layout and listen to requested speech. Export the saved revision, poll a background job to completion and inspect the actual output. Return the MP4/WebM, editable project and relevant review. Do not substitute passing tests for viewing the requested film.

HyperFrames scenes: read `docs/hyperframes-uk.md` or MCP `get_hyperframes_guide`. Eight original bundled scenes use the actual HyperFrames runtime and SDK. Keep `motion.htmlPackageId` when editing props; use the existing revisioned operations. The 3D scene is a textured card, not a generated or imported 3D model. Arbitrary upstream HTML/JS and the full upstream catalogue are not installed. No HeyGen account or HyperFrames CLI is required for these local scenes.

## Optional V4V and speech

Local montage/render requires no V4V credentials. If the user chooses V4V for voice, transcription, images or video, use their connected V4V MCP: discover the current model/tool schema, quote, use the approved budget and reuse successful results. Import generated media or timed transcript into the local project; source words use source-time coordinates. Do not imply that local Piper/Whisper is mandatory. `docs/agent-start-uk.md` describes the two-server workflow and current limits. Keys belong in the environment, never in project JSON or chat.

No paid generation, automatic paid retries, publication or messages to others are implied by opening this folder. Preserve an existing explicit authorization; ask only for genuinely missing scope or budget. Never copy purchased Factory code, prompts or assets into this repository.

## Source development

Core/renderer/editor are shared with V4V. Keep v1 compatibility and use existing operations. For changes run `npm run typecheck` and the affected tests; browser flow changes need a real browser check. Keep user projects in `.v4v`, outputs outside tracked source, and never overwrite unrelated work. Shared guides belong in `docs/`.

For collage, continuous-camera, painted characters, motion design and launch treatments, read `docs/reviewed-libraries.md` and MCP `get_reviewed_library_guide` (CLI `libraries guide`). Use `plan_library_scene` with owned media and apply the returned revisioned operations. The 456 reference entries are metadata, not executable installed templates. Never run upstream scripts or import restricted source/assets. Inspect real frames.

Montage quality: read `docs/montage-quality.md` and `get_montage_quality_guide`. Plan real word beats, detect/rectify UI geometry without guessing coordinates, inspect one 8–12-frame contact sheet, and compare final narration with owned ASR evidence. Keep generated speech intact, preserve confirmed languages and dated facts, and report missing visual/audio evidence honestly.
