import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { factorySourcesSchema } from "../packages/core/factory-schema.js";
import { emptyTimeline } from "../packages/core/schema.js";
import { CAPTURE_BROWSER_ARGS, type CapturePorts } from "../packages/local/capture.js";
import { capturePostForHost, captureProjectPost } from "../packages/local/capture-post.js";
import { ProjectStore } from "../packages/local/project-store.js";

const html = `<!doctype html><html lang="en"><head>
<title>Make a studio field guide</title><meta name="description" content="Field guide for our studio">
<link rel="canonical" href="/blog/field-guide"><meta property="og:image" content="/hero.png">
<script type="application/ld+json">{"@type":"BlogPosting","author":{"name":"Kit Test"},"datePublished":"2026-11-21"}</script>
<meta property="article:modified_time" content="2026-11-22T08:01:00Z"></head>
<body><nav>Navigation must not be in the body.</nav><main><header><h1>Make a studio field guide</h1><span>7 minute read</span></header><article>
<h2 id="first">First section</h2><p>The workshop schedules 25 slots in 30 days. A second sentence is useful.</p>
<ul><li>Arrange materials</li><li>Save 3 sample cards</li></ul><figure><img src="/inside.png" alt="Sample card" loading="lazy"><figcaption>Example card</figcaption></figure>
<div data-cta>Buy now for 75 dollars</div><h2 id="second">Second section</h2><h3>Limits</h3>
<blockquote>Each editor has 100 approved operations per 24 hours.</blockquote>
<table><thead><tr><th>Type</th><th>Amount</th></tr></thead><tbody><tr><td>Photos</td><td>3</td></tr></tbody></table>
<pre>const count = 3;</pre><aside role="note">Review the saved revisions.</aside><img src="/same.png" alt="Same bytes">
<form action="/private-form"><p>Account form</p></form></article></main>
<script src="/untrusted.js"></script><footer>Unrelated footer</footer></body></html>`;

const fixture = async (mobileFails = false) => {
  const image = await readFile("tests/fixtures/capture-logo.png");
  const requests: string[] = [];
  const ports: CapturePorts = {
    browser: () => chromium.launch({ args: [...CAPTURE_BROWSER_ARGS, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])] }),
    request: async (url, options) => {
      requests.push(url);
      if (mobileFails && /Mobile/.test(options.userAgent || "")) return { url, status: 403, headers: { "content-type": "text/html" }, body: Buffer.from("Access denied") };
      return { url, status: 200, headers: { "content-type": url.endsWith(".png") ? "image/png" : "text/html; charset=utf-8" }, body: url.endsWith(".png") ? image : Buffer.from(html) };
    },
  };
  return { ports, requests };
};

it("captures structured article content and two viewport sets, links sources, and deduplicates imported images", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "kit-article-"));
  try {
    const store = new ProjectStore(path.join(root, "workspace"));
    const initial = await store.create(emptyTimeline(), "article");
    const { ports, requests } = await fixture();
    const output = path.join(root, "capture");
    const { article, project } = await captureProjectPost(store, initial.id, initial.revision, "https://article.example.test/blog/field-guide", output, {}, ports);
    expect(project.revision).toBe(initial.revision + 1);
    expect(project.timeline).toEqual(initial.timeline);
    expect(article.metadata).toMatchObject({ author: "Kit Test", publishedAt: "2026-11-21", updatedAt: "2026-11-22T08:01:00Z", language: "en", readingTimeMinutes: 7, readingTimeEstimated: false });
    expect(article.sections.map(s => [s.level, s.heading])).toEqual([[2, "First section"], [2, "Second section"], [3, "Limits"]]);
    expect(article.sections.flatMap(s => s.blocks).map(b => b.kind)).toEqual(expect.arrayContaining(["paragraph", "list", "image", "quote", "table", "code", "callout"]));
    expect(article.promotions).toEqual([{ sectionId: "section-1", text: "Buy now for 75 dollars" }]);
    expect(article.claims.some(c => c.numeric && c.sentence.includes("25 slots in 30 days"))).toBe(true);
    expect(article.claims.every(c => !c.sentence.includes("75 dollars") && c.rights === "unknown")).toBe(true);
    expect(article.images).toHaveLength(3);
    expect(article.images.find(image => image.alt === "Sample card")).toMatchObject({ sectionId: "section-1", caption: "Example card", width: expect.any(Number), assetId: expect.any(String) });
    expect(new Set(article.images.map(i => i.assetId)).size).toBe(1);
    expect(article.screenshots).toHaveLength(4);
    expect(article.screenshots.filter(c => c.device === "mobile")).toHaveLength(2);
    expect(article.truncated).toBe(false);
    expect(article.failures).toEqual([]);
    expect(requests.every(url => !url.endsWith(".js") && !url.endsWith("private-form"))).toBe(true);
    expect(factorySourcesSchema.parse(JSON.parse(await readFile(path.join(output, "sources.json"), "utf8")))).toEqual(article.sources);
    expect(JSON.parse(await readFile(path.join(output, "post.json"), "utf8"))).toMatchObject({ screenshots: article.screenshots, images: article.images });
    expect(article.sources.sources.find(s => s.excerpt.includes("100 approved"))?.assetIds).toContain(article.screenshots.find(item => item.sectionId === "section-2")!.assetId);
  } finally { await rm(root, { recursive: true, force: true }); }
}, 45000);

it("reports viewport failures and screenshot limits, and rejects internal URLs before making requests", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "kit-article-partial-"));
  try {
    const { ports, requests } = await fixture(true);
    await expect(capturePostForHost("http://127.0.0.1/", path.join(root, "internal"), {}, ports)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(requests).toEqual([]);
    const report = await capturePostForHost("https://article.example.test/blog/field-guide", path.join(root, "capture"), { maxSections: 1 }, ports);
    expect(report.sections).toHaveLength(3);
    expect(report.screenshots).toHaveLength(1);
    expect(report.screenshots[0].device).toBe("desktop");
    expect(report.truncated).toBe(true);
    expect(report.failures).toEqual([expect.objectContaining({ device: "mobile" })]);
  } finally { await rm(root, { recursive: true, force: true }); }
}, 45000);
