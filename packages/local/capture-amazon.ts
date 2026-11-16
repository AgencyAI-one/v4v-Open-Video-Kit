/** Restrict marketplace handling to Amazon product URLs, never lookalike hosts. */
export function isAmazonProductPage(value: string) {
  const url = new URL(value);
  return /^(?:(?:www|m|smile)\.)?amazon\.(?:com|co\.uk|ca|de|fr|it|es|co\.jp|in|com\.au|com\.br|com\.mx|nl|se|pl|com\.be|ie|ae|sa|com\.tr|eg|sg|co\.za)$/.test(url.hostname)
    && /\/(?:dp|gp\/product)\/[a-z0-9]{10}(?:\/|$)/i.test(url.pathname);
}

/** Runs inside the captured document. Does not require images to have loaded. */
export function amazonProductImages() {
  const candidates = new Map<string, { url: string; alt: string; width: number; height: number; logoCandidate: boolean }>();
  const title = document.querySelector('#productTitle')?.textContent?.trim().slice(0, 500) || document.title.slice(0, 500);
  const append = (raw: unknown, width = 0, height = 0) => {
    if (typeof raw !== 'string') return;
    try {
      const url = new URL(raw, location.href);
      if (url.protocol !== 'https:' || !['m.media-amazon.com', 'images-na.ssl-images-amazon.com', 'images-eu.ssl-images-amazon.com'].includes(url.hostname)
        || !/^\/images\/I\//.test(url.pathname) || !/\.(?:jpe?g|png|webp)$/i.test(url.pathname)) return;
      // Removing Amazon's thumbnail transform requests the original photo;
      // the downloaded pixels are still probed, never upscaled locally.
      url.pathname = url.pathname.replace(/\._[^/]+_\.(?=[^.]+$)/, '.');
      url.hash = ''; url.search = '';
      if (!candidates.has(url.href)) candidates.set(url.href, { url: url.href, alt: title, width, height, logoCandidate: false });
    } catch { /* Untrusted page data is never a network permission. */ }
  };
  const gallery = document.querySelectorAll<HTMLImageElement>('#landingImage, #imgBlkFront, #imageBlock img, #imageBlock_feature_div img, #altImages img');
  for (const image of gallery) {
    const dynamic = image.getAttribute('data-a-dynamic-image');
    if (dynamic) {
      try {
        const entries = Object.entries(JSON.parse(dynamic) as Record<string, [number, number]>);
        entries.sort((a, b) => Number(b[1]?.[0]) * Number(b[1]?.[1]) - Number(a[1]?.[0]) * Number(a[1]?.[1]));
        if (entries[0]) append(entries[0][0], Number(entries[0][1]?.[0]) || 0, Number(entries[0][1]?.[1]) || 0);
      } catch { /* Malformed dynamic data must not discard other gallery sources. */ }
    }
    append(image.getAttribute('data-old-hires') || image.getAttribute('data-a-hires') || image.getAttribute('data-src') || image.currentSrc || image.src);
  }
  for (const script of [...document.scripts].slice(0, 300)) {
    const source = script.textContent || '';
    try {
      const state = JSON.parse(script.getAttribute('data-a-state') || '{}') as { key?: string };
      if (['ib-low-res-alt-images', 'ib-hi-res-alt-images', 'mobile-landing-image-data'].includes(state.key || '')) {
        const data = JSON.parse(source) as Record<string, unknown>;
        for (const value of Object.values(data).slice(0, 40)) append(value);
      }
    } catch { /* State scripts are optional; continue with desktop gallery data. */ }
    const match = /["']colorImages["']\s*:/.exec(source);
    if (!match) continue;
    const start = source.indexOf('[', match.index);
    if (start < 0) continue;
    let depth = 0, quote = '', escaped = false;
    for (let index = start; index < Math.min(source.length, start + 1_000_000); index++) {
      const character = source[index];
      if (quote) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === quote) quote = '';
        continue;
      }
      if (character === '"' || character === "'") { quote = character; continue; }
      if (character === '[') depth++;
      if (character !== ']' || --depth !== 0) continue;
      try {
        const items = JSON.parse(source.slice(start, index + 1)) as Array<Record<string, unknown>>;
        for (const item of items.slice(0, 40)) {
          if (!item || typeof item !== 'object') continue;
          append(item.hiRes || item.large);
          if (item.main && typeof item.main === 'object') {
            const entries = Object.entries(item.main as Record<string, [number, number]>);
            entries.sort((a, b) => Number(b[1]?.[0]) * Number(b[1]?.[1]) - Number(a[1]?.[0]) * Number(a[1]?.[1]));
            if (entries[0]) append(entries[0][0], Number(entries[0][1]?.[0]) || 0, Number(entries[0][1]?.[1]) || 0);
          }
        }
      } catch { /* Do not evaluate Amazon scripts as JavaScript. */ }
      break;
    }
  }
  return [...candidates.values()].slice(0, 16);
}

/** Runs only on an Amazon product page; hide the app upsell, preserving listing UI. */
export function hideAmazonAppInterstitial() {
  let hidden = false;
  const containers = new Set(document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], #mash-app, #mash-sheet, .mash-sheet, #app-download-interstitial, #nav-app-banner-container'));
  for (const action of document.querySelectorAll<HTMLElement>('a, button')) {
    if (!/^open in app$|^open (?:the )?amazon app$/i.test(action.textContent?.trim() || '')) continue;
    let parent = action.parentElement;
    for (let depth = 0; parent && parent !== document.body && depth < 8; depth++, parent = parent.parentElement) {
      if (getComputedStyle(parent).position === 'fixed') { containers.add(parent); break; }
    }
  }
  for (const node of containers) {
    if (node.querySelector('#landingImage, #imageBlock')) continue;
    if (!/open in app|open (?:the )?amazon app|continue in (?:the )?(?:amazon )?app|shop in our free app/i.test(node.textContent || '')) continue;
    node.style.setProperty('display', 'none', 'important'); hidden = true;
  }
  if (hidden) {
    for (const node of document.querySelectorAll<HTMLElement>('#mash-sheet-backdrop, #mash-app-overlay, .mash-sheet-backdrop')) node.style.setProperty('display', 'none', 'important');
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
  }
}
