import { mkdir, writeFile, copyFile, readdir, readFile } from "node:fs/promises";
import { build } from "esbuild";
import { z } from "zod";
import { timelineSchema } from "../dist/core/schema.js";
import { editorOperationSchema } from "../dist/core/operations.js";
import { styleProfileSchema } from "../dist/core/style-profile.js";
import { referenceAnalysisSchema, referenceReviewSchema } from "../dist/core/reference-style.js";
// Next consumes these emitted ESM files directly. A misplaced directive can work
// in local esbuild/Studio but fail the host's React Server Component build.
for (const file of (await readdir("dist/editor")).filter(name => name.endsWith(".js"))) {
  const source = await readFile(`dist/editor/${file}`, "utf8"), directive = source.match(/^[ \t]*["']use client["'];?$/m);
  if (directive) {
    const prefix = source.slice(0, directive.index).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").trim();
    if (prefix) throw new Error(`dist/editor/${file}: use client must precede imports and expressions for Next.js.`);
  }
}
await mkdir("dist/browser", { recursive: true });
await mkdir("public/schemas", { recursive: true });
await copyFile("packages/speech/infer.py", "dist/speech/infer.py");
await build({ entryPoints: ["packages/renderer/browser.ts"], bundle: true, outfile: "dist/browser/renderer.js", format: "iife", target: "chrome120", sourcemap: true });
await build({ entryPoints: ["packages/editor/studio-entry.tsx"], bundle: true, outfile: "dist/browser/studio.js", format: "esm", target: "chrome120", sourcemap: true });
for (const file of ["editor.module.css", "creative.module.css", "gallery.module.css", "studio.css"]) await copyFile(`packages/editor/${file}`, `dist/editor/${file}`);
for (const [name, schema] of [["timeline", timelineSchema], ["operation", editorOperationSchema], ["style-profile", styleProfileSchema], ["reference-analysis", referenceAnalysisSchema], ["reference-review", referenceReviewSchema]]) {
  const json = z.toJSONSchema(schema, { io: "input", target: "draft-7" });
  json.title = name;
  json.$comment = "Structural schema. Use checkTimeline for cross-field constraints, source bounds, locked tracks and transition relationships.";
  await writeFile(`public/schemas/${name}.schema.json`, JSON.stringify(json, null, 2) + "\n");
}
