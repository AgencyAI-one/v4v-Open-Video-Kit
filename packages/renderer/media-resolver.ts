import type { EditorMedia } from "../core/schema.js";

/** Inject storage at the boundary. The renderer never imports auth, a database or IndexedDB. */
export type MediaResolver = (media: EditorMedia, signal: AbortSignal) => Promise<Blob>;
let configuredResolver: MediaResolver | undefined;

export function configureMediaResolver(resolver?: MediaResolver) {
  configuredResolver = resolver;
}

export const loadMediaBlob: MediaResolver = async (media, signal) => {
  if (configuredResolver) return configuredResolver(media, signal);
  const response = await fetch(media.url, { signal });
  if (!response.ok) throw new Error(`Cannot load ${media.name} (${response.status}).`);
  return response.blob();
};
