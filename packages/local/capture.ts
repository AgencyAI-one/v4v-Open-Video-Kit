import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { chromium, devices, type Browser } from "playwright";
import { z } from "zod";
import { CREATIVE_STYLES } from "../core/library.js";
import { atomicWrite, hashBytes, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";
import { probeMedia } from "./probe.js";
import { parsePublicUrl, requestPublicResource, type PublicResponse, type PublicRequestOptions } from "./public-network.js";
import { extractArticleDom } from "./capture-article-dom.js";
import { capturedBrandFonts } from "./capture-fonts.js";
import { brandFontFormat } from "../core/brand-font.js";
import { amazonProductImages, hideAmazonAppInterstitial, isAmazonProductPage } from "./capture-amazon.js";

export const MAX_CAPTURE_IMAGES = 16;
export const captureOptionsSchema = z.object({
  device: z.enum(["desktop", "mobile"]).default("desktop"),
  viewport: z.object({ width: z.number().int().min(320).max(1920), height: z.number().int().min(320).max(1920) }).strict().optional(),
  selector: z.string().min(1).max(300).optional(),
  settleMs: z.number().int().min(0).max(3000).default(750),
  maxImages: z.number().int().min(0).max(MAX_CAPTURE_IMAGES).default(4),
}).strict();
export const postCaptureOptionsSchema = z.object({
  maxImages: z.number().int().min(0).max(24).default(16),
  maxSections: z.number().int().min(1).max(16).default(12),
}).strict();
export type PostCaptureOptions = z.input<typeof postCaptureOptionsSchema>;
export type CaptureMode = "product" | "article";
const articleViewOptions = captureOptionsSchema.extend({ maxImages: postCaptureOptionsSchema.shape.maxImages, maxSections: postCaptureOptionsSchema.shape.maxSections });
export type ArticleViewOptions = z.input<typeof articleViewOptions>;
export const captureViewOptions = (options: CaptureOptions | ArticleViewOptions, mode: CaptureMode) =>
  mode === "article" ? articleViewOptions.parse(options) : { ...captureOptionsSchema.parse(options), maxSections: 0 };
export type CaptureOptions = z.input<typeof captureOptionsSchema>;
/** Host ports are trusted application code, never accepted from CLI/MCP/HTTP input. */
export type CapturePorts = {
  request?: (url: string, options: PublicRequestOptions) => Promise<PublicResponse>;
  browser?: () => Promise<Browser>;
};
export const CAPTURE_BROWSER_ARGS = ["--disable-dev-shm-usage", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"];
async function sandboxedBrowser() {
  if (process.getuid?.() === 0) throw new KitError("UNSUPPORTED_CAPABILITY", "Public-page capture requires sandboxed Chromium under a non-root user. Run local Studio as your regular user, or configure an isolated capture worker. Native rendering remains available.", 503);
  return chromium.launch({ headless: true, chromiumSandbox: true, executablePath: process.env.V4V_CHROMIUM || undefined, args: CAPTURE_BROWSER_ARGS });
}
const colorDistance = (a: string, b: string) => [1, 3, 5].reduce((sum, i) => sum + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0);

/** Read-only public-page capture. No session cookies, form submissions, account login or browser DNS. */
export async function capturePublicPage(urlValue: string, outputDirectory: string, input: CaptureOptions | ArticleViewOptions = {}, ports: CapturePorts = {}, parentSignal?: AbortSignal, mode: CaptureMode = "product") {
  const requestedUrl = parsePublicUrl(urlValue).href, parsed = captureViewOptions(input, mode), options = { ...parsed, viewport: parsed.viewport || (parsed.device === "mobile" ? { width: 390, height: 844 } : { width: 1280, height: 800 }) }, directory = path.resolve(outputDirectory);
  const request = ports.request || requestPublicResource, signal = AbortSignal.any([AbortSignal.timeout(45000), ...(parentSignal ? [parentSignal] : [])]);
  if (signal.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499);
  await mkdir(path.dirname(directory), { recursive: true }); await mkdir(directory, { recursive: false });
  let browser: Browser | undefined, succeeded = false, bytesRead = 0, requests = 0;
  let resourcesActive = 0, reservedBytes = 0, pageRequests = 0, productImageRequests = 0;
  const priorityImages = new Set<string>();
  let userAgent: string | undefined, stage = "browser";
  const waiting: Array<() => void> = [];
  const blocked: Array<{ url: string; reason: string }> = [], cache = new Map<string, PublicResponse>();
  const abort = () => { void browser?.close(); }; signal.addEventListener("abort", abort, { once: true });
  const fetchResource = async (url: string, maxBytes: number) => {
    parsePublicUrl(url);
    requests++;
    if (priorityImages.has(url)) {
      if (++productImageRequests > 16) throw new KitError("INVALID_INPUT", "Capture exceeded 16 priority product image requests.");
    } else if (++pageRequests > 120) throw new KitError("INVALID_INPUT", "Capture exceeded 120 resource requests.");
    while (resourcesActive >= 4) await new Promise<void>(resolve => waiting.push(resolve));
    if (signal.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499);
    const limit = Math.min(maxBytes, 60 * 1024 ** 2 - bytesRead - reservedBytes);
    if (limit < 1) throw new KitError("INVALID_INPUT", "Capture exceeded 60 MiB of page resources.", 413);
    resourcesActive++; reservedBytes += limit;
    try {
      const response = await request(url, { maxBytes: limit, followRedirects: false, signal, timeoutMs: 15000, userAgent });
      if (response.body.length > limit) throw new KitError("INVALID_INPUT", "Capture resource exceeded its reserved budget.", 413);
      bytesRead += response.body.length;
      if (response.status >= 200 && response.status < 300) {
        if (/^(image\/|text\/css)/.test(response.headers["content-type"] || "")) cache.set(url, response);
        else { try { brandFontFormat(response.body); cache.set(url, response); } catch { /* Other resources are not reusable media/font files. */ } }
      }
      return response;
    } finally { resourcesActive--; reservedBytes -= limit; for (const wake of waiting.splice(0)) wake(); }
  };
  try {
    browser = await (ports.browser || sandboxedBrowser)();
    if (signal.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499);
    const context = await browser.newContext({ viewport: options.viewport, ...(options.device === "mobile" ? { isMobile: true, hasTouch: true, userAgent: devices["Pixel 7"].userAgent } : {}), deviceScaleFactor: 1, locale: "en-US", timezoneId: "UTC", serviceWorkers: "block", acceptDownloads: false, ...(mode === "article" ? { javaScriptEnabled: false } : {}) });
    await context.routeWebSocket("**/*", socket => socket.close());
    await context.route("**/*", async route => {
      const req = route.request();
      try {
        if (mode === "article" && (req.resourceType() === "script" || req.isNavigationRequest() && req.frame().parentFrame())) {
          await route.abort("blockedbyclient");
          return;
        }
        if (!["GET", "HEAD"].includes(req.method())) throw new KitError("INVALID_INPUT", "Capture blocks requests that can submit data.");
        let redirects = 0; for (let previous = req.redirectedFrom(); previous; previous = previous.redirectedFrom()) if (++redirects > 5) throw new KitError("INVALID_INPUT", "Too many page redirects.");
        const response = cache.get(req.url()) || await fetchResource(req.url(), req.isNavigationRequest() ? 4 * 1024 ** 2 : 8 * 1024 ** 2);
        await route.fulfill({ status: response.status, headers: response.headers, body: req.method() === "HEAD" ? Buffer.alloc(0) : response.body });
      } catch (error) {
        if (blocked.length < 30) blocked.push({ url: req.url().slice(0, 8192), reason: error instanceof Error ? error.message : "Request blocked" });
        await route.abort("blockedbyclient").catch(() => undefined);
      }
    });
    const page = await context.newPage(); page.setDefaultTimeout(15000);
    userAgent = await page.evaluate(() => navigator.userAgent);
    context.on("page", popup => { if (popup !== page) void popup.close(); });
    page.on("dialog", dialog => { void dialog.dismiss(); });
    stage = "navigation";
    const response = await page.goto(requestedUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
    if (!response || !response.ok()) throw new KitError("IO_ERROR", `Page did not return a successful response (${response?.status() || "blocked"}).`, 422, { stage, httpStatus: response?.status() });
    const url = parsePublicUrl(page.url()).href;
    stage = "page_ready";
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 4000))]));
    if (options.settleMs) {
      await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => undefined);
      await page.waitForTimeout(options.settleMs);
      await page.evaluate(() => Promise.race([
        Promise.all([...document.images].filter(image => { const r = image.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }).slice(0, 30).map(image => image.decode().catch(() => undefined))),
        new Promise(resolve => setTimeout(resolve, 2000)),
      ]));
    }
    const amazon = mode === "product" && isAmazonProductPage(url);
    const productImages = amazon ? await page.evaluate(amazonProductImages) : [];
    if (amazon) {
      await page.evaluate(hideAmazonAppInterstitial);
      // Gallery URLs come from page data even when the ordinary page-request
      // budget is exhausted. Their bounded reserve shares all byte/time/SSRF limits.
      for (const image of productImages) priorityImages.add(image.url);
      const first = productImages[0];
      if (first) {
        try {
          const image = cache.get(first.url) || await fetchResource(first.url, 8 * 1024 ** 2);
          if (image.status >= 200 && image.status < 300) await page.evaluate(async source => {
            const main = document.querySelector<HTMLImageElement>('#landingImage, #main-image, #imgBlkFront, #imageBlock img, #imageBlock_feature_div img');
            if (main && main.naturalWidth < 1000) { main.srcset = ''; main.src = source; await main.decode().catch(() => undefined); }
          }, first.url);
        } catch { /* Keep the screenshot even when an original photo is unavailable. */ }
      }
      await page.evaluate(hideAmazonAppInterstitial);
    }
    const article = mode === "article" ? await page.evaluate(extractArticleDom) : undefined;
    if (article && (!article.metadata.title || !article.sections.some(section => section.blocks.some(block => block.kind !== "image")))) {
      throw new KitError("INVALID_INPUT", "No public article body was found. The page may require login or client-side rendering.", 422);
    }
    if (article?.metadata.canonicalUrl) {
      try { article.metadata.canonicalUrl = parsePublicUrl(article.metadata.canonicalUrl).href; }
      catch { article.metadata.canonicalUrl = null; }
    }
    const observations = await page.evaluate(() => {
      const colors = new Map<string, number>(), fonts = new Map<string, number>();
      const color = (value: string) => {
        const match = value.match(/^rgba?\(([^)]+)\)$/); if (!match) return;
        const channels = match[1].split(/[\s,/]+/).map(Number); if (channels.length > 3 && channels[3] < 0.5) return;
        const hex = `#${channels.slice(0, 3).map(n => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0")).join("")}`;
        colors.set(hex, (colors.get(hex) || 0) + 1);
      };
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      let count = 0, node: Node | null = document.body;
      while (node && count++ < 3000) {
        const element = node as HTMLElement, bounds = element.getBoundingClientRect();
        if (bounds.width > 0 && bounds.height > 0) {
          const style = getComputedStyle(element); color(style.color); color(style.backgroundColor); color(style.borderColor);
          if (element.textContent?.trim()) { const key = `${style.fontFamily} / ${style.fontWeight}`.slice(0, 300); fonts.set(key, (fonts.get(key) || 0) + 1); }
        }
        node = walker.nextNode();
      }
      const facts = [...document.querySelectorAll("h1,h2,h3,p,main li")].filter(element => {
        const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0;
      }).map(element => ({ text: ((element as HTMLElement).innerText || "").replace(/\s+/g, " ").trim().slice(0, 600), element: element.tagName.toLowerCase() })).filter(item => item.text.length >= 12).slice(0, 80);
      const images = [...document.images].filter(img => img.naturalWidth >= 24 && img.naturalHeight >= 24 && /^https?:/.test(img.currentSrc)).slice(0, 60).map(img => ({ url: img.currentSrc, alt: img.alt.slice(0, 500), width: img.naturalWidth, height: img.naturalHeight, logoCandidate: /logo|brand/i.test(`${img.alt} ${img.className} ${img.src}`) }));
      return { title: document.title.slice(0, 500), description: document.querySelector('meta[name="description"]')?.getAttribute("content")?.slice(0, 2000) || "", language: document.documentElement.lang.slice(0, 50),
        colors: [...colors].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([value, occurrences]) => ({ value, occurrences })),
        fonts: [...fonts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([value, occurrences]) => ({ value, occurrences })), facts, images };
    });
    stage = "screenshot";
    let screenshot: Buffer;
    if (options.selector) {
      const element = page.locator(options.selector).first(); await element.scrollIntoViewIfNeeded(); const bounds = await element.boundingBox();
      if (!bounds || bounds.width * bounds.height > 1920 ** 2 || bounds.width > 1920 || bounds.height > 3840) throw new KitError("INVALID_INPUT", "Selected capture region exceeds the screenshot size limit.");
      screenshot = await element.screenshot({ type: "png", animations: "disabled", timeout: 10000 });
    } else screenshot = await page.screenshot({ type: "png", fullPage: false, animations: "disabled", caret: "hide", timeout: 10000 });
    stage = "artifacts";
    await atomicWrite(path.join(directory, "screen.png"), screenshot);
    const sectionScreenshots: Array<{ sectionId: string; heading: string; file: string; sha256: string; bytes: number }> = [];
    const sectionFailures: Array<{ sectionId: string; reason: string }> = [];
    if (article) {
      const headings = article.sections.filter(section => section.level === 2);
      if (headings.length > options.maxSections) article.truncated = true;
      const selected = headings.slice(0, options.maxSections);
      if (selected.length) await mkdir(path.join(directory, "sections"));
      for (const section of selected) {
        try {
          const marker = page.locator(`[data-v4v-article-section="${section.id}"]`).first();
          await marker.evaluate(element => {
            scrollTo({ top: scrollY + element.getBoundingClientRect().top - 48, behavior: "instant" });
          }, undefined, { timeout: 2000 });
          const frame = await page.screenshot({ type: "png", animations: "disabled", caret: "hide", timeout: 5000 });
          const file = `sections/${section.id}.png`;
          await atomicWrite(path.join(directory, file), frame);
          sectionScreenshots.push({ sectionId: section.id, heading: section.heading!, file, sha256: hashBytes(frame), bytes: frame.length });
        } catch (error) {
          if (signal.aborted) throw error;
          sectionFailures.push({ sectionId: section.id, reason: "Section screenshot could not be captured." });
        }
      }
    }
    const brandFonts = await capturedBrandFonts(page, cache);
    await mkdir(path.join(directory, "fonts"));
    for (const [index, font] of brandFonts.entries()) {
      await atomicWrite(path.join(directory, "fonts", `font-${index + 1}.json`), jsonBytes(font));
      for (const face of font.faces) await atomicWrite(path.join(directory, "fonts", `${face.sha256}.${face.format}`), Buffer.from(face.data, "base64"));
    }
    const id = randomUUID(), capturedAt = new Date().toISOString(), assets: Array<{ sourceUrl: string; alt: string; file: string; sha256: string; bytes: number; width?: number; height?: number; logoCandidate: boolean; license: "unknown" }> = [];
    await mkdir(path.join(directory, "images"));
    const detectedImages = article ? article.images.map(image => ({ url: image.url, alt: image.alt, logoCandidate: image.role === "logo" }))
      : amazon ? productImages : observations.images.sort((a, b) => Number(b.logoCandidate) - Number(a.logoCandidate));
    const uniqueImages = [...new Map(detectedImages.map(image => [image.url, image])).values()];
    if (article && uniqueImages.length > options.maxImages) article.truncated = true;
    const candidates = uniqueImages.slice(0, amazon ? 16 : options.maxImages);
    for (const candidate of candidates) {
      if (assets.length >= options.maxImages) break;
      const temp = await mkdtemp(path.join(tmpdir(), "v4v-capture-image-"));
      try {
        const result = cache.get(candidate.url) || await fetchResource(candidate.url, 8 * 1024 ** 2);
        if (result.status < 200 || result.status >= 300) throw new Error("Image was not available.");
        const file = path.join(temp, "image"); await writeFile(file, result.body); const probe = await probeMedia(file);
        const extension = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/bmp": "bmp" } as Record<string, string>)[probe.mimeType];
        if (probe.kind !== "image" || !extension) throw new Error("Image format is not supported by the editor.");
        if (amazon && Math.max(probe.width || 0, probe.height || 0) < 1000) throw new Error("Amazon product photo is smaller than 1000 pixels.");
        const sha256 = hashBytes(result.body), relative = `images/${sha256}.${extension}`; await atomicWrite(path.join(directory, relative), await readFile(file));
        assets.push({ sourceUrl: candidate.url, alt: candidate.alt, file: relative, sha256, bytes: result.body.length, width: probe.width, height: probe.height, logoCandidate: candidate.logoCandidate, license: "unknown" });
      } catch (error) { if (signal.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499); if (blocked.length < 30) blocked.push({ url: candidate.url, reason: error instanceof Error ? error.message : "Image not imported" }); }
      finally { await rm(temp, { recursive: true, force: true }); }
    }
    const facts = observations.facts.map((fact, index) => ({ id: `${id}-${index + 1}`, claim: fact.text, source: { url, capturedAt, element: fact.element, screenshot: "screen.png" }, verification: "unverified" as const }));
    const palette = observations.colors.map(c => c.value);
    const matches = CREATIVE_STYLES.map(style => ({ id: style.id, score: palette.length ? Math.min(...palette.map(color => colorDistance(color, style.tokens.background))) + Math.min(...palette.map(color => colorDistance(color, style.tokens.accent))) : 0 })).sort((a, b) => a.score - b.score).slice(0, 3);
    const styleAnalysis = { format: "v4v-style-observations", version: 1, source: { url, capturedAt }, colors: observations.colors, fonts: observations.fonts, capturedFontFiles: brandFonts.map((font, index) => ({ family: font.family, file: `fonts/font-${index + 1}.json`, license: font.license })), inferredStyleCandidates: matches, inference: "Nearest installed palettes only; layout, motion and brand equivalence require visual review. Captured font files can be selected explicitly; capture does not determine their license." };
    const manifest = { format: "v4v-capture", version: 1, id, requestedUrl, url, capturedAt, viewport: options.viewport, device: options.device, selector: options.selector, title: observations.title, description: observations.description, language: observations.language,
      screenshot: { file: "screen.png", sha256: hashBytes(screenshot), bytes: screenshot.length }, assets, colors: observations.colors, fonts: observations.fonts, brandFonts, facts, styleAnalysis, factsFile: "facts.json", styleAnalysisFile: "style-analysis.json", blockedResources: blocked, requests, bytesRead,
      ...(article ? { article: { ...article, sectionScreenshots, sectionFailures } } : {}) };
    if (signal.aborted) throw new KitError("CANCELLED", "Capture cancelled or timed out.", 499);
    await atomicWrite(path.join(directory, "facts.json"), jsonBytes({ format: "v4v-facts", version: 1, facts }));
    await atomicWrite(path.join(directory, "style-analysis.json"), jsonBytes(styleAnalysis));
    await atomicWrite(path.join(directory, "capture.json"), jsonBytes(manifest));
    succeeded = true; return { ...manifest, directory };
  } catch (error) {
    if (error instanceof KitError) throw error;
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) throw new KitError(parentSignal?.aborted ? "CANCELLED" : "RENDER_TIMEOUT", "Page capture timed out or was cancelled.", parentSignal?.aborted ? 499 : 504, { stage });
    throw new KitError(stage === "browser" ? "UNSUPPORTED_CAPABILITY" : "IO_ERROR", `Page capture failed during ${stage}.`, 503, { stage });
  } finally {
    signal.removeEventListener("abort", abort); await browser?.close(); if (!succeeded) await rm(directory, { recursive: true, force: true });
  }
}
