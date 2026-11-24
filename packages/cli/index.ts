#!/usr/bin/env node
import { getMontageQualityGuide, planMontageBeats, montageBeatSchema, compareNarrationText, voiceComparisonSchema } from "../core/montage-quality.js";
import { styleColorsSchema } from "../core/creative-schema.js";
import { previewProjectStyle } from "../local/style-preview.js";
import { analyzeProjectUi, rectifyProjectUi, detectProjectScenes } from "../local/montage-inspection.js";
import { editorialAnimationSchema, planEditorialAnimation } from "../core/editorial-animation.js";
import { getReviewedLibraryGuide, LIBRARY_RECIPES, REVIEWED_SOURCES, searchReviewedReferences, getLibraryReference } from "../core/reviewed-libraries.js";
import { planLibraryScene, libraryScenePlanSchema } from "../core/library-scene-plan.js";
import { techniqueExampleTimeline } from "../core/technique-example.js";
import { techniquePrompt, techniquePromptSchema, getTechniqueGuide } from "../core/techniques.js";
import { V4VCloudClient, CloudAttempts, getCloudGuide, generationRequestSchema, shotSubmissionSchema } from "../cloud/index.js";
import { SpeechService, SPEECH_MODELS, setupSpeech, installSpeechModel, getSpeechGuide } from "../speech/index.js";
import { ENGINE_VERSION } from "../core/version.js";
import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { emptyTimeline, parseCaptionImport, timelineSchema } from "../core/schema.js";
import { ASPECTS, demoTimeline } from "../core/templates.js";
import { creativeLibrary, creativeStyle, searchCreativeLibrary } from "../core/library.js";
import { checkTimeline } from "../core/check.js";
import { getSafeAreaGuide, safeAreaProfileSchema } from "../core/safe-area.js";
import { layoutOptionsSchema } from "../core/layout.js";
import { inspectProjectText } from "../local/text-layout.js";
import { inspectProjectSilence } from "../local/silence.js";
import { silenceOptionsSchema } from "../core/silence.js";
import { duckingOptionsSchema, duckingSelectionSchema } from "../core/ducking.js";
import { inspectProjectDucking } from "../local/ducking.js";
import { ProjectStore } from "../local/project-store.js";
import { atomicWrite, inside, jsonBytes, readJson } from "../local/files.js";
import { errorResult, KitError } from "../local/errors.js";
import { renderAudioProject } from "../local/audio-export.js";
import { renderProject, snapshotProject } from "../local/render.js";
import { cancelExport, getExport, startExport, startHookExport, LOCAL_EXPORT_FORMATS } from "../local/jobs.js";
import { doctor } from "../local/doctor.js";
import { serveMcp } from "../mcp-local/server.js";
import { startStudio } from "../local/studio-server.js";
import { exportProjectArchive, importProjectArchive } from "../local/bundle.js";
import { capturePageForHost } from "../local/capture-host.js";
import { captureOptionsSchema } from "../local/capture.js";
import { captureLibraryPost, captureProjectPost } from "../local/capture-post.js";
import { captureProjectSources } from "../local/capture-project.js";
import { buildProjectKeywordScenes, importProjectBrandFont } from "../local/product-scenes.js";
import { keywordScenePlanSchema } from "../core/keyword-scenes.js";
import { randomUUID } from "node:crypto";
import { FactoryStore } from "../local/factory.js";
import { getFactoryGuide } from "../core/factory-guide.js";
import { installStylePack, validateStylePack, createStyleExample } from "../local/style-packs.js";
import { getCreativeItem, getStyleFormatGuide } from "../core/creative-item.js";
import { planStyleApplication } from "../core/style-pack.js";
import { ReferenceStyleStore } from "../local/reference-style.js";
import { MUSIC_TRACKS, addMusicInputSchema } from "../core/music.js";
import { addLibraryMusic } from "../local/music.js";
import { BrandKitStore } from "../local/brand-kits.js";
import { compareReferenceRecipe, referenceComparisonInputSchema } from "../local/reference-comparison.js";
import { getLocalStarted } from "../local/agent-guide.js";
import { getStartedInputSchema, startingPathSchema } from "../core/agent-guide.js";
import { PRODUCT_HOOKS, getProductHook } from "../core/product-hooks.js";
import { hookVariantsInputSchema } from "../core/hook-variants.js";
import { buildHookVariants, getHookBatch } from "../local/hook-variants.js";
import { ProductRecipeStore } from "../local/product-recipes.js";
import { listProductExamples, createProductExample, productExampleKind } from "../local/product-examples.js";
import { recipeRemixInputSchema } from "../core/recipe-remix.js";
import { getReferenceVideoGuide } from "../core/reference-video.js";
import { getReferenceGuide } from "../core/reference-style.js";

const HELP = `v4v — Open Video Kit ${ENGINE_VERSION}

  start [--kind app|website|physical-product|service|personal-brand]
        [--source-type product|reference|recording] [--language en|uk]
        [--request-kind production|creative_edit|targeted_edit] [--video-type TYPE]
        [--aspect 9:16|16:9|1:1|4:5] [--creative-brief JSON]
  init [project-id] [--template product|reel|video] [--title text] [--language uk|en]
  list | get --project ID
  media FILE --project ID --revision N
  update --file timeline.json --project ID --revision N
  edit --file operations.json --project ID --revision N
  captions FILE --project ID --revision N [--source-clip ID]
  apply-style STYLE --project ID --revision N [--colors style|brand] [--dry-run]
  add STYLE                         install a bundled style and example locally
  technique-example ID             create an editable original teaching study
  technique-prompt ID [--file JSON]  build a prompt without calling a model
  technique-guide                   technique schema, sources and limitations
  style-example STYLE               create an editable project with original media
  style-check DIRECTORY             validate pack files, hashes, schema and preview
  style-guide                       read the community format and schema
  style from FILE|URL --id ID [--source-type video|image|page]
  music list | add ID --project ID --revision N [--file options.json] [--apply]
  brand-kit list | get ID [--output FILE] | import --file FILE
  brand-kit save --id KIT --project ID --revision N [--title NAME]
  brand-kit apply ID --project ID --revision N [--apply]
  guide start --id RUN --request TEXT [--source-type product|reference|recording]
  guide get|metrics | offer|choose --run RUN --revision N --file JSON [--operation ID]
  hooks list | get ID                original bilingual hook library
  examples list | create ID --kind hooks|recipes  reviewed films and editable examples
  hooks build --id BATCH --project ID --revision N --file hooks.json [--apply]
  hooks get-batch BATCH | export BATCH [--retry-failed]
  recipe list | guide               original product structures and reference workflow
  recipe from FILE|DIRECT_URL --id ID [--source-url SOCIAL_LINK] collect evidence for an agent-reviewed video recipe
  recipe compare RECIPE --reference-id ID --project ID --revision N --file clip-ids.json
  recipe review REFERENCE --file review.json
  recipe get ID [--reference-id ID]  read portable recipe (no reference content)
  remix --recipe ID --project ID --revision N --file bindings.json [--apply]
                                    defaults to dry run; --dry-run is also explicit
  style get ID | frame ID --time SECONDS [--output frame.png]
  style preview STYLE --project ID --revision N --output DIR [--colors style|brand]
  style review ID --file review.json [--output profile.json]
  style apply ID --profile-id PROFILE --project ID --revision N [--dry-run]
  style profile ID --profile-id PROFILE [--output profile.json]
  style guide                       measurements, review and portable profile schema
  item ID --kind style|block|effect|transition|caption
  library [query]                   discover built-in creative capabilities
  capture-post URL [--project ID --revision N] [--output DIR] [--max-images N] [--max-sections N]
  capture URL [--output DIR] [--project ID --revision N] [--device desktop|mobile] [--viewport WIDTHxHEIGHT]
  brand-font ID --revision N --file font.woff2|captured-font.json [--family NAME] [--license TEXT]
  keyword-scenes ID --revision N --file plan.json [--dry-run]
  check --project ID
  safe-area profiles                discover versioned guides and custom schema
  safe-area set PROFILE --project ID --revision N
  safe-area set --file profile.json --project ID --revision N
  safe-area clear --project ID --revision N
  check-text --project ID --revision N [--file options.json]
  fit-scene CLIP --project ID --revision N   scene content proposal; saved guide
  fit-text CLIP --project ID --revision N [--file options.json]   proposal only
  silence-cuts CLIP --project ID --revision N [--file options.json]   measure & propose; no edit
  duck-music --file request.json --project ID --revision N   measured proposal; no edit
  snapshot --project ID --revision N --output DIR [--times 0,1.5,3]
  render --project ID --revision N --output film.mp4 [--format mp4|webm]
  export --project ID --revision N [--format mp4|webm]   background render
  job EXPORT-ID | cancel EXPORT-ID
  factory init --request TEXT [--id RUN]
  factory guide                     schemas, stages and review contract
  factory get --run RUN
  factory submit --run RUN --revision N --operation ID --file stage.json
  factory preview --run RUN --revision N --operation ID
  factory repair --run RUN --revision N --reason TEXT [--stage assembly]
  factory release --run RUN --revision N [--format mp4|webm]
  bundle export --project ID --output DIR|project.v4v.zip
  bundle import DIR|project.v4v.zip [--id ID]
  cloud guide | models [MODEL] | balance
  cloud quote --file request.json    validate inputs and quote; no generation
  cloud budget --title NAME --credits N --operation ID
  cloud budget-get BUDGET | budget-close BUDGET
  cloud submit --file shot.json      PAID; explicit quote, budget and stable operation
  cloud get OPERATION | resolve OPERATION --revision N [--file-id ID]
  speech guide | models | status
  speech setup [--python python3]    explicitly install isolated Python dependencies
  speech install MODEL              explicitly download pinned model weights
  speech voice --file request.json  start local Ukrainian/English TTS; no credits
  speech transcribe --file request.json --project ID --asset-id ID
  speech get RUN | cancel RUN        durable local CPU inference
  speech attach RUN --project ID --revision N
  speech captions RUN --project ID --revision N --source-clip ID
  montage guide|animate|beats|ui|rectify|scenes|compare-voice  quality tools (montage guide for inputs)
  libraries list|guide|references   discover reviewed native compositions
  libraries reference ID           read a reference; does not execute its code
  libraries plan --file JSON       plan native operations (--project, --revision)
  doctor                            check Node, Chromium, FFmpeg and fonts
  studio [--port 4242]              start the local browser editor
  mcp                               start MCP on stdio

Global: --root DIR (default ./.v4v or V4V_KIT_ROOT), --json, --help, --version.
Init: --file timeline.json, --aspect 9:16|16:9|1:1|4:5, --fps 24|25|30|60,
      --size WIDTHxHEIGHT, --style STYLE.
Render: --overwrite, --source-levels (default normalizes audio to -14 LUFS), --timeout SECONDS.
Local writes require the current revision; local edit/render need no account or credits.
Cloud is optional: set V4V_API_KEY in the environment; a key is not payment approval.
`;
const stringOptions = ["kind", "root", "project", "revision", "file", "output", "format", "template", "title", "language", "aspect", "fps", "size", "style", "times", "id", "source-clip", "timeout", "port", "viewport", "selector", "max-images", "settle-ms", "run", "request", "operation", "reason", "stage", "credits", "file-id", "python", "asset-id"];
stringOptions.push("source-type", "time", "profile-id", "sample-fps", "cut-threshold");
stringOptions.push("request-kind", "video-type", "creative-brief", "query", "offset", "limit");
stringOptions.push("device", "colors", "max-sections");
stringOptions.push("family", "license", "font-weight");
stringOptions.push("recipe", "reference-id", "source-url");
const options: Record<string, { type: "string" | "boolean" }> = Object.fromEntries([...stringOptions.map(name => [name, { type: "string" as const }]), ...["json", "help", "version", "overwrite", "source-levels", "retry-failed", "dry-run", "apply"].map(name => [name, { type: "boolean" as const }])]);
async function main() {
  const { values, positionals } = parseArgs({ options, allowPositionals: true, strict: true });
  const flag = (name: string) => values[name] === true;
  const arg = (name: string, required = false) => { const value = values[name]; if (typeof value === "string") return value; if (required) throw new KitError("INVALID_INPUT", `Missing --${name}.`); return undefined; };
  const integer = (name: string, required = false) => { const value = arg(name, required); return value === undefined ? undefined : z.coerce.number().int().nonnegative().parse(value); };
  const [command, first, second] = positionals;
  if (flag("version")) return { version: ENGINE_VERSION };
  if (!command || flag("help")) { if (flag("json")) return { help: HELP }; process.stdout.write(HELP); return; }
  const root = path.resolve(arg("root") || process.env.V4V_KIT_ROOT || ".v4v"), store = new ProjectStore(root);
  if (command === "mcp") { await serveMcp(root); return; }
  if (command === "studio") {
    const studio = await startStudio(root, { port: integer("port") });
    const close = () => { void studio.close().then(() => process.exit()); };
    process.once("SIGINT", close); process.once("SIGTERM", close);
    return { url: studio.url, root, message: "Open this address in your browser. Ctrl+C stops Studio; background exports keep running." };
  }
  const projectId = () => arg("project", true)!;
  const revision = () => integer("revision", true)!;
  const output = () => arg("output", true)!;
  const positional = () => { if (!first) throw new KitError("INVALID_INPUT", `${command} needs a positional argument. Run v4v --help.`); return first; };
  const format = () => z.enum(LOCAL_EXPORT_FORMATS).parse(arg("format") || (arg("output")?.endsWith(".mp3") ? "mp3" : arg("output")?.endsWith(".webm") ? "webm" : "mp4"));
  if (command === "doctor") { const report = await doctor(); if (!report.ok) process.exitCode = 1; return report; }
  if (command === "music") {
    if (first === "list") return { tracks: MUSIC_TRACKS };
    if (first === "add" && second) {
      if (flag("apply") && flag("dry-run")) throw new KitError("INVALID_INPUT", "Choose --apply or --dry-run, not both.");
      return addLibraryMusic(store, projectId(), revision(), second, addMusicInputSchema.parse(arg("file") ? await readJson(path.resolve(arg("file", true)!)) : {}), !flag("apply"));
    }
    throw new KitError("INVALID_INPUT", "Use music list/add.");
  }
  if (command === "brand-kit") {
    const brands = new BrandKitStore(store);
    if (first === "list") return { kits: await brands.list() };
    if (first === "get" && second) { const kit = await brands.get(second); if (arg("output")) await atomicWrite(path.resolve(output()), jsonBytes(kit)); return kit; }
    if (first === "save") return brands.save(projectId(), revision(), arg("id", true)!, arg("title"));
    if (first === "import") return brands.import(await readJson(path.resolve(arg("file", true)!), 10 * 1024 * 1024));
    if (first === "apply" && second) { if (flag("apply") && flag("dry-run")) throw new KitError("INVALID_INPUT", "Choose --apply or --dry-run, not both."); return brands.apply(second, projectId(), revision(), !flag("apply")); }
    throw new KitError("INVALID_INPUT", "Use brand-kit list/get/save/import/apply.");
  }
  if (command === "guide") {
    const factory = new FactoryStore(store);
    if (first === "start") { const id = arg("id", true)!; await factory.beginGuide(arg("request", true)!, id, { path: startingPathSchema.parse(arg("source-type") || "product"), language: z.enum(["en", "uk"]).parse(arg("language") || "en") }); return factory.get(id); }
    if (first === "metrics") return factory.metrics();
    const run = arg("run", true)!;
    if (first === "get") return factory.get(run);
    if (first === "offer") { await factory.offerImprovements(run, revision(), arg("operation", true)!, await readJson(path.resolve(arg("file", true)!))); return factory.get(run); }
    if (first === "choose") { const choice = z.object({ chosenIds: z.array(z.string()).max(3).default([]), done: z.boolean().default(false) }).strict().parse(await readJson(path.resolve(arg("file", true)!))); await factory.chooseImprovements(run, revision(), choice.chosenIds, choice.done); return factory.get(run); }
    throw new KitError("INVALID_INPUT", "Use guide start/get/offer/choose/metrics.");
  }
  if (command === "montage") {
    const action = positional();
    if (action === "guide") return getMontageQualityGuide();
    const p = await store.get(projectId());
    if (p.revision !== revision()) throw new KitError("CONFLICT", "Read the current project revision.");
    const input = arg("file") ? await readJson(path.resolve(arg("file")!)) : {};
    if (action === "animate") {
      if (flag("apply") && flag("dry-run")) throw new KitError("INVALID_INPUT", "Choose --apply or --dry-run, not both.");
      const plan = planEditorialAnimation(p.timeline, editorialAnimationSchema.parse(input));
      return { ...plan, dryRun: !flag("apply"), ...(flag("apply") && plan.operations.length ? { project: store.view(await store.edit(p.id, p.revision, plan.operations)) } : {}) };
    }
    if (action === "beats") return planMontageBeats(p.timeline, montageBeatSchema.parse(input));
    if (action === "ui") return analyzeProjectUi(store, p.id, p.revision, arg("asset-id", true)!);
    if (action === "rectify") { const value = z.union([
      z.object({ assetId: z.string(), fingerprint: z.string(), regionId: z.string() }).strict(),
      z.object({ assetId: z.string(), fingerprint: z.string(), corners: z.array(z.number().min(0).max(1)).length(8) }).strict(),
    ]).parse(input); return rectifyProjectUi(store, p.id, p.revision, value.assetId, value.fingerprint, "corners" in value ? value.corners : value.regionId); }
    if (action === "scenes") { const value = z.object({ assetId:z.string(),sourceStart:z.number().min(0).default(0),duration:z.number().positive().max(600) }).strict().parse(input); return detectProjectScenes(store,p.id,p.revision,value.assetId,value.sourceStart,value.duration); }
    if (action === "compare-voice") return { ...compareNarrationText(voiceComparisonSchema.parse(input)), evidence: "caller-supplied transcript; use MCP speech_run_id to verify owned ASR evidence" };
    throw new KitError("INVALID_INPUT", "Read montage guide for the supported commands.");
  }
  if (command === "libraries") {
    if (!first || first === "list") return { sources: REVIEWED_SOURCES, recipes: LIBRARY_RECIPES };
    if (first === "guide") return getReviewedLibraryGuide();
    if (first === "references") return searchReviewedReferences(arg("query") || "", z.number().int().min(0).max(10000).parse(Number(arg("offset") || 0)), z.number().int().min(1).max(100).parse(Number(arg("limit") || 30)));
    if (first === "reference") return getLibraryReference(second || "");
    if (first === "plan") {
      const project = await store.get(projectId()); if (project.revision !== revision()) throw new KitError("CONFLICT", "Read the current revision before planning.", 409);
      return { project_id: project.id, revision: project.revision, ...planLibraryScene(project.timeline, libraryScenePlanSchema.parse(await readJson(path.resolve(arg("file", true)!), 1024 * 1024)), store.view(project).media) };
    }
    throw new Error("Use libraries list, guide, references, reference ID, or plan --project ID --revision N --file plan.json.");
  }
  if (command === "start") return getLocalStarted(store, getStartedInputSchema.parse({ product_type: arg("kind"), path: arg("source-type"), language: arg("language"), video_type: arg("video-type"), aspect_ratio: arg("aspect"), request_kind: arg("request-kind"), creative_brief: arg("creative-brief") ? JSON.parse(arg("creative-brief")!) : undefined }));
  if (command === "hooks") {
    if (first === "list") return { hooks: PRODUCT_HOOKS };
    if (first === "get" && second) return getProductHook(second);
    if (first === "get-batch" && second) return getHookBatch(store, second);
    if (first === "export" && second) return startHookExport(store, second, flag("retry-failed"));
    if (first === "build") {
      if (flag("apply") && flag("dry-run")) throw new KitError("INVALID_INPUT", "Choose --apply or --dry-run, not both.");
      return buildHookVariants(store, projectId(), revision(), arg("id", true)!, hookVariantsInputSchema.parse(await readJson(path.resolve(arg("file", true)!))), !flag("apply"));
    }
    throw new KitError("INVALID_INPUT", "Use hooks list/get/build/get-batch/export.");
  }
  if (command === "examples") {
    if (first === "list") return { examples: await listProductExamples() };
    if (first === "create" && second) return store.view(await createProductExample(store, productExampleKind.parse(arg("kind", true)), second));
    throw new KitError("INVALID_INPUT", "Use examples list or examples create ID --kind hooks|recipes.");
  }
  if (command === "recipe") {
    const recipes = new ProductRecipeStore(root);
    if (first === "list") return { recipes: recipes.list() };
    if (first === "guide") return getReferenceVideoGuide();
    if (!second) throw new KitError("INVALID_INPUT", "Provide a recipe source or ID. Read recipe guide.");
    if (first === "compare") { const destination = await inside(await store.directory(projectId()), `reviews/comparison-${randomUUID()}`); return compareReferenceRecipe(store, arg("reference-id", true)!, second, projectId(), revision(), referenceComparisonInputSchema.parse(await readJson(path.resolve(arg("file", true)!))), destination); }
    if (first === "from") return recipes.analyze(arg("id", true)!, /^https?:\/\//i.test(second) ? { type: "video", url: second } : { type: "file", file: path.resolve(second) }, undefined, undefined, arg("source-url"));
    const recipe = first === "review" ? await recipes.review(second, await readJson(path.resolve(arg("file", true)!))) : first === "get" ? await recipes.get(second, arg("reference-id")) : undefined;
    if (!recipe) throw new KitError("INVALID_INPUT", "Use recipe list/from/review/get/guide.");
    if (arg("output")) await atomicWrite(path.resolve(output()), jsonBytes(recipe));
    return recipe;
  }
  if (command === "remix") {
    if (flag("apply") && flag("dry-run")) throw new KitError("INVALID_INPUT", "Choose --apply or --dry-run, not both.");
    return new ProductRecipeStore(root).remix(store, arg("recipe", true)!, projectId(), revision(), recipeRemixInputSchema.parse(await readJson(path.resolve(arg("file", true)!))), !flag("apply"), arg("reference-id"));
  }
  if (command === "brand-font") return importProjectBrandFont(store, positional(), revision(), path.resolve(arg("file", true)!), { family: arg("family"), license: arg("license"), weight: arg("font-weight") });
  if (command === "keyword-scenes") return buildProjectKeywordScenes(store, positional(), revision(), keywordScenePlanSchema.parse(await readJson(path.resolve(arg("file", true)!))), flag("dry-run"));
  if (command === "style") {
    const references = new ReferenceStyleStore(root);
    if (first === "guide") return getReferenceGuide();
    if (first === "preview" && second) {
      const directory = path.resolve(output());
      const { frames, ...preview } = await previewProjectStyle(store, projectId(), revision(), second, styleColorsSchema.optional().parse(arg("colors")));
      const paths = [];
      for (const [index, frame] of frames.entries()) {
        const file = path.join(directory, `${preview.styleId}-${preview.colors}-${index + 1}.png`);
        await atomicWrite(file, frame.png);
        paths.push({ time: frame.time, path: file });
      }
      return { ...preview, frames: paths };
    }
    if (!second) throw new KitError("INVALID_INPUT", "Read style guide; provide a source or reference ID.");
    if (first === "from") {
      const source = /^https?:\/\//i.test(second) ? { type: z.enum(["video", "image", "page"]).parse(arg("source-type") || (/\.(png|jpe?g|webp|bmp)$/i.test(new URL(second).pathname) ? "image" : "video")), url: second } : { type: "file" as const, file: path.resolve(second) };
      return references.analyze(arg("id", true)!, source, { ...(arg("sample-fps") ? { sampleFps: Number(arg("sample-fps")) } : {}), ...(arg("cut-threshold") ? { cutThreshold: Number(arg("cut-threshold")) } : {}) });
    }
    if (first === "get") return references.get(second);
    if (first === "frame") { const frame = await references.frame(second, Number(arg("time", true))); if (arg("output")) { await atomicWrite(path.resolve(output()), Buffer.from(frame.data, "base64")); const { data: _, ...metadata } = frame; return { ...metadata, output: path.resolve(output()) }; } return frame; }
    if (first === "review" || first === "profile") { const profile = first === "review" ? await references.review(second, await readJson(path.resolve(arg("file", true)!))) : await references.profile(second, arg("profile-id", true)!); if (arg("output")) await atomicWrite(path.resolve(output()), jsonBytes(profile)); return profile; }
    if (first === "apply") return references.apply(store, second, arg("profile-id", true)!, projectId(), revision(), flag("dry-run"));
    throw new KitError("INVALID_INPUT", "Read style guide for reference analysis and review.");
  }
  if (command === "speech") {
    const speech = new SpeechService(root);
    if (first === "guide") return getSpeechGuide();
    if (first === "models") return { models: SPEECH_MODELS };
    if (first === "status") return speech.status();
    if (first === "setup") return setupSpeech(root, arg("python"));
    if (first === "install" && second) return installSpeechModel(root, second);
    if (first === "voice") return speech.voice(await readJson(path.resolve(arg("file", true)!)));
    if (first === "transcribe") { const p = await store.get(projectId()), asset = p.assets.find(asset => asset.id === arg("asset-id", true)); if (!asset) throw new KitError("MISSING_ASSET", "Audio/video source not found."); return speech.transcribe(await readJson(path.resolve(arg("file", true)!)), { asset, file: await store.assetPath(p, asset.id, true) }); }
    if (first === "get" && second) return speech.get(second);
    if (first === "cancel" && second) return speech.cancel(second);
    if (first === "attach" && second) return speech.attach(store, second, projectId(), revision());
    if (first === "captions" && second) return speech.captions(store, second, projectId(), revision(), arg("source-clip", true)!);
    throw new KitError("INVALID_INPUT", "Read speech guide for setup, voice, transcribe, get, attach and captions.");
  }
  if (command === "cloud") {
    if (first === "guide") return getCloudGuide();
    const client = V4VCloudClient.fromEnvironment();
    if (first === "models") return client.models(second);
    if (first === "balance") return client.balance();
    if (first === "quote") return client.quote(generationRequestSchema.parse(await readJson(path.resolve(arg("file", true)!))));
    if (first === "budget") return client.createBudget(arg("title", true)!, Number(arg("credits", true)), arg("operation", true)!);
    if (first === "budget-get" && second) return client.budget(second);
    if (first === "budget-close" && second) return client.closeBudget(second);
    const attempts = new CloudAttempts(store, client);
    if (first === "submit") return attempts.submit(shotSubmissionSchema.parse(await readJson(path.resolve(arg("file", true)!))));
    if (first === "get" && second) return attempts.get(second);
    if (first === "resolve" && second) return attempts.resolve(second, revision(), arg("file-id"));
    throw new KitError("INVALID_INPUT", "Read cloud guide for the quote, budget, submit and resolve workflow.");
  }
  if (command === "factory") {
    const factory = new FactoryStore(store), run = () => arg("run", true)!;
    if (first === "guide") return getFactoryGuide();
    if (first === "init") return factory.create(arg("request", true)!, arg("id"));
    if (first === "get") return factory.get(run());
    if (first === "submit") return factory.submit(run(), revision(), arg("operation", true)!, await readJson(path.resolve(arg("file", true)!)));
    if (first === "preview") return factory.prepareReview(run(), revision(), arg("operation", true)!);
    if (first === "repair") return factory.repair(run(), revision(), arg("reason", true)!, z.enum(["brief", "sources", "script", "facts", "storyboard", "assembly"]).parse(arg("stage") || "assembly"));
    if (first === "release") { await factory.release(run(), revision(), z.enum(["mp4", "webm"]).parse(arg("format") || "mp4")); return factory.get(run()); }
    throw new KitError("INVALID_INPUT", "Choose factory init, get, submit, preview, repair or release.");
  }
  if (command === "init") {
    const template = arg("template"), aspect = z.enum(["9:16", "16:9", "1:1", "4:5"]).parse(arg("aspect") || "9:16");
    let timeline = arg("file") ? timelineSchema.parse(await readJson(path.resolve(arg("file")!))) : template ? demoTimeline({ template: z.enum(["product", "reel", "video"]).parse(template), title: arg("title"), language: z.enum(["uk", "en"]).parse(arg("language") || "uk"), aspect, styleId: arg("style") }) : { ...emptyTimeline(), title: arg("title") || "Untitled film", width: ASPECTS[aspect][0], height: ASPECTS[aspect][1] };
    if (arg("language")) timeline = timelineSchema.parse({ ...timeline, language: z.enum(["uk", "en"]).parse(arg("language")) });
    if (arg("fps")) timeline = timelineSchema.parse({ ...timeline, fps: Number(arg("fps")), ...(Number(arg("fps")) === 60 ? { version: 2 } : {}) });
    if (arg("size")) { const size = arg("size")!.match(/^(\d+)x(\d+)$/); if (!size) throw new KitError("INVALID_INPUT", "Size must be WIDTHxHEIGHT, for example 540x960."); timeline = timelineSchema.parse({ ...timeline, width: Number(size[1]), height: Number(size[2]) }); }
    const project = await store.create(timeline, first || arg("id")); return { ...store.view(project), path: path.join(await store.directory(project.id), "project.json") };
  }
  if (command === "list") return { projects: (await store.list()).map(p => ({ id: p.id, title: p.timeline.title, revision: p.revision, updatedAt: p.updatedAt })) };
  if (command === "get") return store.view(await store.get(projectId()));
  if (command === "media") { const added = await store.addAsset(projectId(), revision(), path.resolve(positional())); return { project: store.view(added.project), media: store.view(added.project).media.find(m => m.id === added.asset.id) }; }
  if (command === "update") return store.view(await store.update(projectId(), revision(), await readJson(path.resolve(arg("file", true)!))));
  if (command === "edit") return store.view(await store.edit(projectId(), revision(), await readJson(path.resolve(arg("file", true)!))));
  if (command === "captions") return store.view(await store.edit(projectId(), revision(), [{ type: "add_captions", cues: parseCaptionImport(await readFile(path.resolve(positional()), "utf8")), sourceClipId: arg("source-clip") }]));
  if (command === "apply-style") {
    const project = await store.get(projectId()); if (project.revision !== revision()) throw new KitError("CONFLICT", "Project changed. Read its latest revision.", 409);
    const colors = styleColorsSchema.optional().parse(arg("colors"));
    const plan = planStyleApplication(project.timeline, positional(), { colors });
    return values["dry-run"] ? { dryRun: true, revision: project.revision, ...plan } : store.view(await store.edit(project.id, project.revision, [{ type: "apply_style", styleId: positional(), colors }]));
  }
  if (command === "add") return installStylePack(root, positional());
  if (command === "technique-example") return store.view(await store.create(techniqueExampleTimeline(positional())));
  if (command === "technique-guide") return getTechniqueGuide();
  if (command === "technique-prompt") return techniquePrompt(positional(), arg("file") ? techniquePromptSchema.parse(await readJson(path.resolve(arg("file")!))) : {});
  if (command === "style-example") return store.view(await createStyleExample(store, positional()));
  if (command === "style-check") return validateStylePack(path.resolve(positional()), { probe: true });
  if (command === "style-guide") return getStyleFormatGuide();
  if (command === "item") return getCreativeItem(z.enum(["style", "block", "effect", "transition", "caption", "animation", "technique"]).parse(arg("kind", true)), positional());
  if (command === "library") return { items: first ? searchCreativeLibrary(positionals.slice(1).join(" "), undefined, 100) : creativeLibrary() };
  if (command === "capture-post") {
    if (Boolean(arg("project")) !== Boolean(arg("revision"))) throw new KitError("INVALID_INPUT", "Article capture import requires both --project and --revision.");
    const directory = path.resolve(arg("output") || path.join(root, "captures", randomUUID()));
    const options = { maxImages: integer("max-images"), maxSections: integer("max-sections") };
    return arg("project") ? captureProjectPost(store, projectId(), revision(), positional(), directory, options) : captureLibraryPost(root, positional(), directory, options);
  }
  if (command === "capture") {
    if (Boolean(arg("project")) !== Boolean(arg("revision"))) throw new KitError("INVALID_INPUT", "Capture import requires both --project and --revision.");
    const match = arg("viewport")?.match(/^(\d+)x(\d+)$/); if (arg("viewport") && !match) throw new KitError("INVALID_INPUT", "Viewport must be WIDTHxHEIGHT.");
    const captureOptions = { device: captureOptionsSchema.shape.device.parse(arg("device")), viewport: match ? { width: Number(match[1]), height: Number(match[2]) } : undefined, selector: arg("selector"), maxImages: integer("max-images"), settleMs: integer("settle-ms") };
    const directory = path.resolve(arg("output") || path.join(root, "captures", randomUUID()));
    return arg("project") ? captureProjectSources(store, projectId(), revision(), positional(), directory, captureOptions) : capturePageForHost(positional(), directory, captureOptions);
  }
  if (command === "check") {
    const project = await store.get(projectId()), report = checkTimeline(project.timeline, project.assets.map(a => a.id));
    for (const asset of project.assets) try { await store.assetPath(project, asset.id, true); } catch (error) { report.ok = false; report.issues.push({ severity: "P0", code: "MISSING_ASSET", message: String(error), path: asset.id }); }
    if (!report.ok) process.exitCode = 1; return report;
  }
  if (command === "safe-area") {
    if (first === "profiles") return getSafeAreaGuide();
    if (first === "clear") return store.view(await store.edit(projectId(), revision(), [{ type: "set_safe_area_profile", profile: null }]));
    if (first === "set") {
      if (Boolean(second) === Boolean(arg("file"))) throw new KitError("INVALID_INPUT", "Choose one profile ID or --file custom-profile.json.");
      const profile = safeAreaProfileSchema.parse(second ? { id: second, version: 1 } : await readJson(path.resolve(arg("file", true)!)));
      return store.view(await store.edit(projectId(), revision(), [{ type: "set_safe_area_profile", profile }]));
    }
    throw new KitError("INVALID_INPUT", "Use safe-area profiles, set PROFILE (or --file JSON), or clear.");
  }
  if (command === "fit-scene") {
    if (arg("file")) throw new KitError("INVALID_INPUT", "fit-scene uses the saved guide. Save a profile with safe-area set before proposing scene layout.");
    return inspectProjectText(store, projectId(), revision(), {}, positional(), "scene");
  }
  if (command === "check-text" || command === "fit-text") return inspectProjectText(store, projectId(), revision(), arg("file") ? layoutOptionsSchema.parse(await readJson(path.resolve(arg("file")!))) : {}, command === "fit-text" ? positional() : undefined);
  if (command === "silence-cuts") return inspectProjectSilence(store, projectId(), revision(), positional(), arg("file") ? silenceOptionsSchema.parse(await readJson(path.resolve(arg("file")!))) : {});
  if (command === "duck-music") {
    const input = z.object({ ...duckingSelectionSchema.shape, options: duckingOptionsSchema.optional() }).strict().parse(await readJson(path.resolve(arg("file", true)!)));
    return inspectProjectDucking(store, projectId(), revision(), { voiceClipIds: input.voiceClipIds, musicClipIds: input.musicClipIds }, input.options);
  }
  if (command === "snapshot") return snapshotProject(store, projectId(), revision(), path.resolve(output()), { times: arg("times")?.split(",").map(Number) });
  if (command === "render") {
    const selected = format();
    const renderOptions = { overwrite: flag("overwrite"), normalizeAudio: !flag("source-levels"), timeoutMs: integer("timeout") ? integer("timeout")! * 1000 : undefined, onProgress: flag("json") ? undefined : (event: { stage: string; progress: number }) => { process.stderr.write(`\r${event.stage} ${Math.round(event.progress * 100)}%${event.stage === "completed" ? "\n" : "   "}`); } };
    return selected === "mp3" || selected === "mp4-cover" ? renderAudioProject(store, projectId(), revision(), path.resolve(output()), selected, renderOptions) : renderProject(store, projectId(), revision(), path.resolve(output()), { ...renderOptions, format: selected });
  }
  if (command === "export") return startExport(store, projectId(), revision(), format(), flag("retry-failed"));
  if (command === "job") return getExport(store, positional());
  if (command === "cancel") return cancelExport(store, positional());
  if (command === "bundle" && first === "export") {
    if (!output().endsWith(".zip")) return store.exportBundle(projectId(), path.resolve(output()));
    const file = path.resolve(output());
    // A portable export never silently replaces an existing user file.
    const { mkdir, writeFile } = await import("node:fs/promises");
    const bytes = await exportProjectArchive(store, projectId(), integer("revision"));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: flag("overwrite") ? "w" : "wx" }); return { file, bytes: bytes.length };
  }
  if (command === "bundle" && first === "import" && second) return store.view(second.endsWith(".zip") ? await importProjectArchive(store, await readFile(path.resolve(second)), arg("id")) : await store.importBundle(path.resolve(second), arg("id")));
  throw new KitError("INVALID_INPUT", `Unknown command: ${positionals.join(" ")}. Run v4v --help.`);
}
try { const result = await main(); if (result !== undefined) process.stdout.write(JSON.stringify(result, null, process.argv.includes("--json") ? undefined : 2) + "\n"); }
catch (error) { const result = errorResult(error); if (process.argv.includes("--json")) process.stdout.write(JSON.stringify(result) + "\n"); else process.stderr.write(`${result.error.code}: ${result.error.message}\n`); process.exitCode = 1; }
