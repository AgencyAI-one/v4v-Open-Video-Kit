export const HYPERFRAMES_VERSION = "0.9.13";
export const HYPERFRAMES_PACKAGES = [
  { id: "hf-type-reveal", version: 1, name: "Kinetic headline · HyperFrames", blockId: "title", description: "Your headline and supporting text, animated with HyperFrames and Web Animations." },
  { id: "hf-product-stage", version: 1, name: "Product reveal · HyperFrames", blockId: "product", description: "Your image or video, headline and price in an animated product composition." },
  { id: "hf-orbit-card", version: 1, name: "3D product card · HyperFrames", blockId: "product", description: "Your image or video on a rotating Three.js card. This is a 3D presentation surface, not a generated product model." },
] as const;
export const isHyperframesPackage = (id: string | undefined) => HYPERFRAMES_PACKAGES.some(pack => pack.id === id);
export const HYPERFRAMES_CAPABILITIES = {
  version: HYPERFRAMES_VERSION, packages: HYPERFRAMES_PACKAGES,
  runtime: "HyperFrames runtime; Web Animations and Three.js", editing: "HyperFrames SDK; Kit revisioned operations and undo",
  preview: true, localExport: true, browserExport: true, bundledOnly: true,
  arbitraryHtmlImport: false, arbitraryScriptExecution: false, model3dImport: false,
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
      "Inspect actual frames and text layout, then export the saved revision. 3D requires WebGL2; missing support fails explicitly.",
    ],
    limits: ["Three reviewed original compositions; the upstream catalogue is not installed.", "The 3D card uses your image/video as its surface, not an imported GLB model.", "AI media and speech remain optional V4V/provider operations; no paid generation is performed by these scenes."],
  };
}
