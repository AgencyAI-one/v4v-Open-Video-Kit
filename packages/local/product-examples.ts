import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { PRODUCT_HOOKS } from "../core/product-hooks.js";
import { PRODUCT_RECIPES } from "../core/product-recipes.js";
import { OWNED_REFERENCE_PAIRS } from "../core/reference-pairs.js";
import { packageRoot } from "./render-host.js";
import { hashBytes } from "./files.js";
import { KitError } from "./errors.js";
import { importProjectArchive } from "./bundle.js";
import type { ProjectStore } from "./project-store.js";

export const productExampleKind = z.enum(["hooks", "recipes"]);
export type ProductExampleKind = z.infer<typeof productExampleKind>;
const fileSchema = z.object({ name: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.number().int().positive() });
const manifestSchema = z.object({ format: z.literal("v4v-product-example"), version: z.literal(1), id: z.string(), kind: productExampleKind, status: z.enum(["rendered-awaiting-visual-review", "reviewed"]), duration: z.number().positive(), width: z.number().positive(), height: z.number().positive(), files: z.array(fileSchema).min(6) });
export const PRODUCT_EXAMPLE_FILES = ["preview.mp4", "poster.png", "contact-sheet.png", "project.zip", "example.json", "layout-review.json", "manifest.json", "review.json"] as const;
export function bundledProductExampleDirectory(kind: ProductExampleKind, id: string) {
  productExampleKind.parse(kind);
  if (!(kind === "hooks" ? PRODUCT_HOOKS : PRODUCT_RECIPES).some(entry => entry.id === id)) throw new KitError("NOT_FOUND", "Product example not found.", 404);
  return path.join(packageRoot, "library", kind, id);
}
export async function listProductExamples(options: { includeUnreviewed?: boolean; verify?: boolean } = {}) {
  const result: { id: string; kind: ProductExampleKind; duration: number; width: number; height: number }[] = [];
  for (const kind of productExampleKind.options) for (const entry of kind === "hooks" ? PRODUCT_HOOKS : PRODUCT_RECIPES) {
    const directory = bundledProductExampleDirectory(kind, entry.id);
    try {
      const manifest = manifestSchema.parse(JSON.parse(await readFile(path.join(directory, "manifest.json"), "utf8")));
      if (manifest.id !== entry.id || manifest.kind !== kind || !options.includeUnreviewed && manifest.status !== "reviewed") continue;
      for (const name of PRODUCT_EXAMPLE_FILES.slice(0, 6)) {
        const file = manifest.files.find(file => file.name === name); if (!file) throw new Error("Missing example artifact");
        const target = path.join(directory, name); await access(target);
        if (options.verify) { const bytes = await readFile(target); if (bytes.length !== file.bytes || hashBytes(bytes) !== file.sha256) throw new Error("Changed example artifact"); }
      }
      result.push({ id: entry.id, kind, duration: manifest.duration, width: manifest.width, height: manifest.height });
    } catch (error) { if (options.verify && (error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  return result;
}
export async function createProductExample(store: ProjectStore, kind: ProductExampleKind, id: string) {
  const directory = bundledProductExampleDirectory(kind, id), manifest = manifestSchema.parse(JSON.parse(await readFile(path.join(directory, "manifest.json"), "utf8")));
  if (manifest.status !== "reviewed" || manifest.kind !== kind || manifest.id !== id) throw new KitError("INVALID_INPUT", "This example has not been reviewed.", 422);
  const bytes = await readFile(path.join(directory, "project.zip")), expected = manifest.files.find(file => file.name === "project.zip");
  if (!expected || bytes.length !== expected.bytes || hashBytes(bytes) !== expected.sha256) throw new KitError("INVALID_INPUT", "The example project failed its integrity check.", 422);
  return importProjectArchive(store, bytes);
}

export const REFERENCE_PAIR_FILES = ["reference.mp4", "remix.mp4", "reference-poster.png", "remix-poster.png", "reference-project.zip", "remix-project.zip", "comparison.png", "recipe.json", "layout-review.json", "manifest.json", "review.json"] as const;
const pairManifestSchema = z.object({ format: z.literal("v4v-owned-reference-pair"), version: z.literal(1), id: z.string(), status: z.enum(["rendered-awaiting-visual-review", "reviewed"]), author: z.literal("V4V"), license: z.literal("Apache-2.0"), files: z.array(fileSchema) });
export function bundledReferencePairDirectory(id: string) {
  if (!OWNED_REFERENCE_PAIRS.some(entry => entry.id === id)) throw new KitError("NOT_FOUND", "Owned reference example not found.", 404);
  return path.join(packageRoot, "library", "remixes", id);
}
/** Reuse the same owned source bytes instead of shipping duplicate MP4s and ZIPs. */
export function bundledReferencePairFile(id: string, name: string) {
  const directory = bundledReferencePairDirectory(id), entry = OWNED_REFERENCE_PAIRS.find(pair => pair.id === id)!;
  if (!(REFERENCE_PAIR_FILES as readonly string[]).includes(name)) throw new KitError("NOT_FOUND", "Reference example file not found.", 404);
  const source = ({ "reference.mp4": "preview.mp4", "reference-poster.png": "poster.png", "reference-project.zip": "project.zip" } as Record<string, string>)[name];
  return source ? path.join(bundledProductExampleDirectory("recipes", entry.sourceRecipeId), source) : path.join(directory, name);
}
export async function listReferencePairs(options: { verify?: boolean; includeUnreviewed?: boolean } = {}) {
  const result: (typeof OWNED_REFERENCE_PAIRS)[number][] = [];
  for (const entry of OWNED_REFERENCE_PAIRS) {
    const directory = bundledReferencePairDirectory(entry.id);
    try {
      const manifest = pairManifestSchema.parse(JSON.parse(await readFile(path.join(directory, "manifest.json"), "utf8")));
      if (manifest.id !== entry.id || !options.includeUnreviewed && manifest.status !== "reviewed") continue;
      for (const name of REFERENCE_PAIR_FILES.slice(0, 9)) {
        const file = manifest.files.find(file => file.name === name); if (!file) throw new Error("Missing reference example artifact");
        const target = bundledReferencePairFile(entry.id, name); await access(target);
        if (options.verify) { const bytes = await readFile(target); if (bytes.length !== file.bytes || hashBytes(bytes) !== file.sha256) throw new Error("Changed reference example artifact"); }
      }
      result.push(entry);
    } catch (error) { if (options.verify && (error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  return result;
}
