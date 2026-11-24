import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { CAPTURE_BROWSER_ARGS, capturePublicPage } from '../packages/local/capture.js';
import { isAmazonProductPage } from '../packages/local/capture-amazon.js';

let directory: string, logo: Buffer;
const photos: Buffer[] = [];
const urls = ['front', 'side', 'detail'].map(name => `https://m.media-amazon.com/images/I/Kit-${name}.jpg`);
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'kit-amazon-capture-'));
  logo = await readFile(new URL('./fixtures/capture-logo.png', import.meta.url));
  for (const [index, color] of ['red', 'green', 'blue'].entries()) {
    const file = path.join(directory, `${index}.png`);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=1200x1200`, '-frames:v', '1', '-threads', '1', file]);
    photos.push(await readFile(file));
  }
});
afterAll(async () => { await rm(directory, { recursive: true, force: true }); });

describe('Amazon gallery capture', () => {
  it('recognizes product URLs without granting lookalike domains the image reserve', () => {
    for (const value of ['https://www.amazon.com/dp/B09B8V1LZ3', 'https://www.amazon.co.uk/Product/dp/B09B8V1LZ3/ref=abc', 'https://amazon.de/gp/product/B09B8V1LZ3']) expect(isAmazonProductPage(value)).toBe(true);
    for (const value of ['https://amazon.com.example.test/dp/B09B8V1LZ3', 'https://example.amazon.test/dp/B09B8V1LZ3', 'https://www.amazon.com/s?k=kit', 'https://www.amazon.com/dp/not-an-asin']) expect(isAmazonProductPage(value)).toBe(false);
  });
  it.each(['desktop-json', 'dynamic-gallery', 'mobile-state'])('recovers three original photos after the page cap and hides the app overlay (%s)', async mode => {
    const fetched: string[] = [];
    const gallery = mode === 'desktop-json'
      ? `<script>var data={'colorImages':{'initial':${JSON.stringify(urls.map(url => ({ hiRes: url, large: url.replace('.jpg', '._SX300_.jpg') })))}}};</script>`
      : mode === 'mobile-state'
        ? `<script type="a-state" data-a-state='{"key":"ib-low-res-alt-images"}'>${JSON.stringify(Object.fromEntries(urls.map((url, index) => [index, url.replace('.jpg', '._UF800,800_QL80_.jpg')])))}</script>`
        : `<div id="imageBlock">${urls.map(url => `<img data-a-dynamic-image='${JSON.stringify({ [url.replace('.jpg', '._SX300_.jpg')]: [300, 300], [url]: [1200, 1200] })}'>`).join('')}</div>`;
    const html = `<meta name="viewport" content="width=device-width,initial-scale=1"><title>Kit fictional speaker</title><style>body{margin:0;background:#f4eedf}#imageBlock_feature_div img{width:300px;height:300px}</style>
      <script>for(let i=0;i<180;i++)fetch('/noise?i='+i).catch(()=>{});</script>
      <div id="app-download-interstitial" role="dialog" style="position:fixed;inset:0;z-index:9999;background:black;color:white"><button>Open in app</button></div>
      <div id="nav-app-banner-container">Fast. Easy. Shop in our free App today <button>Open</button></div>
      <img src="https://m.media-amazon.com/images/G/app-logo.png" alt="Amazon app logo">
      <h1 id="productTitle">Kit fictional speaker with real source images</h1><div id="imageBlock_feature_div"><img id="landingImage" src="${urls[0].replace('.jpg', '._SX300_.jpg')}"></div>${gallery}`;
    let overlayVisible: boolean | undefined, mainLoaded: boolean | undefined;
    const result = await capturePublicPage('https://www.amazon.com/dp/B09B8V1LZ3', path.join(directory, mode), { device: mode === 'mobile-state' ? 'mobile' : 'desktop', maxImages: 3, settleMs: 0 }, {
      browser: async () => {
        const browser = await chromium.launch({ headless: true, args: [...CAPTURE_BROWSER_ARGS, ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])] });
        const newContext = browser.newContext.bind(browser);
        browser.newContext = async options => {
          const context = await newContext(options);
          context.on('page', page => {
            const screenshot = page.screenshot.bind(page);
            page.screenshot = async options => {
              overlayVisible = await page.locator('#app-download-interstitial').isVisible();
              expect(await page.locator('#nav-app-banner-container').isVisible()).toBe(false);
              mainLoaded = await page.locator('#landingImage').evaluate(image => (image as HTMLImageElement).naturalWidth >= 1000);
              return screenshot(options);
            };
          });
          return context;
        };
        return browser;
      },
      request: async url => {
        fetched.push(url);
        const index = urls.indexOf(url);
        return { url, status: 200, headers: { 'content-type': index >= 0 || url.includes('/images/') ? 'image/png' : 'text/html' }, body: index >= 0 ? photos[index] : url.includes('/images/') ? logo : Buffer.from(url.includes('/noise') ? '' : html) };
      },
    });
    expect(result.blockedResources.some(item => item.reason.includes('120 resource requests'))).toBe(true);
    expect(result.assets.map(image => image.sourceUrl)).toEqual(urls);
    expect(new Set(result.assets.map(image => image.sha256)).size).toBe(3);
    expect(result.assets.every(image => image.width === 1200 && image.height === 1200 && !image.logoCandidate)).toBe(true);
    expect(fetched.filter(url => url.includes('/noise')).length).toBeLessThanOrEqual(119);
    expect(overlayVisible).toBe(false); expect(mainLoaded).toBe(true);
    expect(result.facts.some(fact => /Open in app/.test(fact.claim))).toBe(false);
  }, 45000);
});
