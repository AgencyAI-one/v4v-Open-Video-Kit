import type { EditorMedia, Timeline } from "../core/schema.js";
type Draft = {
  timeline: Timeline;
  projectId: string | null;
  revision: number;
  media: EditorMedia[];
  dirty: boolean;
};
async function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("v4v-video-editor", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts");
      request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction<T>(
  store: string,
  mode: IDBTransactionMode,
  operation: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = database.transaction(store, mode);
      const request = operation(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    database.close();
  }
}
export const saveDraft = (key: string, draft: Draft) =>
  transaction("drafts", "readwrite", (s) => s.put(draft, key));
export const loadDraft = (key: string) =>
  transaction<Draft | undefined>("drafts", "readonly", (s) => s.get(key));
export const saveLocalFile = (id: string, blob: Blob) =>
  transaction("files", "readwrite", (s) => s.put(blob, id));
export const loadLocalFile = (id: string) =>
  transaction<Blob | undefined>("files", "readonly", (s) => s.get(id));
