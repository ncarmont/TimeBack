// The desktop extension applies the saved YouTube settings before enabling the shared Shorts filter.
let settings = { enabled: true, blockShorts: true, blockHomeFeed: true };
let counts = { shorts: 0, videos: 0 };
let settingsLoaded = false;
let countsLoaded = false;
let statsTimer = 0;
const counted = new WeakSet();

const HOME_FEED_CSS = `
/* === YouTube Focus: Hide Home Feed === */

/* All video items in the home page grid */
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer,
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-grid-row,
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-section-renderer,
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-grid-media,
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #header,

/* Continuation / infinite-scroll loader on home */
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #continuation
{
  display: none !important;
}
`;

const HOME_COUNT_SELECTORS = [
  'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer',
  'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents > ytd-rich-grid-row',
].join(', ');

function applySettings() {
  globalThis.timeBackShorts.setEnabled(Boolean(settings.enabled && settings.blockShorts));
  const parent = document.head || document.documentElement;
  if (!parent) return;
  const style = document.getElementById('ytf-css-home');
  if (settings.enabled && settings.blockHomeFeed) {
    if (!style) {
      const next = document.createElement('style');
      next.id = 'ytf-css-home';
      next.textContent = HOME_FEED_CSS;
      parent.prepend(next);
    }
  } else {
    style?.remove();
  }
  scheduleStats();
}

function updateStats() {
  statsTimer = 0;
  if (!settingsLoaded || !countsLoaded || !settings.enabled) return;
  let changed = false;
  function count(selector, kind) {
    for (const el of document.querySelectorAll(selector)) {
      // Nested lockups and their card wrapper represent the same item.
      if (el.parentElement?.closest(selector) || counted.has(el)) continue;
      counted.add(el);
      counts[kind]++;
      changed = true;
    }
  }
  if (settings.blockShorts) count(globalThis.timeBackShorts.countSelector, 'shorts');
  if (settings.blockHomeFeed) count(HOME_COUNT_SELECTORS, 'videos');
  if (changed) chrome.storage.local.set({ counts });
}

function scheduleStats() {
  if (!statsTimer && settingsLoaded && countsLoaded && settings.enabled) {
    statsTimer = setTimeout(updateStats, 300);
  }
}

chrome.storage.sync.get('settings', result => {
  // A live toggle can arrive before the initial storage read returns.
  if (settingsLoaded) return;
  settings = { ...settings, ...result.settings };
  settingsLoaded = true;
  applySettings();
});
chrome.storage.local.get('counts', result => {
  if (countsLoaded) return;
  counts = { ...counts, ...result.counts };
  countsLoaded = true;
  scheduleStats();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'SETTINGS_UPDATED') {
    settings = { ...settings, ...msg.settings };
    settingsLoaded = true;
    applySettings();
    sendResponse({ ok: true });
  } else if (msg.type === 'GET_STATS') {
    sendResponse({ counts });
  } else if (msg.type === 'RESET_STATS') {
    counts = { shorts: 0, videos: 0 };
    countsLoaded = true;
    chrome.storage.local.set({ counts });
    sendResponse({ ok: true });
  }
});

document.addEventListener('DOMContentLoaded', () => {
  if (settingsLoaded) applySettings();
}, { once: true });
new MutationObserver(scheduleStats).observe(document, { childList: true, subtree: true });
