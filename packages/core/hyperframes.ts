export const HYPERFRAMES_VERSION = "0.9.13";
export const HYPERFRAMES_PACKAGES = [
  { id: "hf-type-reveal", version: 1, name: "Kinetic headline · HyperFrames", blockId: "title", description: "Your headline and supporting text, animated with HyperFrames and Web Animations." },
  { id: "hf-product-stage", version: 1, name: "Product reveal · HyperFrames", blockId: "product", description: "Your image or video, headline and price in an animated product composition." },
  { id: "hf-orbit-card", version: 1, name: "3D product card · HyperFrames", blockId: "product", description: "Your image or video on a rotating Three.js card. This is a 3D presentation surface, not a generated product model." },
  { id: "hf-screen-focus", version: 1, name: "Screen detail · HyperFrames", blockId: "product", description: "Dim the real screen, lift a selected region into a floating card and outline the important UI." },
  { id: "hf-image-camera", version: 1, name: "Point camera · HyperFrames", blockId: "product", description: "Pan and zoom across your image to a precise target, with a destination pin." },
  { id: "hf-media-hook", version: 1, name: "Image or video hook · HyperFrames", blockId: "title", description: "Big centred words reveal over your dimmed image or video." },
  { id: "hf-color-card", version: 1, name: "Colour statement · HyperFrames", blockId: "title", description: "A full-frame brand colour with a bold centred slogan or verified number." },
  { id: "hf-brand-outro", version: 1, name: "Tags, logo & button · HyperFrames", blockId: "end-card", description: "Your tags, glowing logo and one clear call-to-action button." },
] as const;
export const isHyperframesPackage = (id: string | undefined) => HYPERFRAMES_PACKAGES.some(pack => pack.id === id);
export const HYPERFRAMES_CAPABILITIES = {
  version: HYPERFRAMES_VERSION, packages: HYPERFRAMES_PACKAGES,
  runtime: "HyperFrames runtime; Web Animations and Three.js", editing: "HyperFrames SDK; Kit revisioned operations and undo",
  preview: true, localExport: true, browserExport: true, bundledOnly: true,
  arbitraryHtmlImport: false, arbitraryScriptExecution: false, model3dImport: false,
  screenDetail: true, imageTargetCamera: true, mediaHook: true, colorStatement: true, brandOutro: true,
  brandReveal: true, revealSubtitleControls: true, animatedCounter: true, twoSidedCounterBar: true, stackedSourceCrops: true, cameraSafeRegion: true, reusableTags: true, keywordTransitions: true, svgLogos: true,
  portableBrandFonts: true, keywordSceneBuilder: "build_keyword_scenes",
  wholeWordTitleFit: true, wordBreakReview: true, hookHeadingControls: true, sourceBackdropCrop: true, hookMediaCrop: true, fixedCounterValue: true, keywordCardContinuation: true,
  guide: "v4v://hyperframes",
};

export function getHyperframesGuide() {
  return {
    ...HYPERFRAMES_CAPABILITIES,
    workflow: [
      "Choose one of the installed packages. Read get_creative_item(kind=block,id) for its exact props schema.",
      "Add a motion clip with the package's htmlPackageId and matching blockId. Supply your own text and mediaAssetId; no demonstration film is inserted.",
      "Edit motion.props, motion.styleOverrides and mediaAssetId with revisioned editor operations. Keep htmlPackageId when updating the motion object.",
      "Use text/style/media controls in the shared editor, or the same operations through MCP. Kit owns persistence, undo and clip timing.",
      "Show what is being said at each meaningful keyword: use hf-screen-focus for a real UI crop and outline, hf-image-camera for image-relative target coordinates, hf-media-hook for centred words over media, hf-color-card for supplied slogans/numbers, and hf-brand-outro for tags/logo/CTA.",
      "Use hf-brand-outro variant=reveal for a large centred brand name; titleSize and titleY control it; subtitleSize and subtitleY control the supporting text. Screen focus accepts maxWidth/maxHeight and card2Crop/card3Crop [left,top,width,height] from the same source. Colour/focus scenes accept counterFrom/counterTo/counterDuration/counterDecimals and counterBar for supplied numbers. barColors selects left/right hex colours, counterComplement adds 100 minus the value, counterInsideBar places the values inside, and barOpacity makes only the fills translucent. counterEasing=ease-in-out selects cubic easing (linear by default). Camera safeX/Y/Width/Height exclude source chrome; pinX/Y can differ from targetX/Y. All scenes accept tags and tagsY.",
      "For genuine word timings use build_keyword_scenes (dry_run first), selecting wordIndex for each beat. Source times are converted through narration trim/speed and rounded to frames. Optional plan.transition or per-beat transition adds whip-left/right, zoom-through or existing transitions using held handles, without extending narration. Review long-hold warnings; often 1–1.5 s per visual beat works for a short reel. The builder does not invent words or evidence.",
      "Select a captured font in Studio or import a permitted WOFF2/WOFF/TTF/OTF (or captured fonts/font-N.json) with import_editor_brand_font. Font bytes travel with the project and ZIP; brand.accent accepts the actual brand hex colour.",
      "Title wrapping changes its bottom edge. subtitleY is an explicit centre, not automatic spacing: preview with the actual brand font and leave a visible gap below the wrapped title. Inspect text layout for collisions between separate text blocks inside a scene; move or resize the affected element explicitly and inspect again.",
      "Hook and colour-card titles accept titleSize/titleY. Titles shrink until words fit; only the minimum-size fallback can break a word. check-text / inspect_editor_text reports TEXT_WORD_BREAK for remaining split words. Review the actual font and frame.",
      "Store screenshots: identify the phone-screen rectangle in the original image. Use backgroundCrop [left,top,width,height] on screen focus/camera and mediaCrop on a media hook, all normalized to the original source. Card crops, camera targets and pins keep original-source coordinates; no file pre-crop or coordinate remapping is needed. Camera backgroundCrop replaces the separate safe-region fields.",
      "For a verified rating, price or score use counterDuration:0: counterTo is shown from the first frame, including before counterStart. Count-up animation and near-target starting values still show intermediate numbers and are unsuitable when every frame must state the exact value.",
      "Set continueCard:true on a keyword beat to keep a settled preceding Screen detail card with the same media, crops, size and backdrop. The builder emits holdCard and highlightFrom/card2HighlightFrom/card3HighlightFrom, continues source time, and omits the incoming default transition. Change only the highlight/content; incompatible crops, explicit incoming transitions or an unfinished preceding entrance are rejected. Edit the generated props normally in Studio; undo and ZIP preserve them.",
      "Inspect actual frames and text layout, then export the saved revision. 3D requires WebGL2; missing support fails explicitly.",
    ],
    limits: ["Eight bundled original compositions; the upstream catalogue is not installed.", "The 3D card uses your image/video as its surface, not an imported GLB model.", "Crop/target coordinates come from the actual supplied image, not automatic UI recognition or geocoding. Font capture cannot determine reuse rights; unsupported or unloaded fonts remain name observations.", "AI media and speech remain optional V4V/provider operations; no paid generation is performed by these scenes."],
  };
}
