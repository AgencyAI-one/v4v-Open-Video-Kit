import path from "node:path";
import { capturePublicPage } from "./capture.js";

// Only the trusted host starts this entrypoint with an owned temporary directory.
async function main() {
  if (process.getuid?.() === 0) throw new Error("Capture worker refuses root.");
  let input = "";
  for await (const chunk of process.stdin) { input += chunk; if (Buffer.byteLength(input) > 20000) throw new Error("Capture input exceeds its limit."); }
  const { url, options } = JSON.parse(input);
  await capturePublicPage(url, path.join(process.argv[2], "capture"), options);
}
void main().catch(error => { process.stderr.write(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
