import { EDITORIAL_RECIPES, EDITORIAL_SCENE_IDS } from "./editorial-scenes.js";

// Pinned source review: 2026-11-08. Data only; no upstream installer or skill is executed.
export const REVIEWED_SOURCES = [
  {
    "id": "gbro",
    "repository": "https://github.com/pyang5166/gbro-collage-broll",
    "commit": "a1a4ee2e2abf7d44e460026b706d0c72c2cf8a91",
    "license": "MIT",
    "integration": "adapted",
    "note": "Editorial paper collage; generation uses the existing approved media workflow."
  },
  {
    "id": "onetake",
    "repository": "https://github.com/feitangyuan/onetake",
    "commit": "abb6d17279cdc749e27e99aa534a062d8fd01ced",
    "license": "PolyForm-Noncommercial-1.0.0",
    "integration": "independent",
    "note": "Original continuous-camera compositions; no upstream code or prompts shipped."
  },
  {
    "id": "motion-web",
    "repository": "https://github.com/feitangyuan/motion-web",
    "commit": "536ef6551530ff0c6b091e2b7786d3ecc21f26fa",
    "license": "CC-BY-NC-4.0",
    "integration": "independent",
    "note": "Original deterministic springs, particles and camera motion; no upstream code or prompts shipped."
  },
  {
    "id": "animation-base",
    "repository": "https://github.com/JohnHeibel/ClaudeAnimationBase",
    "commit": "0ac8bf2b31942376cb6b8c4074715595d512acd2",
    "license": "MIT",
    "integration": "adapted",
    "note": "Reviewed expression sampling adapted for the native renderer; no external browser launcher."
  },
  {
    "id": "pdoom",
    "repository": "https://github.com/JohnHeibel/PDoomVideo",
    "commit": "fa546a38092e75f2b079e6a86d6abc54dd525d17",
    "license": "no-grant",
    "integration": "independent",
    "note": "Original musical story treatment. No song, lyrics, source or media included."
  },
  {
    "id": "heygen-skills",
    "repository": "https://github.com/heygen-com/skills",
    "commit": "1bd5e4d33a028dfed3abf504c5e3dd644fb9ea8a",
    "license": "MIT",
    "integration": "guidance",
    "note": "Reviewed presenter workflow; photoreal avatar generation needs a separately configured service and explicit approval."
  },
  {
    "id": "community",
    "repository": "https://github.com/heygen-com/hyperframes-community-skills",
    "commit": "ba7a0bb6d3567d124c51f6074625043bfe0b32eb",
    "license": "Apache-2.0",
    "integration": "adapted",
    "note": "Native versions of community visual workflows. No history readers, installers, remote scripts or executable music code."
  },
  {
    "id": "website-demo",
    "repository": "https://github.com/heygen-com/website-to-hyperframes-demo",
    "commit": "b308aa01d0c48b1f7a8bb8c446cdd0c4f294d6cf",
    "license": "MIT-in-README",
    "integration": "adapted",
    "note": "Own-media website/feature compositions; bundled third-party brand captures and music excluded."
  },
  {
    "id": "launch-demo",
    "repository": "https://github.com/heygen-com/hyperframes-launch-video",
    "commit": "930f89186b8e155d632d9afe49054c02d4d7d85a",
    "license": "reference-only",
    "integration": "independent",
    "note": "Original launch-film treatment. No upstream composition or media included."
  },
  {
    "id": "hyperframes",
    "repository": "https://github.com/heygen-com/hyperframes",
    "commit": "eb16510a10fbc30f230ae2b7d6e5a7ac50e31eeb",
    "license": "Apache-2.0",
    "integration": "adapted",
    "note": "Existing isolated runtime plus reviewed static shaders and a reference inventory; upstream scripts are never loaded from timeline JSON."
  }
] as const;
export const LIBRARY_RECIPES = [
  {
    "id": "editorial-collage",
    "name": "Paper collage",
    "nameUk": "Паперовий колаж",
    "sourceId": "gbro",
    "renderer": "collage",
    "minMedia": 0,
    "maxMedia": 6,
    "description": "Layered paper, halftone texture and sequential cutout reveals."
  },
  {
    "id": "cutout-assembly",
    "name": "Cutout assembly",
    "nameUk": "Монтаж вирізок",
    "sourceId": "gbro",
    "renderer": "cutout",
    "minMedia": 0,
    "maxMedia": 6,
    "description": "Cutout assembly using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "continuous-camera",
    "name": "Continuous camera",
    "nameUk": "Безперервна камера",
    "sourceId": "onetake",
    "renderer": "continuous",
    "minMedia": 0,
    "maxMedia": 8,
    "description": "One continuous camera traverses persistent panels without replacing the source."
  },
  {
    "id": "orbital-story",
    "name": "Orbital story",
    "nameUk": "Орбітальна історія",
    "sourceId": "onetake",
    "renderer": "orbit",
    "minMedia": 0,
    "maxMedia": 8,
    "description": "Orbital story using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "spring-panels",
    "name": "Spring panels",
    "nameUk": "Пружні панелі",
    "sourceId": "motion-web",
    "renderer": "spring",
    "minMedia": 0,
    "maxMedia": 6,
    "description": "Spring panels using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "kinetic-particles",
    "name": "Kinetic particles",
    "nameUk": "Кінетичні частинки",
    "sourceId": "motion-web",
    "renderer": "particles",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Kinetic particles using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "painted-character",
    "name": "Painted character",
    "nameUk": "Мальований персонаж",
    "sourceId": "animation-base",
    "renderer": "character",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "31 reviewed expression poses with deterministic painted movement."
  },
  {
    "id": "emotional-dialogue",
    "name": "Emotional dialogue",
    "nameUk": "Діалог емоцій",
    "sourceId": "animation-base",
    "renderer": "dialogue",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Emotional dialogue using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "musical-story",
    "name": "Musical story",
    "nameUk": "Музична історія",
    "sourceId": "pdoom",
    "renderer": "beat",
    "minMedia": 0,
    "maxMedia": 3,
    "description": "Musical story using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "portrait-presenter",
    "name": "Portrait presenter",
    "nameUk": "Портрет ведучого",
    "sourceId": "heygen-skills",
    "renderer": "presenter",
    "minMedia": 1,
    "maxMedia": 1,
    "description": "Animate an owned portrait and supplied captions. This does not synthesize speech or photoreal lip sync."
  },
  {
    "id": "collage-explainer",
    "name": "Collage explainer",
    "nameUk": "Колажне пояснення",
    "sourceId": "community",
    "renderer": "explainer",
    "minMedia": 0,
    "maxMedia": 6,
    "description": "Collage explainer using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "spatial-captions",
    "name": "Spatial kinetic words",
    "nameUk": "Просторові слова",
    "sourceId": "community",
    "renderer": "captions",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Spatial kinetic words using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "handwriting-reveal",
    "name": "Handwritten reveal",
    "nameUk": "Напис від руки",
    "sourceId": "community",
    "renderer": "handwriting",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Handwritten reveal using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "living-painting",
    "name": "Living painting",
    "nameUk": "Живий малюнок",
    "sourceId": "community",
    "renderer": "painting",
    "minMedia": 1,
    "maxMedia": 1,
    "description": "Living painting using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "day-scrapbook",
    "name": "Day scrapbook",
    "nameUk": "Щоденник у кадрі",
    "sourceId": "community",
    "renderer": "scrapbook",
    "minMedia": 0,
    "maxMedia": 6,
    "description": "Day scrapbook using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "paired-screens",
    "name": "Paired device screens",
    "nameUk": "Два екрани",
    "sourceId": "community",
    "renderer": "paired",
    "minMedia": 2,
    "maxMedia": 2,
    "description": "Paired device screens using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "token-score",
    "name": "Token rhythm",
    "nameUk": "Ритм тексту",
    "sourceId": "community",
    "renderer": "score",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Highlight supplied text on a declared visual tempo. Text is never executed as code."
  },
  {
    "id": "session-story",
    "name": "Authored session story",
    "nameUk": "Історія за вашим текстом",
    "sourceId": "community",
    "renderer": "messages",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Animate supplied messages only. No private history or filesystem is read."
  },
  {
    "id": "profile-card",
    "requiredAspect": "16:9",
    "name": "Animated profile card",
    "nameUk": "Анімована картка профілю",
    "sourceId": "community",
    "renderer": "profile",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Animated profile card using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "website-showcase",
    "requiredAspect": "16:9",
    "name": "Website showcase",
    "nameUk": "Презентація сайту",
    "sourceId": "website-demo",
    "renderer": "website",
    "minMedia": 1,
    "maxMedia": 3,
    "description": "Website showcase using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "feature-walkthrough",
    "name": "Feature walkthrough",
    "nameUk": "Огляд можливостей",
    "sourceId": "website-demo",
    "renderer": "features",
    "minMedia": 1,
    "maxMedia": 6,
    "description": "Feature walkthrough using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "code-to-product",
    "name": "Code to product",
    "nameUk": "Від коду до продукту",
    "sourceId": "website-demo",
    "renderer": "code",
    "minMedia": 1,
    "maxMedia": 1,
    "description": "Code to product using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "launch-sequence",
    "requiredAspect": "16:9",
    "name": "Launch sequence",
    "nameUk": "Презентаційний монтаж",
    "sourceId": "launch-demo",
    "renderer": "launch",
    "minMedia": 0,
    "maxMedia": 6,
    "description": "Launch sequence using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "data-story",
    "requiredAspect": "16:9",
    "name": "Source-backed data",
    "nameUk": "Дані з джерелом",
    "sourceId": "hyperframes",
    "renderer": "data",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Source-backed data using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "timeline-steps",
    "requiredAspect": "16:9",
    "name": "Timeline steps",
    "nameUk": "Кроки на таймлайні",
    "sourceId": "hyperframes",
    "renderer": "steps",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Timeline steps using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "depth-carousel",
    "name": "Depth carousel",
    "nameUk": "Карусель у глибині",
    "sourceId": "hyperframes",
    "renderer": "carousel",
    "minMedia": 0,
    "maxMedia": 8,
    "description": "Depth carousel using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "aurora-background",
    "name": "Aurora background",
    "nameUk": "Полярне сяйво",
    "sourceId": "hyperframes",
    "renderer": "aurora",
    "minMedia": 0,
    "maxMedia": 1,
    "description": "Aurora background using editable content, deterministic motion and owned media. No upstream executable template is loaded."
  },
  {
    "id": "custom-layers",
    "name": "Agent-composed layers",
    "nameUk": "Шари за задумом агента",
    "sourceId": "hyperframes",
    "renderer": "custom",
    "minMedia": 0,
    "maxMedia": 8,
    "description": "Bounded native graphic nodes and declared motion, without executable scripts."
  },
  ...EDITORIAL_RECIPES.map(recipe => ({ ...recipe, sourceId: "kit-editorial" as const, renderer: "editorial" as const })),
] as const;
export const LIBRARY_RECIPE_IDS = ["editorial-collage", "cutout-assembly", "continuous-camera", "orbital-story", "spring-panels", "kinetic-particles", "painted-character", "emotional-dialogue", "musical-story", "portrait-presenter", "collage-explainer", "spatial-captions", "handwriting-reveal", "living-painting", "day-scrapbook", "paired-screens", "token-score", "session-story", "profile-card", "website-showcase", "feature-walkthrough", "code-to-product", "launch-sequence", "data-story", "timeline-steps", "depth-carousel", "aurora-background", "custom-layers", ...EDITORIAL_SCENE_IDS] as const;
export const REVIEWED_SHADER_IDS = ["hf-domain-warp", "hf-ridged-burn", "hf-whip-pan", "hf-sdf-iris", "hf-ripple-waves", "hf-gravitational-lens", "hf-cinematic-zoom", "hf-chromatic-split", "hf-swirl-vortex", "hf-thermal-distortion", "hf-flash-through-white", "hf-cross-warp-morph", "hf-light-leak"] as const;
