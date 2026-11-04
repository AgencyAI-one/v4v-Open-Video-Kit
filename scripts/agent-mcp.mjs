import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
let sdkAvailable = false; try { require.resolve("@modelcontextprotocol/sdk/client/index.js"); sdkAvailable = true; } catch {}
const cli = path.join(root, "dist/cli/index.js");
if (!existsSync(cli) || !sdkAvailable) {
  console.error("Open Video Kit needs first-run setup. In its folder run npm run setup, then reconnect this MCP server. No packages or models are installed by connecting MCP.");
  process.exitCode = 1;
} else {
  process.argv = [process.execPath, cli, "mcp", "--root", path.resolve(process.env.V4V_KIT_ROOT || path.join(root, ".v4v"))];
  await import(new URL("../dist/cli/index.js", import.meta.url).href);
}
