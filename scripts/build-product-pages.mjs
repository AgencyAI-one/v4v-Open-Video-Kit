// Prepare static public libraries; publishing is a separate explicitly authorized action.
import { mkdir, readFile, writeFile, cp } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { PRODUCT_HOOKS, PRODUCT_RECIPES } from "../dist/core/index.js";
import { hashBytes, listReferencePairs, bundledReferencePairDirectory, bundledReferencePairFile } from "../dist/local/index.js";
import fonts from "../dist/core/font-manifest.js";
const draft = process.argv.includes("--draft"), output = path.resolve(process.argv.find((value, index) => index > 1 && !value.startsWith("--")) || ".cache/product-pages"), examples = [];
for (const [kind, definitions] of [["hooks", PRODUCT_HOOKS], ["recipes", PRODUCT_RECIPES]]) for (const definition of definitions) {
  const directory = path.resolve("library", kind, definition.id);
  try {
    const manifest = JSON.parse(await readFile(path.join(directory, "manifest.json"), "utf8"));
    if (manifest.status !== "reviewed" && !draft) throw new Error(`${kind}/${definition.id} has no recorded visual review.`);
    for (const file of manifest.files) if (hashBytes(await readFile(path.join(directory, file.name))) !== file.sha256) throw new Error(`Changed artifact: ${kind}/${definition.id}/${file.name}`);
    await cp(directory, path.join(output, "library", kind, definition.id), { recursive: true }); examples.push({ id: definition.id, kind });
  } catch (error) { if (!draft || error.code !== "ENOENT") throw error; }
}
await mkdir(output, { recursive: true }); await cp("public/fonts", path.join(output, "fonts"), { recursive: true });
await build({ entryPoints: ["packages/editor/product-gallery-entry.tsx"], bundle: true, outfile: path.join(output, "product-gallery.js"), format: "esm", target: "chrome120", minify: true });
await writeFile(path.join(output, "examples.json"), JSON.stringify(examples));
const pairs = await listReferencePairs({ includeUnreviewed: draft, verify: true });
for (const pair of pairs) {
  const directory = path.join(output, "library/remixes", pair.id);
  await cp(bundledReferencePairDirectory(pair.id), directory, { recursive: true });
  for (const name of ["reference.mp4", "reference-poster.png", "reference-project.zip"]) await cp(bundledReferencePairFile(pair.id, name), path.join(directory, name));
}
await writeFile(path.join(output, "reference-pairs.json"), JSON.stringify(pairs.map(pair => ({ id: pair.id }))));
const font = fonts.find(font => font.id === "inter");
await writeFile(path.join(output, "fonts.css"), font.faces.map(face => `@font-face{font-family:Inter;src:url(.${face.path}) format('woff2');font-weight:${font.weights.join(" ")};unicode-range:${face.unicodeRange};font-display:swap}`).join("\n") + "\nbody{margin:0}");
for (const [route, mode, title] of [["hooks", "hooks", "40 product-video hooks · V4V"], ["product-videos", "recipes", "12 editable product films · V4V"]]) {
  await mkdir(path.join(output, route), { recursive: true });
  await writeFile(path.join(output, route, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${draft ? '<meta name="robots" content="noindex,nofollow">' : ""}<meta http-equiv="Content-Security-Policy" content="default-src 'self';script-src 'self';style-src 'self' 'unsafe-inline';img-src 'self';media-src 'self';font-src 'self'"><title>${title}</title><link rel="stylesheet" href="../fonts.css"><link rel="stylesheet" href="../product-gallery.css"></head><body data-mode="${mode}">${draft ? '<p style="margin:0;padding:8px 20px;background:#f6d6a2;font:13px system-ui">Private draft preview · visual reviews pending</p>' : ""}<div id="root"></div><script type="module" src="../product-gallery.js"></script></body></html>`);
}
console.log(`Prepared ${examples.length} examples at ${output}. ${draft ? "Draft only." : "Nothing published."}`);
