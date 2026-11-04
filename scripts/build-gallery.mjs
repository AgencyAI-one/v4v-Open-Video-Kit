import { mkdir, cp, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { CREATIVE_STYLES, TECHNIQUES } from "../dist/core/index.js";
import manifest from "../dist/core/font-manifest.js";
import { validateStylePack, validateTechniquePack } from "../dist/local/index.js";

const output = path.resolve(process.argv[2] || ".cache/gallery-dist");
for (const style of CREATIVE_STYLES) await validateStylePack(path.resolve("library/styles", style.id));

for (const item of TECHNIQUES) {
  const pack = await validateTechniquePack(path.resolve("library/techniques", item.id), { probe: true });
  if (pack.manifest.status !== "verified") throw new Error(`${item.id} needs recorded visual review.`);
}

await mkdir(output, { recursive: true });
await cp("library", path.join(output, "library"), { recursive: true });
await cp("public/fonts", path.join(output, "fonts"), { recursive: true });
await build({ entryPoints: ["packages/editor/gallery-entry.tsx"], bundle: true, outfile: path.join(output, "gallery.js"), format: "esm", target: "chrome120", alias: { os: "./packages/renderer/browser-os.ts" }, minify: true });
const font = manifest.find(f => f.id === "inter");
await writeFile(path.join(output, "fonts.css"), font.faces.map(face => `@font-face{font-family:Inter;src:url(.${face.path}) format('woff2');font-weight:${font.weights.join(" ")};unicode-range:${face.unicodeRange};font-display:swap}`).join("\n") + "\nbody{margin:0}\n");
await writeFile(path.join(output, "index.html"), '<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'self\';script-src \'self\';style-src \'self\' \'unsafe-inline\';img-src \'self\';media-src \'self\';font-src \'self\'"><title>Open Video Kit — стилі та прийоми</title><link rel="stylesheet" href="./fonts.css"><link rel="stylesheet" href="./gallery.css"></head><body><div id="root"></div><script type="module" src="./gallery.js"></script></body></html>');
process.stdout.write(`Static gallery prepared at ${output}. Serve over HTTP. Nothing has been published.\n`);
