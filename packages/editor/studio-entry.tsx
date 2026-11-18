
import { EditorMessage, useEditorTranslator } from "./i18n.js";
import { createRoot } from "react-dom/client";
import VideoEditor from "./VideoEditor.js";
import { editorRequest } from "./client.js";
import { httpPortableBundles, httpCapture, httpSilenceAnalysis, httpDuckingAnalysis, type EditorHost } from "./host.js";
import { loadEditorFont } from "../core/fonts.js";
import "./studio.css";
import { LibraryPage } from "./LibraryPage.js";
import { CreativeGallery } from "./CreativeGallery.js";
import { ProductGallery } from "./ProductGallery.js";
import type { EditorProject } from "../core/schema.js";

type Job = { export_id: string; project_id: string; status: "queued" | "rendering" | "completed" | "failed" | "cancelled"; progress: number; playbackUrl?: string; assetId?: string; error?: { message: string } };
const root = createRoot(document.getElementById("root")!);
async function start() {
  const config = await editorRequest<{ namespace: string; capabilities: EditorHost["capabilities"]; capture: { available: boolean }; speech: NonNullable<EditorHost["localSpeech"]> & { transcription: boolean }; cloud: { configured: boolean } }>("/api/kit/config");
  await loadEditorFont("inter");
  if (["/hooks", "/product-videos"].includes(window.location.pathname)) {
    const mode = window.location.pathname === "/hooks" ? "hooks" : "recipes", [examples, pairs] = await Promise.all([editorRequest<{ kind: string; id: string }[]>("/api/kit/product-examples"), editorRequest<{ id: string }[]>("/api/kit/reference-pairs")]);
    root.render(<ProductGallery mode={mode} availableIds={examples.filter(e => e.kind === mode).map(e => e.id)} referencePairIds={pairs.map(pair => pair.id)} assetUrl={file => `/creative-assets/${file}`} editorHref="/video-editor" hooksHref="/hooks" recipesHref="/product-videos" />); return;
  }
  if (window.location.pathname === "/gallery") { root.render(<CreativeGallery initialTechniqueId={new URLSearchParams(location.search).get("technique") || undefined} initialId={new URLSearchParams(location.search).get("style") || undefined} assetUrl={file => `/creative-assets/${file}`} onOpenTechnique={async techniqueId => { const project = await editorRequest<EditorProject>("/api/kit/technique-example", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ techniqueId }) }); location.assign(`/video-editor?project=${encodeURIComponent(project.id)}`); }} onOpenExample={async styleId => { const project = await editorRequest<EditorProject>("/api/kit/style-example", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styleId }) }); location.assign(`/video-editor?project=${encodeURIComponent(project.id)}`); }} />); return; }
  if (window.location.pathname === "/assets") { root.render(<LibraryPage />); return; }
  if (window.location.pathname === "/mcp") { root.render(<main className="kit-help"><a href="/video-editor"><EditorMessage text={"← Back to Studio"} /></a><h1><EditorMessage text={"Work with an agent"} /></h1><p><EditorMessage text={"Your agent and Studio edit the same saved timeline. Read the editor guide, inspect the latest revision, then apply focused changes."} /></p><p><EditorMessage text={"Start the local MCP server from your checkout:"} /></p><pre>node dist/cli/index.js mcp --root /path/to/your/workspace</pre><p><EditorMessage text={"Useful tools: get_editor_guide, get_editor_project, edit_editor_project, get_creative_library, apply_style, check_editor_project, preview_editor_project and export_editor_project."} /></p><p><EditorMessage text={"The CLI command"} />{" "}<code>v4v --help</code>{" "}<EditorMessage text={"lists all supported local commands."} /></p></main>); return; }
  const host: Partial<EditorHost> = {
    draftNamespace: config.namespace, capabilities: config.capabilities,
    localSpeech: { voice: config.speech.voice, voices: config.speech.voices },
    cloudGeneration: config.cloud.configured ? { apiBase: "/api/kit/cloud" } : undefined,
    transcriptionDescription: "Recognize speech locally with Whisper. Word timings are estimates; review the words and timing before publishing. No credits are used.",
    portableBundles: httpPortableBundles,
    hookVariants: true,
    silenceAnalysis: httpSilenceAnalysis,
    duckingAnalysis: httpDuckingAnalysis,
    musicLibrary: true,
    capture: config.capture.available ? httpCapture : undefined,
    exportVideo: async (projectId, revision, _timeline, _media, options) => {
      let job = await editorRequest<Job>(`/api/video-editor/${projectId}/render`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, format: options.format || "mp4", retryFailed: true }) });
      const cancel = () => { void editorRequest(`/api/exports/${job.export_id}`, { method: "DELETE" }).catch(() => undefined); };
      options.signal?.addEventListener("abort", cancel, { once: true });
      try {
        while (["queued", "rendering"].includes(job.status)) {
          if (options.signal?.aborted) { cancel(); throw new DOMException("Cancelled", "AbortError"); }
          options.onProgress?.(job.progress);
          await new Promise(resolve => setTimeout(resolve, 1000));
          job = await editorRequest<Job>(`/api/video-editor/${projectId}/render?exportId=${job.export_id}`);
        }
        if (job.status !== "completed" || !job.playbackUrl) throw new Error(job.error?.message || "Export cancelled.");
        const response = await fetch(job.playbackUrl, { signal: options.signal }); if (!response.ok) throw new Error("Cannot download the rendered video.");
        options.onProgress?.(1); return { blob: await response.blob(), assetId: job.assetId };
      } finally { options.signal?.removeEventListener("abort", cancel); }
    },
  };
  root.render(<VideoEditor userId={`local-${config.namespace}`} host={host} />);
}
void start().catch(error => root.render(<main className="kit-help"><h1><EditorMessage text={"Studio could not open"} /></h1><p>{error instanceof Error ? error.message : String(error)}</p><button onClick={() => window.location.reload()}><EditorMessage text={"Try again"} /></button></main>));
