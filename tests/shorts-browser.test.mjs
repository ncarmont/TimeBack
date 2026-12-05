import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../shorts-only/', import.meta.url));
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require(process.env.TIMEBACK_PLAYWRIGHT || 'playwright');
} catch {
  throw new Error('Install Playwright for local testing or set TIMEBACK_PLAYWRIGHT to its absolute module directory.');
}
const engine = process.env.TIMEBACK_BROWSER || 'chromium';
if (!['chromium', 'webkit'].includes(engine)) throw new Error('Choose chromium or webkit.');
let browser, registrations, desktopRegistrations;
async function readRegistrations(directory) {
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
  return Promise.all(manifest.content_scripts.filter(entry => entry.matches.some(pattern => pattern.includes('youtube.com'))).map(async entry => ({
    matches: entry.matches,
    source: (await Promise.all((entry.js ?? []).map(file => readFile(resolve(directory, file), 'utf8')))).join('\n;\n'),
    css: (await Promise.all((entry.css ?? []).map(file => readFile(resolve(directory, file), 'utf8')))).join('\n'),
    runAt: entry.run_at ?? 'document_idle',
  })));
}
before(async () => {
  [registrations, desktopRegistrations] = await Promise.all([readRegistrations(root), readRegistrations(resolve(root, '..'))]);
  const installed = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const executablePath = process.env.TIMEBACK_CHROME ||
    (engine === 'chromium' && existsSync(installed) ? installed : undefined);
  browser = await playwright[engine].launch(engine === 'chromium'
    ? { headless: true, executablePath, args: ['--disable-background-networking', '--disable-component-update'] }
    : { headless: true });
});
after(async () => { await browser?.close(); });

const profiles = [
  { label: 'desktop', origin: 'https://www.youtube.com', card: 'ytd-video-renderer', nav: 'ytd-guide-entry-renderer', shelf: 'ytd-reel-shelf-renderer' },
  { label: 'iPhone-sized', origin: 'https://m.youtube.com', card: 'ytm-video-with-context-renderer', nav: 'ytm-pivot-bar-item-renderer', shelf: 'ytm-reel-shelf-renderer' },
];
const link = (href, text, attrs = '') => `<a ${attrs} href="${href}">${text}</a>`;
function card(p, id, href, title, extra = '') {
  const mobile = p.origin.includes('//m.');
  const thumb = mobile ? 'class="media-item-thumbnail-container"' : 'id="thumbnail"';
  const titleLink = mobile ? 'class="media-item-headline"' : 'id="video-title"';
  return `<${p.card} id="${id}">${link(href, 'Thumbnail', thumb)}${link(href, title, titleLink)}${extra}</${p.card}>`;
}
function fixture(p) {
  const regularNav = `<${p.nav} id="home-nav">${link('/', 'Home')}</${p.nav}>`;
  const shortsNav = `<${p.nav} id="shorts-nav">${link('/shorts/', 'Shorts')}</${p.nav}>`;
  const desc = `<div id="description-text">${link('/shorts/mentioned', 'Related Short')}</div>`;
  return `<nav>${regularNav}${shortsNav}</nav><main id="list">
    ${card(p, 'ordinary', '/watch?v=normal', 'Regular watch video')}
    ${card(p, 'clip', '/shorts/one', 'Short-form video')}
    <grid-shelf-view-model style="display:block" id="mixed-shelf">
      ${card(p, 'mixed-short', '/shorts/mixed', 'Short clip in a mixed shelf')}
      ${card(p, 'mixed-watch', '/watch?v=mixed', 'Ordinary item in a mixed shelf')}
    </grid-shelf-view-model>
    ${card(p, 'reference', '/watch?v=reference', 'Discussing YouTube Shorts', desc)}
    <${p.shelf} id="shelf">${link('/shorts/another', 'More Shorts')}</${p.shelf}>
    <div id="comments"><ytd-comment-thread-renderer><p id="comment-text">A fixture comment ${link('/shorts/comment', 'example')}.</p></ytd-comment-thread-renderer></div>
    <section id="unwrapped-results">${link('/shorts/raw', 'Standalone Short', 'id="raw-short"')}${link('/watch?v=raw', 'Regular video', 'id="raw-watch"')}</section>
  </main>`;
}
async function pageFixture(t, p, path = '/', desktopSettings = false) {
  const mobile = p.origin.includes('//m.');
  const ctx = await browser.newContext({
    ...(mobile ? playwright.devices['iPhone 13'] : { viewport: { width: 1280, height: 800 } }),
    serviceWorkers: 'block',
  });
  t.after(() => ctx.close());
  const entries = (desktopSettings ? desktopRegistrations : registrations).filter(item => item.matches.includes(p.origin + '/*'));
  assert.ok(entries.length, 'Manifest must inject on this fixture origin');
  const start = entries.filter(item => item.runAt === 'document_start').map(x => x.source).join('\n;\n');
  const later = entries.filter(item => item.runAt !== 'document_start').map(x => x.source).join('\n;\n');
  const settingsStub = desktopSettings ? `
    (() => {
      const api = globalThis.chrome ??= {};
      api.storage = {
        sync: { get: (_key, done) => { window.fixtureSaved = settings => done({ settings }); } },
        local: { get: (_key, done) => done({}), set: () => {} },
      };
      api.runtime = { onMessage: { addListener: fn => { window.fixtureSet = settings => fn({ type: 'SETTINGS_UPDATED', settings }, {}, () => {}); } } };
    })();` : '';
  if (start || later) await ctx.addInitScript({ content: `${settingsStub}\n;${start}\n;document.addEventListener('DOMContentLoaded', () => { ${later}\n }, {once:true});` });
  const css = entries.map(item => item.css).join('\n');
  const errors = [];
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== p.origin || !route.request().isNavigationRequest()) return route.abort();
    return route.fulfill({ contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><meta name="viewport" content="width=device-width"><style>${p.card},${p.nav},${p.shelf}{display:block} a{display:inline-block} ${css}</style>${fixture(p)}` });
  });
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(p.origin + path, { waitUntil: 'commit' }).catch(error => {
    if (!String(error).includes('ERR_ABORTED') && !String(error).includes('interrupted by another navigation')) throw error;
  });
  t.after(() => assert.deepEqual(errors, []));
  return page;
}

async function visible(page, selector) { await page.locator(selector).waitFor({ state: 'visible', timeout: 4000 }); }
async function hidden(page, selector) { await page.locator(selector).waitFor({ state: 'hidden', timeout: 4000 }); }
async function ready(page) { await page.locator('#ordinary').waitFor({ state: 'attached' }); }

for (const p of profiles) {
  for (const path of ['/', '/results?search_query=fixture']) {
    test(`${p.label} on ${path} removes cards, shelf and Shorts navigation while retaining normal results`, async t => {
      const page = await pageFixture(t, p, path);
      await ready(page);
      for (const sel of ['#clip', '#shelf', '#shorts-nav', '#mixed-short', '#raw-short']) await hidden(page, sel);
      for (const sel of ['#ordinary', '#ordinary a[href="/watch?v=normal"]', '#home-nav', '#reference', '#list', '#comment-text', '#mixed-shelf', '#mixed-watch', '#raw-watch']) {
        await visible(page, sel.endsWith('"]') ? sel + ':first-of-type' : sel);
      }
      assert.equal(new URL(page.url()).pathname, path.split('?')[0]);
    });
  }

  test(`${p.label} watches an ordinary video with a Shorts reference and follows a regular watch link`, async t => {
    const page = await pageFixture(t, p, '/watch?v=source');
    await ready(page);
    await hidden(page, '#clip');
    await visible(page, '#comment-text');
    await visible(page, '#reference');
    await page.locator('#reference a[href="/watch?v=reference"]').first().click();
    await page.waitForURL(p.origin + '/watch?v=reference');
  });

  test(`${p.label} handles new and recycled search cards without breaking normal results`, async t => {
    const page = await pageFixture(t, p, '/results?search_query=fixture');
    await ready(page);
    await page.locator('#list').evaluate((list, html) => list.insertAdjacentHTML('beforeend', html), card(p, 'recycled', '/shorts/new', 'Inserted result'));
    await hidden(page, '#recycled');
    // Reuse the exact same node and its two primary anchors, as a virtualized results list does.
    await page.locator('#recycled').evaluate(node => node.querySelectorAll('a').forEach(a => a.setAttribute('href', '/watch?v=reused')));
    await visible(page, '#recycled');
    await visible(page, '#ordinary');
    await page.locator('#recycled').evaluate(node => node.querySelectorAll('a').forEach(a => a.href = '/shorts/again'));
    await hidden(page, '#recycled');
  });

  for (const path of ['/shorts/direct', '/@fixture/shorts']) {
    test(`${p.label} redirects direct ${path} to its own home page`, async t => {
      const page = await pageFixture(t, p, path);
      await page.waitForURL(p.origin + '/', { timeout: 4000 });
      await visible(page, '#ordinary');
    });
  }

  test(`${p.label} handles YouTube same-document navigation into Shorts`, async t => {
    const page = await pageFixture(t, p, '/watch?v=before');
    await ready(page);
    const redirects = [];
    page.on('request', request => {
      if (request.isNavigationRequest() && request.url() === p.origin + '/') redirects.push(request.url());
    });
    await page.evaluate(() => {
      history.pushState({}, '', '/shorts/next');
      document.dispatchEvent(new Event('yt-navigate-finish', { bubbles: true }));
    });
    await page.waitForURL(p.origin + '/', { timeout: 4000 });
    await visible(page, '#ordinary');
    assert.equal(redirects.length, 1, 'A single SPA entry into Shorts should navigate home once.');
  });
}

test('existing desktop extension waits for saved settings and restores regular controls when switched off', async t => {
  const page = await pageFixture(t, profiles[0], '/watch?v=settings', true);
  await ready(page);
  await visible(page, '#clip');
  await page.evaluate(() => window.fixtureSaved({ enabled: true, blockShorts: false, blockHomeFeed: false }));
  await visible(page, '#clip');
  await page.evaluate(() => window.fixtureSet({ blockShorts: true }));
  await hidden(page, '#clip');
  await visible(page, '#mixed-watch');
  await page.evaluate(() => window.fixtureSet({ enabled: false }));
  await visible(page, '#clip');
  await visible(page, '#shorts-nav');
  await visible(page, '#ordinary');
});
