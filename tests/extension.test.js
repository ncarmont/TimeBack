// End-to-end tests for the TimeBack Chrome and Safari extensions.
// Run with: npm test   (needs Playwright's Chromium: npx playwright install chromium)

'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { ROOT, launchExtension, chromiumCopyOfSafariExtension, iphone, visible, waitForHidden } = require('./harness');

const readJson = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const settle = page => page.waitForTimeout(700);

// ── Static checks ─────────────────────────────────────────────────────────────

describe('manifests and shared files', () => {
  test('shared blockers are byte-identical in Chrome and Safari', () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'sync-shared.mjs'), '--check'], { stdio: 'pipe' });
  });

  test('Chrome manifest follows least privilege', () => {
    const m = readJson('manifest.json');
    assert.equal(m.manifest_version, 3);
    assert.ok(Number(m.minimum_chrome_version) >= 140, 'storage.local.setAccessLevel needs Chrome 140+');
    assert.ok(!m.permissions.includes('tabs'), 'no tabs permission');
    assert.ok(!m.host_permissions.includes('<all_urls>'), '<all_urls> must stay optional');
    assert.deepEqual(m.optional_host_permissions, ['<all_urls>']);
    assert.ok(m.content_scripts.every(cs => cs.matches.every(u => u.startsWith('https://') && u !== '<all_urls>')));
    assert.match(m.content_security_policy.extension_pages, /object-src 'none'/);
    assert.match(m.content_security_policy.extension_pages, /script-src 'self'/);
    assert.doesNotMatch(m.content_security_policy.extension_pages, /unsafe/);
    assert.ok(!m.web_accessible_resources, 'nothing exposed to web pages');
  });

  test('Safari manifest only touches YouTube and Instagram', () => {
    const m = readJson('safari/extension/manifest.json');
    assert.equal(m.manifest_version, 3);
    assert.deepEqual(m.permissions, ['storage']);
    assert.deepEqual(m.host_permissions, ['https://www.youtube.com/*', 'https://m.youtube.com/*', 'https://www.instagram.com/*']);
    assert.deepEqual(m.content_scripts.map(cs => cs.js[0]), ['youtube-shorts.js', 'instagram-reels.js']);
    assert.match(m.content_security_policy.extension_pages, /connect-src 'none'/);
    for (const file of Object.values(m.icons)) assert.ok(fs.existsSync(path.join(ROOT, 'safari/extension', file)), file);
  });

  test('no innerHTML / eval / remote code in extension sources', () => {
    const files = ['background.js', 'popup.js', 'youtube-shorts.js', 'youtube-home.js', 'instagram-reels.js', 'linkedin.js', 'gmail.js', 'unsubscribe.js',
      'safari/extension/background.js', 'safari/extension/popup.js'];
    for (const file of files) {
      const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
      assert.doesNotMatch(src, /\.innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML|\beval\(|new Function\(|importScripts\(/, file);
      assert.doesNotMatch(src, /<script[^>]+src=["']https?:/, file);
    }
  });
});

// ── Chrome extension ──────────────────────────────────────────────────────────

describe('Chrome extension', () => {
  let ext;
  before(async () => { ext = await launchExtension(ROOT); });
  after(async () => { await ext?.close(); });

  const setSettings = settings => ext.worker.evaluate(s => chrome.storage.sync.set({ settings: s }), settings);
  const local = keys => ext.worker.evaluate(k => chrome.storage.local.get(k), keys);

  test('popup renders under the strict CSP without errors', async () => {
    const page = await ext.context.newPage();
    const errors = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(`chrome-extension://${ext.extensionId}/popup.html`);
    await page.waitForSelector('#pill-reels');
    await settle(page);
    assert.deepEqual(errors, []);
    assert.equal(await page.$eval('#gmail-active-bar', el => getComputedStyle(el).display), 'none');
    await page.click('#pill-reels');
    await page.waitForTimeout(300);
    const { settings } = await ext.worker.evaluate(() => chrome.storage.sync.get('settings'));
    assert.equal(settings.blockReels, false);
    await page.click('#pill-reels');
    await page.close();
  });

  test('desktop YouTube: every Short is hidden, long-form videos stay', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/results?search_query=cats');
    for (const id of ['#shorts-shelf', '#v-short-result', '#v-short-badge', '#mixed-short', '#rich-shorts-section', '#rich-mixed-short',
      '#yt-rich-short', '#lockup-short', '#reel-shelf', '#g-shorts', '#mg-shorts', '#tab-shorts', '#filter-shorts', '#recycled']) {
      await waitForHidden(page, id);
    }
    // Learned the page's own localized label ("ショート") from the mini guide.
    await waitForHidden(page, '#chip-shorts-ja');
    for (const id of ['#v-long-1', '#v-long-hashtag', '#mixed-long', '#rich-mixed-long', '#rich-movie', '#yt-rich-long', '#lockup-long',
      '#g-home', '#g-subs', '#g-playlist', '#mg-home', '#tab-videos', '#chip-all', '#chip-videos', '#filter-video', '#comment']) {
      assert.equal(await visible(page, id), true, `${id} should stay visible`);
    }
    await page.close();
  });

  test('desktop YouTube: recycled elements are re-checked', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/results?search_query=cats');
    await waitForHidden(page, '#recycled');
    // YouTube reuses the element for a normal video.
    await page.$eval('#recycled a', a => { a.setAttribute('href', '/watch?v=REUSEDlong1'); a.textContent = 'Now a long video'; });
    await page.waitForFunction(() => document.querySelector('#recycled').checkVisibility(), null, { timeout: 5000 });
    await page.close();
  });

  test('YouTube: /shorts/<id> opens in the normal player, Shorts tabs redirect', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/shorts/ABCdef12345?t=12');
    await page.waitForURL('https://www.youtube.com/watch?v=ABCdef12345&t=12');
    await page.goto('https://www.youtube.com/@SomeChannel/shorts');
    await page.waitForURL('https://www.youtube.com/@SomeChannel/videos');
    await page.goto('https://www.youtube.com/feed/subscriptions/shorts');
    await page.waitForURL('https://www.youtube.com/feed/subscriptions');
    await page.goto('https://www.youtube.com/hashtag/cats/shorts');
    await page.waitForURL('https://www.youtube.com/hashtag/cats');
    await page.goto('https://www.youtube.com/results?search_query=cats&sp=EgIQCQ%253D%253D');
    await page.waitForURL('https://www.youtube.com/results?search_query=cats');
    // A Shorts link in a comment opens in the normal player.
    await page.click('#comment-short-link');
    await page.waitForURL('https://www.youtube.com/watch?v=SHORTaaaa10');
    await page.close();
  });

  test('YouTube: no redirect loop when YouTube forces a Short back to /shorts/', async () => {
    const page = await ext.context.newPage();
    let navigations = 0;
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
    await page.goto('https://www.youtube.com/shorts/LOOPaaaa001');
    await page.waitForURL('https://www.youtube.com/');
    await page.waitForTimeout(1500);
    assert.equal(page.url(), 'https://www.youtube.com/');
    assert.ok(navigations <= 4, `navigations: ${navigations}`);
    await page.close();
  });

  test('YouTube: turning Shorts blocking off restores everything', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/results?search_query=cats');
    await waitForHidden(page, '#shorts-shelf');
    await setSettings({ enabled: true, blockShorts: false, blockReels: true, blockHomeFeed: true });
    await page.waitForFunction(() => document.querySelector('#shorts-shelf').checkVisibility() && document.querySelector('#g-shorts').checkVisibility(), null, { timeout: 5000 });
    await setSettings({ enabled: true, blockShorts: true, blockReels: true, blockHomeFeed: true });
    await waitForHidden(page, '#shorts-shelf');
    await page.close();
  });

  test('content scripts cannot read extension storage (API key isolation)', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/results?search_query=cats');
    await ext.worker.evaluate(() => chrome.storage.local.set({ openrouterApiKey: 'sk-or-test-not-a-real-key-000000' }));
    const result = await ext.worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          try { return JSON.stringify(await chrome.storage.local.get(null)); } catch (e) { return `denied: ${e.message}`; }
        },
      });
      return injection.result;
    });
    assert.match(result, /^denied/);
    await ext.worker.evaluate(() => chrome.storage.local.remove('openrouterApiKey'));
    await page.close();
  });

  test('service worker rejects forged and misplaced messages', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/results?search_query=cats');
    const before = await local(['igCounts']);
    const replies = await ext.worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          const send = msg => chrome.runtime.sendMessage(msg).then(r => r ?? null, e => `error: ${e.message}`);
          return {
            reelsFromYouTube: await send({ type: 'timeback:count', metric: 'reels', delta: 50 }),
            popupAction: await send({ action: 'getGmailTab' }),
            aiFromUntrackedTab: await send({ action: 'aiDecide', snapshot: {} }),
            gmailResultsFromYouTube: await send({ action: 'gmailResults', results: { completed: 999 } }),
          };
        },
      });
      return injection.result;
    });
    await page.waitForTimeout(500);
    const afterCounts = await local(['igCounts', 'timebackResults']);
    assert.deepEqual(afterCounts.igCounts, before.igCounts, 'reels counter untouched');
    assert.equal(afterCounts.timebackResults, undefined, 'gmail results untouched');
    // Popup-only actions and Gmail-only actions get no answer from a YouTube page.
    for (const key of ['popupAction', 'gmailResultsFromYouTube']) {
      assert.ok(replies[key] === null || /^error/.test(replies[key]), `${key}: ${JSON.stringify(replies[key])}`);
    }
    assert.deepEqual(replies.aiFromUntrackedTab, { error: 'rejected' });
    await page.close();
  });

  test('iPhone-sized m.youtube.com: Shorts hidden, videos stay', async () => {
    const page = await ext.context.newPage();
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('https://m.youtube.com/results?search_query=cats');
    for (const id of ['#m-shorts-shelf', '#m-short', '#m-reel-shelf', '#p-shorts', '#m-chip-shorts']) await waitForHidden(page, id);
    for (const id of ['#m-long-1', '#m-long-2', '#p-home', '#p-subs', '#m-chip-all']) assert.equal(await visible(page, id), true, id);
    await page.goto('https://m.youtube.com/shorts/MSHORTaaa09');
    await page.waitForURL('https://m.youtube.com/watch?v=MSHORTaaa09');
    await page.close();
  });

  test('Instagram home: Reels nav and feed reels removed, photos stay', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.instagram.com/');
    for (const id of ['#nav-reels-slot', '#m-reels-slot', '#nav-icon-slot', '#post-reel', '#post-viewer-link']) await waitForHidden(page, id);
    for (const id of ['#nav-home', '#nav-explore', '#nav-dm', '#m-home', '#m-dm', '#m-profile', '#post-photo', '#post-music', '#post-carousel', '#story-link']) {
      assert.equal(await visible(page, id), true, `${id} should stay visible`);
    }
    // A reel video that starts playing in a hidden feed item is paused.
    const paused = await page.$eval('#reel-video', v => { v.dispatchEvent(new Event('play')); return v.paused; });
    assert.equal(paused, true);
    await page.close();
  });

  test('Instagram Explore, profiles and post pages: reel tiles removed', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.instagram.com/explore/');
    for (const id of ['#tile-reel', '#tile-clip', '#tile-viewer']) await waitForHidden(page, id);
    assert.equal(await visible(page, '#tile-photo'), true);

    await page.goto('https://www.instagram.com/alice/');
    for (const id of ['#tab-reels', '#ptile-reel']) await waitForHidden(page, id);
    for (const id of ['#tab-posts', '#tab-tagged', '#ptile-photo']) assert.equal(await visible(page, id), true, id);

    await page.goto('https://www.instagram.com/p/REELaaaa06/');
    await waitForHidden(page, '#more-reel');
    await settle(page);
    assert.equal(page.url(), 'https://www.instagram.com/p/REELaaaa06/', 'post pages never redirect (no loops)');
    for (const id of ['#the-post', '#more-photo']) assert.equal(await visible(page, id), true, id);
    await page.close();
  });

  test('Instagram: Reels URLs redirect away from the swipe feed', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.instagram.com/reels/');
    await page.waitForURL('https://www.instagram.com/');
    await page.goto('https://www.instagram.com/reels/REELaaaa08/');
    await page.waitForURL('https://www.instagram.com/');
    await page.goto('https://www.instagram.com/bob/reel/REELaaaa09/');
    await page.waitForURL('https://www.instagram.com/p/REELaaaa09/');
    await page.goto('https://www.instagram.com/alice/reels/');
    await page.waitForURL('https://www.instagram.com/alice/');
    await page.goto('https://www.instagram.com/reels/audio/1234567890/');
    await page.waitForURL('https://www.instagram.com/');
    await page.close();
  });

  test('Instagram: turning Reels blocking off restores everything', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.instagram.com/');
    await waitForHidden(page, '#post-reel');
    await setSettings({ enabled: true, blockShorts: true, blockReels: false, blockHomeFeed: true });
    await page.waitForFunction(() => ['#post-reel', '#nav-reels', '#m-reels', '#nav-icon-reels']
      .every(sel => document.querySelector(sel).checkVisibility({ visibilityProperty: true })), null, { timeout: 5000 });
    await setSettings({ enabled: true, blockShorts: true, blockReels: true, blockHomeFeed: true });
    await page.close();
  });

  test('LinkedIn feed posts are hidden', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.linkedin.com/feed/');
    for (const id of ['#li-post-1', '#li-post-2']) await waitForHidden(page, id);
    assert.equal(await visible(page, '#li-sidebar'), true);
    await page.close();
  });

  test('Gmail cleanup unsubscribes each row and stores results via the service worker', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://mail.google.com/mail/u/0/#sub');
    await page.waitForSelector('#timeback-overlay');
    await page.waitForFunction(() => document.querySelectorAll('tr[data-tb-done]').length === 2, null, { timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('#tb-done')?.style.display === 'block', null, { timeout: 5000 });
    await page.waitForTimeout(500);
    const { timebackResults } = await local(['timebackResults']);
    assert.equal(timebackResults.completed, 2);
    assert.equal(timebackResults.hrsPerYear, Math.round((2 * 6 * 52) / 60));
    await page.close();
  });

  test('counters reach storage through the service worker', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://www.youtube.com/results?search_query=cats');
    await page.goto('https://www.instagram.com/');
    await page.waitForTimeout(2600); // counters are batched every 2s
    await page.goto('about:blank');
    await page.waitForTimeout(500);
    const { counts, igCounts, liCounts } = await local(['counts', 'igCounts', 'liCounts']);
    assert.ok(counts?.shorts > 0, `shorts counted (${counts?.shorts})`);
    assert.ok(igCounts?.reels > 0, `reels counted (${igCounts?.reels})`);
    assert.ok(liCounts?.posts >= 2, `posts counted (${liCounts?.posts})`);
    await page.close();
  });
});

// ── Safari extension (run in Chromium with an iPhone profile) ─────────────────

describe('Safari extension', () => {
  let ext;
  let dir;
  before(async () => {
    dir = chromiumCopyOfSafariExtension();
    ext = await launchExtension(dir, iphone());
  });
  after(async () => {
    await ext?.close();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('popup renders and its switches control blocking', async () => {
    const popup = await ext.context.newPage();
    const errors = [];
    popup.on('pageerror', err => errors.push(err.message));
    popup.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await popup.goto(`chrome-extension://${ext.extensionId}/popup.html`);
    await popup.waitForSelector('#toggle-shorts');
    await settle(popup);
    assert.deepEqual(errors, []);
    assert.equal(await popup.isChecked('#toggle-shorts'), true);
    assert.equal(await popup.isChecked('#toggle-reels'), true);

    const page = await ext.context.newPage();
    await page.goto('https://m.youtube.com/results?search_query=cats');
    await waitForHidden(page, '#m-shorts-shelf');

    await popup.bringToFront();
    await popup.click('#toggle-shorts');
    await page.waitForFunction(() => document.querySelector('#m-shorts-shelf').checkVisibility(), null, { timeout: 5000 });
    await popup.click('#toggle-shorts');
    await waitForHidden(page, '#m-shorts-shelf');
    await page.close();
    await popup.close();
  });

  test('iPhone: YouTube Shorts and Instagram Reels are removed, nothing else', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://m.youtube.com/results?search_query=cats');
    for (const id of ['#m-shorts-shelf', '#m-short', '#p-shorts']) await waitForHidden(page, id);
    for (const id of ['#m-long-1', '#m-long-2', '#p-home']) assert.equal(await visible(page, id), true, id);

    await page.goto('https://www.instagram.com/');
    for (const id of ['#m-reels-slot', '#post-reel']) await waitForHidden(page, id);
    for (const id of ['#post-photo', '#post-music', '#m-home', '#m-profile']) assert.equal(await visible(page, id), true, id);

    await page.goto('https://m.youtube.com/shorts/MSHORTaaa10');
    await page.waitForURL('https://m.youtube.com/watch?v=MSHORTaaa10');
    await page.goto('https://www.instagram.com/reel/REELaaaa10/');
    await page.waitForURL('https://www.instagram.com/p/REELaaaa10/');
    await page.close();
  });

  test('counters are stored and shown in the popup', async () => {
    const page = await ext.context.newPage();
    await page.goto('https://m.youtube.com/results?search_query=cats');
    await page.waitForTimeout(2600);
    await page.goto('about:blank');
    await page.waitForTimeout(500);
    const popup = await ext.context.newPage();
    await popup.goto(`chrome-extension://${ext.extensionId}/popup.html`);
    await popup.waitForFunction(() => Number(document.querySelector('#shorts-count').textContent) > 0, null, { timeout: 5000 });
    await popup.close();
    await page.close();
  });
});
