export { default as VideoEditor } from "./VideoEditor.js";
export { EditorHostProvider, useEditorHost, httpPortableBundles, httpCapture, httpSilenceAnalysis, httpDuckingAnalysis, type EditorHost, type EditorProductionContext } from "./host.js";
export type { EditorCaptureResult } from "./capture.js";
export { editorRequest, probeLocalMedia, downloadBlob } from "./client.js";
export * from "./local-draft.js";
export { CreativeGallery } from "./CreativeGallery.js";
export { ProductGallery } from "./ProductGallery.js";

export { EditorMessage, useEditorTranslator } from "./i18n.js";
export { EDITOR_UI_MESSAGE_KEYS } from "./ui-message-keys.js";
