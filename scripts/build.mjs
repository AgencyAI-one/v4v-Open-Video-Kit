import { mkdir, writeFile, copyFile, readdir, readFile } from "node:fs/promises";
import { build } from "esbuild";
import { getHyperframeRuntimeScript } from "@hyperframes/core/runtime-script";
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
await mkdir("public/hyperframes", { recursive: true });
await writeFile("public/hyperframes/runtime.js", getHyperframeRuntimeScript());
await writeFile("public/hyperframes/runner.html", `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"></head><body style="margin:0;overflow:hidden"><script src="./runner.js"></script></body></html>`);
await build({ entryPoints: ["packages/renderer/hyperframes-runner.ts"], bundle: true, outfile: "public/hyperframes/runner.js", format: "iife", target: "chrome120", minify: true, legalComments: "eof" });
await mkdir("public/schemas", { recursive: true });
await copyFile("packages/speech/infer.py", "dist/speech/infer.py");
const browserAliases = { os: "./packages/renderer/browser-os.ts" };
await build({ entryPoints: ["packages/renderer/browser.ts"], bundle: true, outfile: "dist/browser/renderer.js", format: "iife", target: "chrome120", sourcemap: true, alias: browserAliases });
await build({ entryPoints: ["packages/editor/studio-entry.tsx"], bundle: true, outfile: "dist/browser/studio.js", format: "esm", target: "chrome120", sourcemap: true, alias: browserAliases });
for (const file of (await readdir("packages/editor")).filter(file => file.endsWith(".css"))) await copyFile(`packages/editor/${file}`, `dist/editor/${file}`);
for (const [name, schema] of [["timeline", timelineSchema], ["operation", editorOperationSchema], ["style-profile", styleProfileSchema], ["reference-analysis", referenceAnalysisSchema], ["reference-review", referenceReviewSchema]]) {
  const json = z.toJSONSchema(schema, { io: "input", target: "draft-7" });
  json.title = name;
  json.$comment = "Structural schema. Use checkTimeline for cross-field constraints, source bounds, locked tracks and transition relationships.";
  await writeFile(`public/schemas/${name}.schema.json`, JSON.stringify(json, null, 2) + "\n");
}

await mkdir("public/codecs", { recursive: true });
for (const file of ["hevc-decode.js", "hevc-decode.wasm"]) await copyFile(`node_modules/@hevcjs/core/wasm/${file}`, `public/codecs/${file}`);

await copyFile("docs/licenses/HEVC-MIT.txt", "public/codecs/HEVC-MIT.txt");
