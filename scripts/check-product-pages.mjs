import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.PRODUCT_GALLERY_URL || "http://127.0.0.1:5193", output = ".cache/product-review";
await mkdir(output, { recursive: true });
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
const page = await context.newPage(), errors = [], failed = [];
page.on("pageerror", error => errors.push(error.message)); page.on("response", response => { if (response.status() >= 400) failed.push({ url: response.url(), status: response.status() }); });
try {
  await page.goto(`${base}/hooks/`); await page.locator("article").first().waitFor(); assert.equal(await page.locator("article").count(), 40);
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900); await page.screenshot({ path: `${output}/hooks-desktop.png` });
  await page.getByLabel("Category", { exact: true }).selectOption("demo"); assert.equal(await page.locator("article").count(), 4);
  await page.getByLabel("Language", { exact: true }).selectOption("uk"); await page.getByRole("heading", { name: "Почни з дії", exact: true }).waitFor();
  await page.getByRole("button", { name: "Копіювати формулу", exact: true }).first().click(); assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes("{{action}}"));
  await page.getByLabel("Категорія", { exact: true }).selectOption(""); await page.getByLabel("Мова", { exact: true }).selectOption("en");
  await page.getByLabel("Search", { exact: true }).fill("no matches at all"); assert.equal(await page.locator("article").count(), 0);
  await page.getByLabel("Search", { exact: true }).fill("");
  for (const video of await page.locator("article video").all()) {
    await video.evaluate(async element => { element.muted = true; await element.play(); }); await page.waitForTimeout(120);
    assert.ok(await video.evaluate(element => element.videoWidth === 720 && element.currentTime > 0 && !element.error)); await video.evaluate(element => element.pause());
  }
  const zip = await page.locator("article a[download]").first().getAttribute("href"), response = await context.request.get(new URL(zip, page.url()).href); assert.ok(response.ok()); assert.equal((await response.body()).subarray(0, 2).toString(), "PK");
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${output}/hooks-mobile.png` });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator("article").first().scrollIntoViewIfNeeded(); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700); await page.screenshot({ path: `${output}/hooks-mobile-example.png`, animations: "disabled" });
  await page.emulateMedia({ reducedMotion: "reduce" }); assert.equal(await page.locator("article").first().evaluate(element => getComputedStyle(element).animationName), "none");
  await page.goto(`${base}/product-videos/`); await page.locator("article").first().waitFor(); const recipes = await page.locator("article").count(); assert.equal(recipes, 12);
  // Exercise the entire native playback path, including media-backed scene changes.
  // Muting is for browser autoplay policy; audio quality is measured separately.
  const recipeVideos = await page.locator("article video").all();
  for (let offset = 0; offset < recipeVideos.length; offset += 3) {
    await Promise.all(recipeVideos.slice(offset, offset + 3).map(video => video.evaluate(async element => {
      element.muted = true; element.currentTime = 0;
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Recipe playback timed out")), 30000);
        element.addEventListener("ended", () => { clearTimeout(timeout); resolve(null); }, { once: true });
        element.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Recipe playback failed")); }, { once: true });
        element.loop = false; element.play().catch(reject);
      });
      if (element.videoWidth !== 720 || element.currentTime < 8.9) throw new Error("Incomplete recipe playback");
    })));
  }
  const pairs = page.getByRole("region", { name: "Owned reference and remix examples", exact: true });
  assert.equal(await pairs.getByRole("group").count(), 3);
  const pairVideos = await pairs.locator("video").all(); assert.equal(pairVideos.length, 6);
  for (let offset = 0; offset < pairVideos.length; offset += 2) {
    await Promise.all(pairVideos.slice(offset, offset + 2).map(video => video.evaluate(async element => {
      element.muted = true; element.loop = false; element.currentTime = 0;
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Reference-pair playback timed out")), 30000);
        element.addEventListener("ended", () => { clearTimeout(timeout); resolve(null); }, { once: true });
        element.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Reference-pair playback failed")); }, { once: true });
        element.play().catch(reject);
      });
      if (element.videoWidth !== 720 || element.currentTime < 8.9) throw new Error("Incomplete reference-pair playback");
    })));
  }
  await pairs.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${output}/reference-pairs-mobile.png`, animations: "disabled" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []); assert.deepEqual(failed, []);
  await writeFile(`${output}/browser.json`, JSON.stringify({ hooks: 40, playedHookVideos: 40, availableRecipes: recipes, playedFullRecipeVideos: recipes, playedReferencePairVideos: pairVideos.length, filters: "passed", bilingual: "passed", clipboard: "passed", zipDownload: "passed", mobileOverflow: false, reducedMotion: "passed", errors }, null, 2));
  console.log(`40 hook videos played; filters, bilingual copy, ZIP, mobile layout and reduced motion passed. ${recipes} recipe previews currently available.`);
} finally { await browser.close(); }
