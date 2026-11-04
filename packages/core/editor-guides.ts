import { z } from "zod";
import { ENGINE_VERSION } from "./version.js";
import { clipSchema } from "./schema.js";
import { motionSchema, animationSchema, effectSchema, transitionSchema } from "./creative-schema.js";
import { clipMaskSchema } from "./clip-mask.js";
import { HTML_MOTION_PACKAGES } from "./html-motion.js";

/** One versioned contract for both hosts; examples are ordinary editable operations. */
export function getMotionGuide() {
  return {
    version: 1, engineVersion: ENGINE_VERSION, resource: "v4v://motion-api", tool: "get_motion_guide",
    title: "Motion scenes and rendering", titleUk: "Motion-сцени та рендер",
    units: { timeline: "Seconds from project start.", motionTime: "Clip-local timeline seconds plus preserved motion.timeOffset after slicing.", trimStart: "Source-media seconds; source time = trimStart + local timeline time * speed.", geometry: "x/y/width/height are fractions of the output canvas; rotation is degrees.", fontFloor: "Scene layout minFontSize is pixels per 1080-pixel output short edge." },
    discovery: { blocks: "search_creative_library(kind=block), then get_creative_item(kind=block,id) for the exact props schema.", treatments: "Discover registered style/effect/animation/transition IDs; get_creative_item returns their schemas and limits.", htmlPackages: HTML_MOTION_PACKAGES },
    schemas: { mask: z.toJSONSchema(clipMaskSchema), motion: z.toJSONSchema(motionSchema), animation: z.toJSONSchema(animationSchema), effect: z.toJSONSchema(effectSchema), transition: z.toJSONSchema(transitionSchema) },
    hostLifecycle: {
      implementation: "@v4v/open-video-kit/renderer/html-motion exports createHtmlMotion for the reviewed built-in DOM packages.",
      prepare: "prepare(): Promise<void> loads the required bundled font before rendering.",
      renderAt: "renderAt(time, width, height): Promise<void> draws the requested deterministic local scene time at pixel dimensions supplied by the compositor.",
      dispose: "dispose(): void releases the scene DOM. The shared compositor owns layer order, transitions and effects.",
      agentBoundary: "Agents author registered JSON props and operations. Timeline JSON cannot register code, execute HTML/JS, load remote packages or install a custom renderer.",
    },
    workflow: [
      "Read the saved project revision and discover the selected block's actual props schema.",
      "Use add_clip or update_clip with kind=motion. Creative operations promote v1 to v2; do not manually downgrade a creative project.",
      "For HTML, choose htmlPackageId and its matching blockId. Native blocks omit htmlPackageId. Use actual asset IDs for mediaAssetId.",
      "Apply masks/effects/keyframes/transitions through their shared operations. set_mask takes a geometric mask or null to clear it; get_creative_item(kind=effect,id=mask-circle|mask-ellipse|mask-rounded-rect) gives the schema. Frame time is explicit; preserve sourceDuration/timeOffset after split or ripple edits.",
      "Save a matching safe-area profile, request propose_editor_scene_layout, then explicitly apply its operations at that revision. A profile alone never changes rendered pixels.",
      "Run check_editor_project and inspect_editor_text, inspect actual preview frames at several times, then review the exported motion. Static frames alone cannot certify motion or audio quality.",
    ],
    examples: [
      { id: "native-title", description: "Four-second native title / Нативний титр", operations: [{ type: "add_clip" as const, clip: clipSchema.parse({ id: "guide-native-title", trackId: "visual", kind: "motion", name: "Native title", start: 0, duration: 4, motion: { blockId: "title", seed: 7, props: { title: "Власна історія", subtitle: "Your editable story", label: "V4V" } } }) }] },
      { id: "html-list", description: "Four-second reviewed HTML list / HTML-список", operations: [{ type: "add_clip" as const, clip: clipSchema.parse({ id: "guide-html-list", trackId: "visual", kind: "motion", name: "HTML list", start: 4, duration: 4, motion: { blockId: "list", htmlPackageId: "feature-columns", seed: 7, props: { title: "Три кроки", items: ["Матеріали", "Монтаж", "Перевірка"] } } }) }] },
    ],
    masks: { units: "x/y/width/height are fractions of the clip box. Bounds stay within 0..1; corner radius is a fraction of the shorter mask edge.", order: "Content and effects, then mask, then transitions. Mask follows clip keyframes, rotation and scale. No audio change.", limitations: "One static circle, ellipse or rounded rectangle per visual/text clip. No feather, inversion, freeform paths, tracking or animated mask geometry. Text inspection flags manual mask review." },
    recipes: { parallax: {
      description: "Four-second two-layer parallax / Два шари з різною швидкістю. Use unique clip IDs and matching unlocked visual/overlay tracks; start with an empty project.",
      operations: [
        { type: "add_clip" as const, clip: clipSchema.parse({ id: "parallax-back", trackId: "visual", kind: "motion", name: "Parallax background", start: 0, duration: 4, x: -.06, y: -.05, width: 1.12, height: 1.1, motion: { blockId: "background", styleId: "blueprint-lines", props: {} }, animations: [{ property: "x", keyframes: [{ time: 0, value: -.06 }, { time: 4, value: -.02 }] }] }) },
        { type: "add_clip" as const, clip: clipSchema.parse({ id: "parallax-front", trackId: "overlay", kind: "motion", name: "Parallax foreground", start: 0, duration: 4, x: .12, y: .2, width: .6, height: .6, mask: { shape: "rounded-rect", radius: .15 }, motion: { blockId: "background", styleId: "soft-spectrum", props: {} }, animations: [{ property: "x", keyframes: [{ time: 0, value: .12 }, { time: 4, value: .28 }] }] }) },
      ],
      review: "At 1 s and 3 s, background displacement is 2% of canvas width; foreground displacement is 8%. Inspect actual frames/film and edges. This is authored 2D layer motion, not depth reconstruction from a photograph.",
    } },
    limits: [
      "Unknown block/package IDs or mismatched HTML block IDs are validation errors. Read the returned error; do not substitute an unrelated scene silently.",
      "Native and HTML preview/export share the composition host. Browser export requires compatible Chromium/WebCodecs; otherwise use the local or V4V background renderer.",
      "The registered HTML packages support effects and transitions through bounded raster proxies where needed; proxy backing size is at most 4096 pixels per axis.",
      "Missing bundled fonts/glyphs and unsupported geometry need explicit repair. Text inside image/video assets, rotated clipping and scene contrast still need frame review.",
    ],
    mutation: "Reading this guide neither saves a project nor spends credits. Applying examples requires the current revision and write access.",
  };
}

/** Diagnostic guidance only: never execute a repair, retry or paid action by reading it. */
export function getEditorTroubleshooting() {
  return {
    version: 1, engineVersion: ENGINE_VERSION, resource: "v4v://troubleshooting", tool: "get_editor_troubleshooting",
    title: "Editor diagnostics and recovery", titleUk: "Діагностика й відновлення редактора",
    firstSteps: ["Record the actual error code/message, engine version, project ID/revision and export/attempt ID. Redact API keys, cookies and signed URLs.", "Local setup: run v4v doctor --json. V4V: read get_editor_capabilities and the current job before retrying.", "A successful command or non-empty waveform is not creative, pronunciation or intelligibility acceptance."],
    cases: [
      { id: "revision", codes: ["CONFLICT"], titleUk: "Конфлікт ревізії", action: "Read the current project, compare the intended changes and reapply only those changes at its revision. Preserve unrelated edits; do not overwrite with an old complete timeline." },
      { id: "media", codes: ["MISSING_ASSET", "FILE_NOT_FOUND", "NOT_FOUND"], titleUk: "Недоступне джерело", action: "Inspect get_editor_media and project access. Restore/import the authorized actual source or reopen the complete ZIP. Refresh cloud media through its stable ID; an expiring signed URL is not asset identity. Do not fabricate footage." },
      { id: "validation", codes: ["INVALID_INPUT"], titleUk: "Некоректний монтаж", action: "Read field-level details, installed schemas and actual source duration. Correct unknown IDs, trim/speed beyond source bounds, locks or unsupported geometry. Unknown future timeline versions require a compatible engine, not removal of their fields." },
      { id: "runtime", codes: ["UNSUPPORTED_CAPABILITY"], titleUk: "Бракує runtime", action: "Check doctor output. Install Node 22+, FFmpeg/FFprobe with the requested encoders and Playwright Chromium. V4V_FFMPEG, V4V_FFPROBE and V4V_CHROMIUM select installed binaries. Missing browser WebCodecs may be handled by a local/server export." },
      { id: "render", codes: ["RENDER_FAILED", "RENDER_TIMEOUT"], titleUk: "Помилка рендера", action: "Read the saved render/job error and frozen snapshot. Check fonts, media, geometry, audio profile and resource limits. Repair the identified cause, save a new revision when content changed, and explicitly retry a failed export. Do not disable checks merely to obtain a file." },
      { id: "fonts", codes: [], titleUk: "Шрифт або гліф", symptom: "Missing font, glyph, SHA-256 verification or font-readiness error.", action: "Use a bundled font covering the required Latin/Ukrainian glyphs; restore modified/missing package font files. Re-run text inspection and actual frames. Do not claim portability after a silent system-font substitution." },
      { id: "text", codes: ["SAFE_AREA_ASPECT"], titleUk: "Текст і безпечні зони", action: "Select a profile matching the canvas. inspect_editor_text measures saved content; propose_editor_text_fit or propose_editor_scene_layout returns an explicit repair to review before applying. Guides alone do not reflow content; do not silently change wording or shrink below the readability floor." },
      { id: "audio", codes: [], titleUk: "Паузи та баланс музики", symptom: "No sustained voice activity or proposed balance below target.", action: "Verify selected source clips, mute/hidden/volume state, source timing and threshold. Listen before selecting quiet cuts. For ducking inspect comparison/after/targetMet and the maximum reduction; recalculate after voice timing/level or music-placement changes. RMS does not prove intelligibility." },
      { id: "access", codes: ["FORBIDDEN", "INVALID_API_KEY"], titleUk: "Права доступу", action: "Check the authenticated account, owner/read/write access and OAuth scopes. Reconnect only with the permissions needed for the requested action. A reader may inspect but cannot save. Do not copy private sources through a different account to bypass access." },
      { id: "capacity", codes: ["RATE_LIMITED", "RATE_LIMIT_EXCEEDED"], titleUk: "Ліміт запитів", action: "Respect retry_after_seconds where returned and poll existing jobs no more often than their documented interval. Reuse the same durable operation ID; starting another job does not resolve a limit." },
      { id: "cloud", codes: ["CLOUD_ERROR"], titleUk: "Відновлення Cloud", action: "Read the existing shot attempt/task. After an unknown submission recover the same request and idempotency key; do not buy a replacement. New generation needs the already approved budget and a current server quote. If budget enforcement is unavailable, continue local work with actual files or labelled placeholders." },
      { id: "cancelled", codes: ["CANCELLED"], titleUk: "Скасована робота", action: "Respect the cancellation. Do not automatically restart an explicitly cancelled export or generation. Completed files and the saved project remain separate from a new attempt." },
    ],
    errorEnvelope: { isError: true, structuredContent: { error: { code: "CONFLICT", message: "Project changed. Read its current revision before editing." } } },
    related: { editor: "v4v://video-editor", motion: "v4v://motion-api", safeAreas: "v4v://safe-areas", localCloud: "v4v://cloud" },
    mutation: "Reading this guide performs no diagnostic process, project edit, export, generation, notification or credit reservation.",
  };
}
