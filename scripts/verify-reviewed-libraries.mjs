import { readFile, lstat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const manifest=JSON.parse(await readFile(path.join(root,"library/reviewed/provenance.json"),"utf8"));
if(manifest.version!==1||manifest.files.length!==3)throw new Error("Unknown creative source review manifest.");
for(const entry of manifest.files){
  if(typeof entry.path!=="string"||!/^packages\/renderer\/vendor\/[a-z-]+\.ts$/.test(entry.path))throw new Error("Unexpected reviewed source path.");
  const target=path.resolve(root,entry.path),stat=await lstat(target);
  if(stat.isSymbolicLink()||!stat.isFile()||stat.size>200000)throw new Error("Reviewed source must be a bounded regular file.");
  const hash=createHash("sha256").update(await readFile(target)).digest("hex");
  if(hash!==entry.sha256)throw new Error("Reviewed creative source changed. Inspect and renew its review before building.");
}
console.log("Reviewed creative source integrity verified (3 files; no downloads or upstream scripts).");
