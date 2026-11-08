---
name: start
description: Guide a first Open Video Kit film from a product link, reference video or owned recording through an editable project and reviewed MP4. Use for onboarding or when the user needs help choosing a direction, not for installing unrelated software or developing the Kit source.
license: Apache-2.0
metadata:
  languages: uk,en
---

# Your first film

Use the user's language and existing brief. Call MCP `get_started`, or run `node dist/cli/index.js start --root .v4v --language uk` from the installed Kit. Add `--kind app|website|physical-product|service|personal-brand` when known and `--source-type product|reference|recording` for the chosen starting point. If the command is unavailable because setup is incomplete, follow the actual readiness checks in `AGENTS.md`; do not claim a renderer exists in a file-only chat.

Explain in two lines where the film will be made and which capabilities are ready. A local folder, local MCP and hosted V4V connector are different environments. Report an actual connected balance, or say it is unknown. Use the returned price states; quote voice, generated media and deep analysis before spending. Preserve an already approved budget and reuse successful outputs.

Ask only for missing essentials of the requested film using the production clarification guide: its purpose, audience, owned sources and relevant output choices. A recording may be a talk, lesson or story; a product film also needs product facts and the intended viewer action. Offer three directions from the original recipe library. Show up to three relevant examples only when their preview files exist; a recipe definition is not a rendered example.

- **Product or idea:** choose an original recipe, capture/import the user's media and propose three hooks backed by product facts.
- **Reference:** accept an authorized video file or direct media URL. A social post needs a saved file or the hosted phone-upload flow. Inspect measured frames and listen to the video before submitting a semantic review. Keep OCR, transcript and provenance private; remix the abstract recipe with original copy and the user's media.
- **Own recording:** inspect the actual recording, use genuine word timings for highlights, and preserve the speaker's meaning. Keep usable source footage instead of replacing everything with generated clips.

Follow [product-video](../product-video/SKILL.md) or [reel](../reel/SKILL.md) for assembly. Show what is said on each keyword and zoom into the real UI being discussed. Prepare a dry-run recipe proposal, apply it at the reviewed revision, then inspect frames, text layout, motion and audio. A passing checker alone is not creative approval.

Begin a durable `begin_video_guide` run (`v4v guide start`) and carry the existing factory stages for the user; `get_factory_guide` provides their contracts. Use `prepare_factory_review` and `preview_factory_audio` for actual evidence. After the first preview, offer 1–3 specific improvements with prices based on what you actually saw: a clearer UI crop, stronger opening, readable caption, suitable music or another aspect ratio. Offer `build_hook_variants` for three on-screen openings with the same body; it preserves the original narration. Record finding-based proposals with `offer_video_improvements` and the user’s selection or done with `choose_video_improvements`; the latter records intent and does not spend. Apply the user's chosen improvements and review again, for at most three rounds or until the user says done. Do not launch paid suggestions automatically.

For music, preview the three original free tracks with `list_music_tracks`, propose `add_library_music`, then measure actual voice/music ducking and listen. See [music](../../docs/music.md). New generated music requires a separate quote and authorization.

Finish with the MP4, portable editable project and reusable brand settings. Explain any real unresolved issue in the deliverable. Do not publish the film or contact other people merely because onboarding is complete.

For a new film or a creative re-edit, resolve all consequential missing production choices using get_started.videoBrief.productionQuestions; an existing recording is not automatically a targeted edit. Reuse supplied and confirmed answers. Ask only relevant blocking questions for a precise trim or correction. See docs/production-brief.md. For the video type, offer purpose and aspect ratio separately. Offer advertisement, presentation, podcast/interview, tutorial/workshop, Reels/Shorts, story/event, or a custom description. Do not force recordings into advertisements or shorten them without a request. Use get_started.videoBrief and plan_graphics_overlay to propose editable, content-specific panels and picture-in-picture; preserve supplied audio and avoid faces/subtitles.
