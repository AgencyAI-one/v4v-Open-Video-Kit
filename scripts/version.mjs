import { readFile, writeFile } from "node:fs/promises";
const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
await writeFile(new URL("../packages/core/version.ts", import.meta.url), `// Generated from package.json by the build.\nexport const ENGINE_VERSION = ${JSON.stringify(version)};\n`);
