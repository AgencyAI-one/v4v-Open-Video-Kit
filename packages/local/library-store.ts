import { ProjectStore, type Asset } from "./project-store.js";
import { emptyTimeline } from "../core/schema.js";
import { inside } from "./files.js";
import { KitError } from "./errors.js";

export async function localLibrary(root: string) {
  const workspace = await new ProjectStore(root).init(), library = await new ProjectStore(await inside(workspace.root, ".library")).init();
  try { await library.get("media"); }
  catch (error) {
    if (!(error instanceof KitError && error.code === "NOT_FOUND")) throw error;
    try { await library.create(emptyTimeline(), "media"); } catch (error) { if (!(error instanceof KitError && error.code === "CONFLICT")) throw error; }
  }
  return library;
}
export async function importLibraryMedia(root: string, file: string, options: { name?: string; provenance?: Asset["provenance"] } = {}) {
  const library = await localLibrary(root);
  for (let attempt = 0; attempt < 10; attempt++) {
    try { return await library.addAsset("media", (await library.get("media")).revision, file, options); }
    catch (error) { if (!(error instanceof KitError && error.code === "CONFLICT") || attempt === 9) throw error; }
  }
  throw new KitError("CONFLICT", "Library changed too often. Retry the import.", 409);
}
