// Actual Chromium text metrics for authored templates and reviewed HTML packages.
// Does not certify media text, contrast, transitions or human readability.
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { ASPECTS, CREATIVE_STYLES, EDITOR_FONT_CATALOG, ENGINE_VERSION, HTML_MOTION_PACKAGES, applyTemplateSceneLayout, clipSchema, demoTimeline, emptyTimeline, styleExampleTimeline } from '../dist/core/index.js';
import { ProjectStore, hashBytes } from '../dist/local/index.js';
import { openFrameSession } from '../dist/local/render-host.js';
const { values } = parseArgs({ options: { output: { type: 'string', default: '.cache/scene-layout-audit' } } });
const output = path.resolve(values.output); await mkdir(output, { recursive: true });
const store = new ProjectStore(path.join(output, 'host'));
const host = await store.create({ ...emptyTimeline(), width: 540, height: 960, clips: [clipSchema.parse({ id: 'host', kind: 'text', trackId: 'titles', start: 0, duration: .1, text: 'Audit host', opacity: 0 })] });
const session = await openFrameSession(store, await store.snapshot(host.id, host.revision)), results = [];
async function inspect(name, kind, aspect, timeline) {
  const report = await session.page.evaluate(raw => window.__v4vKit.textLayout({}, raw), timeline);
  const actionable = report.issues.filter(i => i.code !== 'TEXT_CONTRAST_REVIEW');
  results.push({ name, kind, aspect, width: timeline.width, height: timeline.height, report });
  process.stdout.write(`${kind} ${name} ${aspect} ${timeline.width}x${timeline.height}: ${JSON.stringify(actionable.map(i => ({ clipId: i.clipId, code: i.code, value: i.value })))}\n`);
}
try {
  for (const style of CREATIVE_STYLES) for (const aspect of Object.keys(ASPECTS)) for (const scale of [.5, 1]) {
    const raw = styleExampleTimeline(style.id, aspect), timeline = { ...raw, width: Math.round(raw.width * scale / 2) * 2, height: Math.round(raw.height * scale / 2) * 2 };
    await inspect(style.id, 'style', aspect, timeline);
  }
  for (const language of ['uk', 'en']) for (const aspect of Object.keys(ASPECTS)) {
    await inspect(language, 'demo', aspect, demoTimeline({ language, aspect }));
  }
  for (const font of EDITOR_FONT_CATALOG.filter(f => f.bundled)) for (const aspect of Object.keys(ASPECTS)) for (const pack of HTML_MOTION_PACKAGES) {
    const [width, height] = ASPECTS[aspect];
    const timeline = applyTemplateSceneLayout({ ...emptyTimeline(), version: 2, width, height, clips: [clipSchema.parse({ id: 'html', kind: 'motion', trackId: 'visual', start: 0, duration: .5, motion: { blockId: pack.blockId, htmlPackageId: pack.id, mediaAssetId: pack.id === 'browser-stage' ? 'authored-illustration' : undefined, timeOffset: 2, sourceDuration: 3, styleOverrides: { font: font.id }, props: { title: 'ЙЇЄ · Київ — власна історія', label: 'ПІДПИС', subtitle: 'Власні матеріали та перевірені факти', ...(pack.blockId === 'browser' ? { url: 'workshop.example' } : {}), ...(pack.blockId === 'list' ? { items: ['Підготуйте власні матеріали', 'Оберіть головну думку', 'Перевірте готову історію'] } : {}) } } })] }, aspect);
    await inspect(`${pack.id}/${font.id}`, 'html', aspect, timeline);
  }
  const full = { engineVersion: ENGINE_VERSION, rendererSha256: hashBytes(await readFile('dist/browser/renderer.js')), browserVersion: session.browserVersion, results };
  const bytes = Buffer.from(JSON.stringify(full, null, 2) + '\n'); await writeFile(path.join(output, 'reports.json'), bytes);
  const summary = { engineVersion: ENGINE_VERSION, rendererSha256: full.rendererSha256, browserVersion: full.browserVersion, fullReportSha256: hashBytes(bytes), cases: results.length, passed: results.filter(r => r.report.issues.every(i => i.code === 'TEXT_CONTRAST_REVIEW')).length, results: results.map(({ report, ...r }) => ({ ...r, coverage: report.coverage, codes: [...new Set(report.issues.map(i => i.code))], minFontPer1080: Math.min(...report.clips.map(c => c.minFontSize ?? Infinity)) * 1080 / Math.min(r.width, r.height), issues: report.issues.filter(i => i.code !== 'TEXT_CONTRAST_REVIEW') })), limits: ['Sampled native Canvas glyphs and HTML DOM line boxes; media text, contrast, transitions and creative quality require actual frame review.', 'This is an agent-run technical audit, not human beta.'] };
  await writeFile(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  if (summary.passed !== summary.cases) process.exitCode = 1;
} finally { await session.close(); }
