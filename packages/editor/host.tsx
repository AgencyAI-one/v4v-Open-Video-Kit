"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { editorRequest } from "./client.js";
import type { MediaResolver } from "../renderer/media-resolver.js";
import type { EditorExportOptions } from "../renderer/render.js";
import type { EditorMedia, EditorProject, Timeline } from "../core/schema.js";
import type { EditorCaptureResult } from "./capture.js";
import type { SilenceOptions, SilenceProposal } from "../core/silence.js";
import type { DuckingOptions, DuckingSelection, AudioDuckingProposal } from "../core/ducking.js";

export type EditorProductionContext = {
  timeline: Timeline;
  media: EditorMedia[];
  prepare: () => Promise<{ id: string; revision: number }>;
  updateProject: (project: EditorProject) => Promise<void>;
  addMedia: (media: EditorMedia[]) => void;
  close: () => void;
};

export type EditorHost = {
  /** Interface language only; never changes project text, prompts or output language. */
  locale?: string;
  translate?: (message: string, values?: Record<string, string | number>) => string;
  /** A host may retain original files on this device and sync metadata only. */
  importMedia?: (file: File) => Promise<EditorMedia>;
  allowLocalProjectSave?: boolean;
  request: typeof editorRequest;
  mediaResolver?: MediaResolver;
  initialProjectId?: string | null;
  projectUrl: (id?: string) => string;
  brand: ReactNode;
  draftNamespace: string;
  /** A host can recover its pre-package drafts without changing the shared storage format. */
  legacyDraftKey?: (userId: string | null) => string;
  agentUrl: string;
  /** Prepare a host assistant draft; never submit paid work or upload originals. */
  requestCreativeAgent?: (choice: { projectId: string; revision: number; kind: "recipe" | "reference"; id: string; name: string }) => Promise<void>;
  creativeAssetUrl: (file: string) => string;
  generationHref: (module: string) => string;
  defaultGenerationModule: string;
  backgroundExportDescription?: string;
  backgroundExportOwnerOnly?: boolean;
  localSpeech?: { voice: boolean; voices?: Array<{ model: string; name: string; language: "uk" | "en" }> };
  silenceAnalysis?: (projectId: string, revision: number, clipId: string, options: Partial<SilenceOptions>, signal?: AbortSignal) => Promise<SilenceProposal & { projectId: string; revision: number }>;
  duckingAnalysis?: (projectId: string, revision: number, selection: DuckingSelection, options: Partial<DuckingOptions>, signal?: AbortSignal) => Promise<AudioDuckingProposal & { projectId: string; revision: number }>;
  cloudGeneration?: { apiBase: string; ownerOnly?: boolean };
  transcriptionDescription?: string;
  capture?: (url: string, viewport: { width: number; height: number }, signal?: AbortSignal) => Promise<EditorCaptureResult>;
  hookVariants?: boolean;
  productionTools?: (context: EditorProductionContext) => ReactNode;
  musicLibrary?: boolean;
  portableBundles?: {
    export: (projectId: string, revision: number) => Promise<Blob>;
    import: (file: File) => Promise<EditorProject>;
  };
  capabilities: { sharing: boolean; generation: boolean; transcription: boolean; audioExport: boolean; accountLibrary: boolean; creative: boolean };
  exportVideo?: (projectId: string, revision: number, timeline: Timeline, media: EditorMedia[], options: EditorExportOptions) => Promise<Blob | { blob: Blob; assetId?: string; filename?: string }>;
};
const defaultHost: EditorHost = {
  request: editorRequest,
  projectUrl: id => id ? `/video-editor?${new URLSearchParams({ project: id })}` : "/video-editor",
  brand: <a href="/" aria-label="Open Video Kit home" style={{ color: "inherit", fontWeight: 650, textDecoration: "none", whiteSpace: "nowrap", letterSpacing: "-.03em" }}>Open Video Kit</a>,
  draftNamespace: "local",
  agentUrl: "/mcp",
  creativeAssetUrl: file => `/creative-assets/${file}`,
  generationHref: () => { throw new Error("Connect a generation provider first."); },
  defaultGenerationModule: "",
  capabilities: { sharing: false, generation: false, transcription: false, audioExport: true, accountLibrary: true, creative: true },
};
const HostContext = createContext(defaultHost);
export function EditorHostProvider({ value, children }: { value?: Partial<EditorHost>; children: ReactNode }) {
  const host = useMemo(() => ({ ...defaultHost, ...value, capabilities: { ...defaultHost.capabilities, ...value?.capabilities } }), [value]);
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>;
}
export const useEditorHost = () => useContext(HostContext);

/** Both HTTP hosts implement the same authenticated portable-project endpoints. */
export const httpPortableBundles: NonNullable<EditorHost["portableBundles"]> = {
  async export(projectId, revision) {
    const response = await fetch(`/api/video-editor/${encodeURIComponent(projectId)}/bundle?revision=${revision}`);
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error?.message || body.error || "Could not export the project bundle."); }
    return response.blob();
  },
  async import(file) {
    if (!file.size || file.size > 100 * 1024 ** 2) throw new Error("Project ZIP must be between 1 byte and 100 MiB.");
    return editorRequest<EditorProject>("/api/video-editor/bundle", { method: "POST", headers: { "Content-Type": "application/zip" }, body: file });
  },
};
export const httpCapture: NonNullable<EditorHost["capture"]> = (url, viewport, signal) => editorRequest<EditorCaptureResult>("/api/video-editor/capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, viewport }), signal });
export const httpSilenceAnalysis: NonNullable<EditorHost["silenceAnalysis"]> = (projectId, revision, clipId, options, signal) => editorRequest(`/api/video-editor/${encodeURIComponent(projectId)}/silence`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, clipId, options }), signal });
export const httpDuckingAnalysis: NonNullable<EditorHost["duckingAnalysis"]> = (projectId, revision, selection, options, signal) => editorRequest(`/api/video-editor/${encodeURIComponent(projectId)}/ducking`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision, ...selection, options }), signal });
