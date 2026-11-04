import path from "node:path";
import { CREATIVE_STYLES, TECHNIQUES } from "../dist/core/index.js";
import { validateStylePack, validateTechniquePack } from "../dist/local/index.js";
for (const style of CREATIVE_STYLES) {
  const pack = await validateStylePack(path.resolve("library/styles", style.id), { probe: true });
  if (pack.manifest.status !== "verified") throw new Error(`${style.id} needs recorded visual review.`);
  process.stdout.write(`${style.id}: schema, hashes, sources and 12-second MP4 verified\n`);
}

for (const item of TECHNIQUES) {
  const pack = await validateTechniquePack(path.resolve("library/techniques", item.id), { probe: true });
  if (pack.manifest.status !== "verified") throw new Error(`${item.id} needs recorded visual review.`);
}
