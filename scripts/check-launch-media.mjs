import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { hashBytes, readProjectArchive } from "../dist/local/index.js";
const manifest = JSON.parse(await readFile("launch/manifest.json", "utf8"));
for (const file of manifest.files) assert.equal(hashBytes(await readFile(`launch/${file.name}`)), file.sha256);
const bundle = readProjectArchive(await readFile("launch/project.zip")); assert.ok(bundle.project.timeline.clips.length >= 12);
const server = createServer(async (request, response) => {
  const file = request.url === "/film.mp4" ? ["open-video-kit.mp4", "video/mp4"] : request.url === "/guide.gif" ? ["onboarding.gif", "image/gif"] : null;
  if (file) { response.setHeader("Content-Type", file[1]); response.end(await readFile(`launch/${file[0]}`)); }
  else { response.setHeader("Content-Type", "text/html"); response.end('<video controls playsinline src="/film.mp4" style="height:90vh"></video><img src="/guide.gif" alt="Real Studio workflow">'); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch();
try {
  const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.locator("img").evaluate(image => image.decode());
  const playback = await page.locator("video").evaluate(async video => {
    video.muted = true;
    await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error("Incomplete launch playback")), 40000); video.addEventListener("ended", () => { clearTimeout(timeout); resolve(); }, { once: true }); video.play().catch(reject); });
    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, playedSeconds: video.currentTime, error: video.error };
  });
  assert.equal(playback.width, 720); assert.equal(playback.height, 1280); assert.ok(playback.playedSeconds >= 21); assert.equal(playback.error, null);
  await writeFile("launch/playback-review.json", JSON.stringify({ ...playback, editableProject: true, gifDecoded: true, audio: "Muted native playback; FFmpeg loudness is in manifest, no human listening claim." }, null, 2));
  console.log("Full launch film playback, GIF decode, hashes and editable ZIP passed.");
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
