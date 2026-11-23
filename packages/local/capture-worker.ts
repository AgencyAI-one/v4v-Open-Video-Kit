import path from "node:path";
import { KitError } from "./errors.js";
import { capturePublicPage } from "./capture.js";

// Only the trusted host starts this entrypoint with an owned temporary directory.
async function main() {
  if (process.getuid?.() === 0) throw new Error("Capture worker refuses root.");
  let input = "";
  for await (const chunk of process.stdin) { input += chunk; if (Buffer.byteLength(input) > 20000) throw new Error("Capture input exceeds its limit."); }
  const { url, options, mode } = JSON.parse(input);
  await capturePublicPage(url, path.join(process.argv[2], "capture"), options, {}, undefined, mode === "article" ? "article" : "product");
}
void main().catch(error => { process.stderr.write(JSON.stringify(error instanceof KitError ? { code: error.code, message: error.message, status: error.status, details: error.details } : { code: "IO_ERROR", message: "Capture worker could not finish.", status: 503 })); process.exitCode = 1; });
