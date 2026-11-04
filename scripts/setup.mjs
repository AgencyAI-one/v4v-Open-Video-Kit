import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const available = name => { try { return require.resolve(name); } catch { return undefined; } };
const checkOnly = process.argv.includes("--check");
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error || result.status !== 0) throw new Error(`${path.basename(command)} ${args.join(" ")} failed${result.error ? `: ${result.error.message}` : ` (exit ${result.status})`}.`);
};
try {
  if (Number(process.versions.node.split(".")[0]) < 22) throw new Error("Install Node.js 22 or newer, then run npm run setup again.");
  const missing = [process.env.V4V_FFMPEG || "ffmpeg", process.env.V4V_FFPROBE || "ffprobe"].filter(command => spawnSync(command, ["-version"], { stdio: "ignore" }).status !== 0);
  if (missing.length) throw new Error(`Missing ${missing.join(", ")}. Install FFmpeg/FFprobe first; see START-HERE.uk.md. Setup does not run administrator commands.`);
  if (!checkOnly) {
    console.log("Installing pinned project dependencies, building Kit and preparing Chromium…");
    // npm supplies its own CLI path even on Windows; no shell interpolation.
    const npm = process.env.npm_execpath;
    if (!npm || !existsSync(npm)) throw new Error("Start this script with npm run setup so the installed npm CLI can be used.");
    if (existsSync(path.join(root, "packages/cli/index.ts"))) {
      run(process.execPath, [npm, "ci", "--no-audit", "--no-fund"]);
      run(process.execPath, [npm, "run", "build"]);
    }
    const playwright = available("playwright/package.json");
    if (!playwright) throw new Error("Install the package's npm dependencies first. Source checkouts use npm run setup; a packed distribution should be installed with npm install /path/to/package.tgz in your own project.");
    if (!process.env.V4V_CHROMIUM) run(process.execPath, [path.join(path.dirname(playwright), "cli.js"), "install", "chromium"]);
  }
  if (!existsSync(path.join(root, "dist/cli/index.js")) || !available("playwright/package.json")) throw new Error("Kit is not prepared. Run npm run setup first.");
  run(process.execPath, [path.join(root, "dist/cli/index.js"), "doctor"]);
  console.log("Ready. Open this folder in Claude Code or Codex and describe your film. npm run studio opens the editor; npm run --silent mcp starts the optional stdio tools. Both use .v4v in this folder.");
} catch (error) {
  console.error(`Setup incomplete: ${error.message}`);
  process.exitCode = 1;
}
