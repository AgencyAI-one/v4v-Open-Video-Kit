import { readFile } from "node:fs/promises";
import { startRemoteKit } from "./remote-server.mjs";

const file = process.env.OVK_REMOTE_CONFIG;
if (!file) throw new Error("Set OVK_REMOTE_CONFIG to a private JSON file containing root, authFile, publicUrl, port, studioPassword and mcpToken. Keep secrets outside the workspace.");
const options = JSON.parse(await readFile(file, "utf8"));
const kit = await startRemoteKit(options);
console.log(JSON.stringify({ studio: `${options.publicUrl}/video-editor`, mcp: `${options.publicUrl}/mcp`, port: kit.port, authentication: "Studio: Basic kit/password; MCP: OAuth with explicit consent or separate Bearer token" }));
let closing = false;
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => {
  if (closing) return; closing = true;
  await kit.close(); process.exit(0);
});
