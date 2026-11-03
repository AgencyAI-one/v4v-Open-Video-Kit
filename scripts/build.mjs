import { mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { zodToJsonSchema } from "zod-to-json-schema";
import { timelineSchema } from "../dist/core/schema.js";
import { editorOperationSchema } from "../dist/core/operations.js";
await mkdir("dist/browser", { recursive: true });
await mkdir("public/schemas", { recursive: true });
await build({ entryPoints: ["packages/renderer/browser.ts"], bundle: true, outfile: "dist/browser/renderer.js", format: "iife", target: "chrome120", sourcemap: true });
for (const [name, schema] of [["timeline", timelineSchema], ["operation", editorOperationSchema]]) {
  const json = zodToJsonSchema(schema, { name, $refStrategy: "root" });
  json.$comment = "Structural schema. Use checkTimeline for cross-field constraints, source bounds, locked tracks and transition relationships.";
  await writeFile(`public/schemas/${name}.schema.json`, JSON.stringify(json, null, 2) + "\n");
}
