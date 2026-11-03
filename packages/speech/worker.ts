import { SpeechService } from "./service.js";
const [root, id] = process.argv.slice(2);
if (!root || !id) process.exitCode = 1;
else await new SpeechService(root).execute(id).catch(() => { process.exitCode = 1; });
