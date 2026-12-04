// Test harness: loads an unpacked extension into Chromium and serves local
// fixtures on the real hostnames (www.youtube.com, www.instagram.com, …) so the
// extension's real content scripts run against them. No network is used.

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures');

const fixture = name => fs.readFileSync(path.join(FIXTURES, name), 'utf8');

function fixtureFor(url) {
  const { hostname, pathname } = url;
  if (hostname === 'www.youtube.com' || hostname === 'm.youtube.com') {
    if (pathname === '/results') return fixture(hostname === 'm.youtube.com' ? 'youtube-mobile.html' : 'youtube-desktop.html');
    return fixture('youtube-page.html');
  }
  if (hostname === 'www.instagram.com') {
    if (pathname === '/') return fixture('instagram-home.html');
    if (pathname.startsWith('/explore/')) return fixture('instagram-explore.html');
    if (/^\/(?:[^/]+\/)?p\//.test(pathname)) return fixture('instagram-post.html');
    if (/reels?\//.test(pathname)) return fixture('instagram-reels.html');
    return fixture('instagram-profile.html');
  }
  if (hostname === 'mail.google.com') return fixture('gmail-sub.html');
  if (hostname === 'www.linkedin.com') return fixture('linkedin-feed.html');
  return null;
}

// The iPhone profile Safari users get (Chromium cannot take WebKit-only keys).
function iphone() {
  const { defaultBrowserType, ...descriptor } = devices['iPhone 15 Pro'];
  return descriptor;
}

// Pass { live: true } to reach the real websites instead of the fixtures.
async function launchExtension(extensionPath, { live = false, ...options } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'timeback-test-'));
  const launchOptions = {
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    ...options,
  };
  if (process.env.PW_CHROMIUM_PATH) launchOptions.executablePath = process.env.PW_CHROMIUM_PATH;
  const context = await chromium.launchPersistentContext(userDataDir, launchOptions);

  if (!live) await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return route.continue();
    // Simulates YouTube forcing a Short back into the Shorts player.
    if (url.pathname === '/watch' && /^LOOP/.test(url.searchParams.get('v') || '')) {
      const body = '<!doctype html><script>location.replace("/shorts/" + new URLSearchParams(location.search).get("v"))</script>';
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
    }
    const body = fixtureFor(url);
    if (body !== null) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
    return route.abort();
  });

  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extensionId = new URL(worker.url()).host;

  return {
    context,
    worker,
    extensionId,
    async close() {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}

// Copy of the Safari extension that Chromium can load (Chrome MV3 needs a
// service worker instead of background.scripts). Everything else is identical.
function chromiumCopyOfSafariExtension() {
  const source = path.join(ROOT, 'safari', 'extension');
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'timeback-safari-'));
  fs.cpSync(source, target, { recursive: true });
  const manifestPath = path.join(target, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.background = { service_worker: 'background.js' };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return target;
}

// Visibility as a person would see it: display, visibility and collapsed height.
async function visible(page, selector) {
  return page.$eval(selector, el => {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 8;
  });
}

async function waitForHidden(page, selector, timeout = 5000) {
  await page.waitForFunction(sel => {
    const el = document.querySelector(sel);
    return el && (!el.checkVisibility({ visibilityProperty: true }) || el.getBoundingClientRect().height <= 8);
  }, selector, { timeout });
}

module.exports = {
  ROOT,
  launchExtension,
  chromiumCopyOfSafariExtension,
  iphone,
  visible,
  waitForHidden,
};
