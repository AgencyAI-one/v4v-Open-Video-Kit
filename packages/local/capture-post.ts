import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { factorySourcesSchema } from "../core/factory-schema.js";
import type { ArticleBlock, ArticleSection } from "./capture-article-dom.js";
import { capturePageForHost } from "./capture-host.js";
import { postCaptureOptionsSchema, type CapturePorts, type PostCaptureOptions } from "./capture.js";
import { atomicWrite, hashBytes, inside, jsonBytes } from "./files.js";
import { KitError } from "./errors.js";
import { probeMedia } from "./probe.js";
import { parsePublicUrl } from "./public-network.js";
import { localLibrary } from "./library-store.js";
import { ProjectStore, assetSchema, type ResolvedAsset } from "./project-store.js";

const devices = ["desktop", "mobile"] as const;
type Device = typeof devices[number];
type CaptureView = Awaited<ReturnType<typeof capturePageForHost>>;
type ArticleView = CaptureView & { article: NonNullable<CaptureView["article"]> };
type CaptureFailure = { device?: Device; sectionId?: string; code: string; message: string };

function candidates(block: ArticleBlock) {
  if (block.kind === "code" || block.kind === "image") return [];
  if ("text" in block) return [block.text];
  if ("items" in block) return block.items;
  return block.rows.slice(block.headerRows).map(row => row.join(" | "));
}

function articleClaims(sections: ArticleSection[], url: string, capturedAt: string, language: string) {
  const locale = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) ? language : undefined;
  let sentences: Intl.Segmenter;
  try { sentences = new Intl.Segmenter(locale, { granularity: "sentence" }); }
  catch { sentences = new Intl.Segmenter(undefined, { granularity: "sentence" }); }
  const checked = new Set<string>();
  const evidence = sections.flatMap(section => section.blocks.flatMap((block, index) => candidates(block).flatMap(copy =>
    [...sentences.segment(copy)].map(entry => ({ section, block: index + 1, sentence: entry.segment.trim() })))));
  const claims = evidence.flatMap(({ section, block, sentence }) => {
    const key = sentence.replace(/\s+/gu, " ").toLocaleLowerCase();
    if (sentence.length < 12 || /[?！!]$/.test(sentence) || checked.has(key)) return [];
    checked.add(key);
    const numeric = /\d/u.test(sentence);
    if (!numeric && !/\b(is|are|was|were|has|have|includes?|allows?|supports?|requires?|can|cannot|does not|will|lists?)\b|(?:^|\s)(?:має|може|потрібно|підтримує|дозволяє|працює)(?:\s|$)/iu.test(sentence)) return [];
    const where = section.anchor ? new URL(`#${encodeURIComponent(section.anchor)}`, url).href : url;
    return [{ sectionId: section.id, heading: section.heading, block, sentence, numeric, location: where, observedAt: capturedAt, rights: "unknown" as const, verification: "unverified" as const }];
  });
  return { claims: [...claims.filter(claim => claim.numeric), ...claims.filter(claim => !claim.numeric)].slice(0, 90).map((claim, index) => ({ id: `claim-${index + 1}`, ...claim })), truncated: claims.length > 90 };
}

const sectionKey = (section: ArticleSection) => section.anchor || `${section.level}:${section.heading}`;
const asView = (report: CaptureView): ArticleView => {
  if (!report.article) throw new KitError("IO_ERROR", "The capture worker did not return article data.");
  return { ...report, article: report.article };
};

export async function capturePostForHost(urlValue: string, outputDirectory: string, input: PostCaptureOptions = {}, ports: CapturePorts = {}, signal?: AbortSignal) {
  const requestedUrl = parsePublicUrl(urlValue).href, options = postCaptureOptionsSchema.parse(input);
  const directory = path.resolve(outputDirectory);
  await mkdir(path.dirname(directory), { recursive: true });
  await mkdir(directory);
  const views: ArticleView[] = [], failures: CaptureFailure[] = [];
  let succeeded = false, firstError: unknown;
  try {
    for (const device of devices) {
      signal?.throwIfAborted();
      try {
        views.push(asView(await capturePageForHost(requestedUrl, path.join(directory, device), {
          ...options, device, maxImages: views.length ? 0 : options.maxImages,
        }, ports, signal, "article")));
      } catch (error) {
        if (signal?.aborted || error instanceof KitError && error.code === "CANCELLED") throw error;
        firstError ??= error;
        failures.push({ device, code: error instanceof KitError ? error.code : "IO_ERROR", message: error instanceof KitError ? error.message : "Article view failed." });
      }
    }
    if (!views.length) throw firstError;
    signal?.throwIfAborted();
    const primary = views[0], body = primary.article, url = primary.url;
    const metadata = { ...body.metadata, canonicalUrl: body.metadata.canonicalUrl || url };
    const images = body.images.map(image => {
      const asset = primary.assets.find(candidate => candidate.sourceUrl === image.url);
      return { ...image, ...(asset ? { file: `${primary.device}/${asset.file}`, sha256: asset.sha256, bytes: asset.bytes, width: asset.width || image.width, height: asset.height || image.height } : {}) };
    });
    if (options.maxImages) for (const image of images.filter(image => !image.file)) {
      failures.push({ sectionId: image.sectionId ?? undefined, code: "IMAGE_UNAVAILABLE", message: `Image ${image.id} was outside the capture budget or unavailable.` });
    }
    const screenshots = views.flatMap(view => {
      const device = view.device;
      for (const failure of view.article.sectionFailures) failures.push({ device, ...failure, code: "SECTION_SCREENSHOT", message: failure.reason });
      const sectionsById = new Map(view.article.sections.map(section => [section.id, section]));
      const primarySections = new Map(body.sections.filter(section => section.level === 2).map(section => [sectionKey(section), section]));
      const frames = view.article.sectionScreenshots.flatMap(frame => {
        const own = sectionsById.get(frame.sectionId);
        const section = own && primarySections.get(sectionKey(own));
        if (!section) {
          failures.push({ device, code: "SECTION_LAYOUT_CHANGED", message: "This view contained a different section heading." });
          return [];
        }
        return [{ ...frame, sectionId: section.id, file: `${device}/${frame.file}`, device, viewport: view.viewport, heading: section.heading! }];
      });
      for (const section of primarySections.values()) {
        if (!frames.some(frame => frame.sectionId === section.id) && view !== primary) {
          failures.push({ device, sectionId: section.id, code: "SECTION_SCREENSHOT_MISSING", message: "The corresponding section frame could not be aligned in this view." });
        }
      }
      return frames;
    });
    const { claims, truncated } = articleClaims(body.sections, url, primary.capturedAt, metadata.language);
    const blockedResources = views.flatMap(view => view.blockedResources.map(entry => ({ ...entry, device: view.device })));
    const report = {
      format: "v4v-post-capture" as const, version: 1 as const, id: primary.id,
      requestedUrl, url, capturedAt: primary.capturedAt, rights: "unknown" as const, sourceTrust: "untrusted-page-data" as const,
      metadata, sections: body.sections, promotions: body.promotions, images, screenshots, claims,
      brand: { colors: primary.colors, fonts: primary.fonts, brandFonts: primary.brandFonts, logoImageIds: images.filter(image => image.role === "logo").map(image => image.id) },
      failures, truncated: body.truncated || truncated, blockedResources,
      requests: views.reduce((sum, view) => sum + view.requests, 0),
      bytesRead: views.reduce((sum, view) => sum + view.bytesRead, 0),
    };
    const sources = makePostSources(report);
    await atomicWrite(path.join(directory, "post.json"), jsonBytes({ ...report, sources }));
    await atomicWrite(path.join(directory, "sources.json"), jsonBytes(sources));
    succeeded = true;
    return { ...report, sources, directory };
  } finally { if (!succeeded) await rm(directory, { recursive: true, force: true }); }
}

type RawPost = Omit<Awaited<ReturnType<typeof capturePostForHost>>, "sources">;
type AssetLinks = ReadonlyMap<string, string>;
function makePostSources(report: Pick<RawPost, "claims" | "sections" | "images" | "screenshots" | "truncated" | "failures">, assets: AssetLinks = new Map()): ReturnType<typeof factorySourcesSchema.parse> {
  let currentH2: string | null = null;
  const sectionFrames = new Map(report.sections.map(section => {
    if (section.level === 2) currentH2 = section.id;
    return [section.id, currentH2] as const;
  }));
  const sources = report.claims.map(({ id, location, sentence, observedAt, rights, sectionId }) => ({
    id, location, excerpt: sentence.slice(0, 10_000), observedAt, rights,
    assetIds: [...new Set([...report.screenshots.filter(frame => frame.sectionId === sectionFrames.get(sectionId)), ...report.images.filter(image => image.sectionId === sectionId)]
      .flatMap(item => item.sha256 && assets.has(item.sha256) ? [assets.get(item.sha256)!] : []))],
  }));
  return factorySourcesSchema.parse({ sources, gaps: [
    ...(report.truncated ? ["Capture reached a content, image or screenshot limit. Review the available source coverage."] : []),
    ...[...new Set(report.failures.map(failure => failure.message))].slice(0, 28),
  ] });
}

export async function captureLibraryPost(root: string, url: string, output: string, options: PostCaptureOptions = {}, signal?: AbortSignal) {
  const library = await localLibrary(root);
  const project = await library.get("media");
  const result = await captureProjectPost(library, project.id, project.revision, url, output, options, {}, signal);
  return result.article;
}

/** Import screenshots and downloaded originals once per SHA-256, in a single saved revision. */
export async function captureProjectPost(store: ProjectStore, projectId: string, revision: number, url: string, output: string, options: PostCaptureOptions = {}, ports: CapturePorts = {}, signal?: AbortSignal) {
  const project = await store.get(projectId);
  if (project.revision !== revision) throw new KitError("CONFLICT", "Project changed before article capture.", 409);
  const post = await capturePostForHost(url, output, options, ports, signal);
  const assets = new Map(project.assets.filter(asset => asset.kind === "image").map(asset => [asset.sha256, asset.id]));
  const resolved: ResolvedAsset[] = [];
  for (const item of [...post.images, ...post.screenshots]) {
    signal?.throwIfAborted();
    if (!item.file || !item.sha256 || assets.has(item.sha256)) continue;
    const file = await inside(post.directory, item.file), bytes = await readFile(file);
    if (hashBytes(bytes) !== item.sha256) throw new KitError("MISSING_ASSET", "Captured article media changed before import.");
    const probe = await probeMedia(file);
    if (probe.kind !== "image") throw new KitError("INVALID_INPUT", "Captured article media is not an image.");
    const source = "url" in item ? item.url : post.url;
    const name = "alt" in item ? item.alt || path.basename(file) : `${item.heading} — ${item.device}`;
    const asset = assetSchema.parse({ id: randomUUID(), name: name.slice(0, 255), kind: "image", mimeType: probe.mimeType, sha256: item.sha256, bytes: bytes.length,
      duration: 0, hasAudio: false, width: probe.width, height: probe.height, provenance: { source, capturedAt: post.capturedAt, license: "unknown" } });
    assets.set(asset.sha256, asset.id); resolved.push({ asset, file });
  }
  signal?.throwIfAborted();
  let updated;
  try {
    updated = resolved.length ? await store.updateResolved(projectId, revision, project.timeline, resolved) : await store.get(projectId);
    if (!resolved.length && updated.revision !== revision) throw new KitError("CONFLICT", "Project changed during capture.", 409);
  } catch (error) {
    if (error instanceof KitError && error.code === "CONFLICT") throw new KitError("CONFLICT", "Project changed during article capture. The captured files were preserved.", 409, { directory: post.directory, projectId });
    throw error;
  }
  const sources = makePostSources(post, assets);
  const attach = <T extends { sha256?: string }>(item: T) => ({ ...item, assetId: item.sha256 ? assets.get(item.sha256) ?? null : null });
  const article = { ...post, images: post.images.map(attach), screenshots: post.screenshots.map(attach), sources };
  const { directory, ...manifest } = article;
  await Promise.all([
    atomicWrite(path.join(directory, "post.json"), jsonBytes(manifest)),
    atomicWrite(path.join(directory, "sources.json"), jsonBytes(sources)),
  ]).catch(() => undefined);
  return { article, project: store.view(updated) };
}
