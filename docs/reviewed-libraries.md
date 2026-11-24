# Reviewed creative collections

These collections ship with Kit; no upstream repositories, installers, accounts or API keys are needed for local animation. They also appear in V4V Video Editor and Video Factory through the same versioned package.

## In the editor

Open **Creative → Libraries**. Choose a composition, enter your own headline and beats, select imported images/videos, set timing and placement, then add it to the current timeline. Native compositions cover paper collage, cutouts, a continuous camera, orbital stories, spring panels, particles, painted characters/dialogue, rhythm, presenter layouts, spatial captions, handwriting, painting, scrapbooks, paired screens, score notation, session stories, profile cards, website/product/code walkthroughs, launch sequences, sourced charts, timelines, depth carousels, aurora backgrounds and custom layers. They remain editable motion clips. A **16:9 only** badge identifies Launch sequence, Data story, Website showcase, Timeline steps and Profile card. CLI and MCP discovery expose their `requiredAspect` and return a validation message if the destination is incompatible.

The Styles tab includes ten original treatments: editorial-halftone, continuous-stage, elastic-lab, painted-story, rhythm-notes, presenter-frame, documentary-collage, product-cinema, launch-grid and aurora-depth. Effects include halftone, paper-texture, rgb-split, bloom and ink-outline. Transitions include brush-wipe, paper-tear and thirteen `hf-` shader transitions; the shader transitions require working WebGL and support output up to 4096 pixels per side. Preview and export use the same renderer. Unsupported WebGL produces a visible error: choose a native transition on that device.

**Plan with AI** saves the current project first. V4V opens Video Factory with an editable draft; standalone Kit prepares text to copy to a connected local agent. The handoff does not send the request, spend credits, upload originals or authorize future generation. Confirm missing creative choices before editing. Existing budget approval still applies only to its stated scope.

## Agent and MCP

1. Read `get_reviewed_library_guide` (resource `v4v://reviewed-libraries`) to discover exact schemas, source/license decisions and installed capabilities.
2. Read the current project, revision and actual media IDs. Clarify only consequential missing choices following `docs/production-brief.md`.
3. For ready compositions, call `plan_library_scene`. For a more specific visual direction, use `search_library_references` and `get_library_reference`, then build supported original `custom-layers`.
4. Apply the returned operations with `edit_editor_project` at that revision. The planning tool is read-only. Preserve manual edits, recording/audio, clip timing and confirmed language.
5. Inspect actual preview frames, fix layout/readability, export the saved revision and review the real result.

CLI equivalents:

```sh
node dist/cli/index.js libraries list
node dist/cli/index.js libraries guide
node dist/cli/index.js libraries references --query collage --limit 10
node dist/cli/index.js libraries reference aurora
node dist/cli/index.js libraries plan --root .v4v --project PROJECT --revision 3 --file scene-plan.json
```

Example `scene-plan.json` (supply your actual content):

```json
{"id":"own-title","start":0,"duration":4,"placement":"full","props":{"recipeId":"painted-character","title":"Our actual story","items":["An actual first point","An actual second point"],"emotion":"happy","tempo":108}}
```

Custom layers use at most eight distinct media IDs and accept at most 64 rectangles, ellipses, lines, polygons, text or owned images. Positions, dimensions, text lengths, opacity, colors and motion are bounded. Motion choices are still, reveal, spring, float, orbit, pulse and pan. Image nodes refer to owned media IDs; no URL/path is accepted. Project/bundle remapping preserves these references. Charts require values and their source. Thirty-one painted expressions use reviewed MIT sampling functions with deterministic timeline time.

## Product, app and lesson compositions

Choose **Product, app and lesson** in the Libraries collection filter. The [video recipes](../skills/v4v-video/SKILL.md) name the registered layouts, input requirements and review steps. Look up an individual layout with `get_creative_item`. Pass its data to `plan_library_scene` and apply the resulting operations at the saved revision. The local Studio accepts the same options in **Composition settings**.

The layout’s `props.editorial` can include normalized image-coordinate marks and dimension endpoints, optional count values, a focal point, card crops and timed icons. The planner resolves optional `wordIndex` cues using a saved `voiceClipId`. Image and video windows use owned media IDs in asset-slot order. Video advances at source time inside a cascade. Original assets and narration are preserved. With source dimensions, `plan_library_scene` reports crop warnings by annotation index. Move the image-coordinate points or change the focal point when an annotation falls outside the crop. Dimension labels stay near the visible line segment. Use `{value}` in a counter label to place the animated value. A label containing only the final measurement displays the changing value once. When a phone-feature mark is outside the detail crop, it stays on the overview screen.

## Source and capability boundaries

The 456 searchable registry entries are reference metadata, **not 456 executable templates**. No downloaded HTML, JavaScript, GLSL, shell, live coding, local-history scanner or untrusted agent instruction is executed. Only thirteen fixed, reviewed shader programs are selectable. Text is drawn as text, including HTML-looking input.

`onetake`, `motion-web`, `PDoomVideo` and the launch demo contribute no code, prompts or media: their visual capability categories have independent implementations. Permitted MIT/Apache adaptations keep license notices. Website demo permission is in its README. Third-party brand captures, songs, lyrics and assets are excluded. Full provenance is in `library/reviewed/provenance.json`; the security review is `docs/reviewed-libraries-security-2026-11-08.md`.

A depth card is not path tracing or a 3D model importer. Presenter layouts animate a supplied portrait; they do not synthesize a photoreal talking avatar. Visual tempo is not speech alignment or generated music. Use actual word timing for subtitles, user-supplied/cleared audio for a music film, and separately configured, explicitly approved services when generation is needed.

## Rebuild and verification

`npm run build` verifies hashes of the three reviewed adapted source files before compiling. It downloads nothing and runs no upstream installer. `npm run libraries:check` repeats the integrity check. Locked dependency installation is unchanged. Original demo assets/previews are included in the package; developers can reproduce them with `node scripts/build-reviewed-library.mjs` after building Kit. New upstream revisions require another explicit source/license review and updated hashes.
