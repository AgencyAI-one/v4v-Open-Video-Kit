import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
import { CAPTURE_BROWSER_ARGS, capturePublicPage, type CapturePorts } from "../packages/local/capture.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes } from "../packages/local/files.js";
import { captureProjectSources } from "../packages/local/capture-project.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { emptyTimeline } from "../packages/core/schema.js";

let directory: string, logo: Buffer;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "v4v-capture-test-"));
  const file = path.join(directory, "logo.png");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=purple:s=80x60:d=0.1", "-frames:v", "1", file]); logo = await readFile(file);
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });
const html = `<!doctype html><html lang="uk"><head><title>Місто Нотатки</title><meta name="description" content="Original fictional product fixture"><style>body{margin:0;background:#f4eedf;color:#27221e;font:24px Arial,sans-serif;padding:32px}h1{font-size:48px}p{max-width:700px}.hidden{display:none}</style></head><body><main><img src="/logo.png" alt="Місто Нотатки logo"><h1>Нотатки для ваших ідей</h1><p>Збирайте думки в одному місці.<span class="hidden">INVISIBLE CLAIM</span></p><p>Тестовий продукт для демонстрації.</p></main><img src="http://127.0.0.1/private"><script>fetch('http://169.254.169.254/latest/meta-data/').catch(()=>{});fetch('/submit',{method:'POST',body:'blocked'}).catch(()=>{});new WebSocket('wss://socket.example.test/');</script></body></html>`;
describe("public product capture", () => {
  it("captures actual browser pixels, editable source media, observations and unverified source-backed claims", async () => {
    const fetched: string[] = [], output = path.join(directory, "capture");
    const ports: CapturePorts = {
      // Controlled original fixture only. Production capture does not accept these ports
      // from user input and requires sandboxed Chromium; no network leaves this test.
      browser: () => chromium.launch({ headless: true, args: [...CAPTURE_BROWSER_ARGS, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] }),
      request: async url => {
        fetched.push(url);
        if (url === "https://product.example.test/") return { url, status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: Buffer.from(html) };
        if (url === "https://product.example.test/logo.png") return { url, status: 200, headers: { "content-type": "image/png" }, body: logo };
        return { url, status: 404, headers: {}, body: Buffer.alloc(0) };
      },
    };
    const store = new ProjectStore(path.join(directory, "workspace")), project = await store.create(emptyTimeline(), "product");
    const imported = await captureProjectSources(store, project.id, project.revision, "https://product.example.test/", output, { viewport: { width: 960, height: 640 }, settleMs: 100 }, ports);
    const result = imported.capture;
    expect(imported.project.revision).toBe(project.revision + 1); expect(imported.project.timeline).toEqual(project.timeline);
    expect(imported.project.media).toHaveLength(2); expect(imported.screen.capture.sourceId).toBe(result.id);
    expect((await store.get(project.id)).assets.every(asset => asset.provenance?.capturedAt === result.capturedAt)).toBe(true);
    expect(result).toMatchObject({ format: "v4v-capture", title: "Місто Нотатки", language: "uk", viewport: { width: 960, height: 640 } });
    const screenshot = await readFile(path.join(output, "screen.png")); expect(screenshot.subarray(1, 4).toString()).toBe("PNG"); expect(screenshot.length).toBeGreaterThan(2000);
    expect(hashBytes(screenshot)).toBe(result.screenshot.sha256);
    expect(result.assets).toHaveLength(1); expect(result.assets[0]).toMatchObject({ sha256: hashBytes(logo), logoCandidate: true, license: "unknown" });
    expect(await readFile(path.join(output, result.assets[0].file))).toEqual(logo);
    expect(result.colors.map(c => c.value)).toContain("#f4eedf"); expect(result.fonts.some(font => font.value.includes("Arial"))).toBe(true);
    const facts = JSON.parse(await readFile(path.join(output, "facts.json"), "utf8"));
    expect(facts.facts.some((fact: { claim: string }) => fact.claim.includes("Збирайте думки"))).toBe(true);
    expect(facts.facts.every((fact: { verification: string; source: { url: string } }) => fact.verification === "unverified" && fact.source.url === result.url)).toBe(true);
    expect(JSON.stringify(facts)).not.toContain("INVISIBLE CLAIM");
    const style = JSON.parse(await readFile(path.join(output, "style-analysis.json"), "utf8")); expect(style.inferredStyleCandidates).toHaveLength(3); expect(style.inference).toContain("visual review");
    expect(fetched.some(url => /127\.0\.0\.1|169\.254|submit|socket/.test(url))).toBe(false);
    expect(result.blockedResources.some(item => item.url.includes("169.254"))).toBe(true);
    expect(result.blockedResources.some(item => item.url.endsWith("/submit"))).toBe(true);
    await expect(capturePublicPage("https://product.example.test/", output, {}, ports)).rejects.toMatchObject({ code: "EEXIST" });
    expect((await stat(path.join(output, "capture.json"))).size).toBeGreaterThan(0);
  }, 45000);
  it("rejects internal top-level URLs and cleans a newly created capture after a startup failure", async () => {
    await expect(capturePublicPage("http://localhost/", path.join(directory, "private"))).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(stat(path.join(directory, "private"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(capturePublicPage("https://example.com/", path.join(directory, "failed"), {}, { browser: async () => { throw new Error("Browser unavailable"); } })).rejects.toThrow("Browser unavailable");
    await expect(stat(path.join(directory, "failed"))).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("preserves captured files after a concurrent edit without overwriting the timeline or partially importing assets", async () => {
    const store = new ProjectStore(path.join(directory, "conflict-workspace")), project = await store.create(emptyTimeline(), "conflict"), output = path.join(directory, "conflict-capture");
    let changed = false;
    await expect(captureProjectSources(store, project.id, project.revision, "https://product.example.test/", output, { maxImages: 0, settleMs: 0 }, {
      browser: () => chromium.launch({ headless: true, args: [...CAPTURE_BROWSER_ARGS, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] }),
      request: async url => {
        if (!changed) { changed = true; await store.update(project.id, project.revision, { ...project.timeline, title: "Concurrent edit" }); }
        return { url, status: 200, headers: { "content-type": "text/html" }, body: Buffer.from("<html><body><h1>Captured source remains available</h1></body></html>") };
      },
    })).rejects.toMatchObject({ code: "CONFLICT", details: { directory: output, projectId: project.id } });
    expect((await store.get(project.id)).timeline.title).toBe("Concurrent edit"); expect((await store.get(project.id)).assets).toHaveLength(0);
    expect((await stat(path.join(output, "capture.json"))).size).toBeGreaterThan(0);
  }, 30000);
  it.skipIf(process.getuid?.() !== 0)("does not open untrusted public pages in unsandboxed root Chromium", async () => {
    await expect(capturePublicPage("https://example.com/", path.join(directory, "root"))).rejects.toMatchObject({ code: "UNSUPPORTED_CAPABILITY" });
    await expect(stat(path.join(directory, "root"))).rejects.toMatchObject({ code: "ENOENT" });
  });
});
