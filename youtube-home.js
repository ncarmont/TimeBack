// youtube-home.js — TimeBack YouTube Home feed blocker (Chrome only).
// Hides the recommendation grid on the YouTube Home page with a stylesheet.
// Shorts are handled separately by youtube-shorts.js.

(() => {
  'use strict';

  if (globalThis.__timebackHomeLoaded) return;
  globalThis.__timebackHomeLoaded = true;

  const STYLE_ID = 'timeback-home-style';
  const COUNTED_ATTR = 'data-timeback-home-counted';
  const HOME = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer';
  const HOME_FEED_CSS = [
    `${HOME} > #contents > ytd-rich-item-renderer`,
    `${HOME} > #contents > ytd-rich-grid-row`,
    `${HOME} > #contents > ytd-rich-section-renderer`,
    `${HOME} > #contents > ytd-rich-grid-media`,
    `${HOME} > #header`,
    `${HOME} > #continuation`,
  ].map(sel => `${sel} { display: none !important; }`).join('\n');
  const COUNT_SELECTOR = `${HOME} > #contents > ytd-rich-item-renderer, ${HOME} > #contents > ytd-rich-grid-row`;

  let settings = { enabled: true, blockHomeFeed: true };
  let pending = 0;
  let countTimer = null;
  let tickTimer = null;

  const isActive = () => settings.enabled && settings.blockHomeFeed;

  function normalize(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return { enabled: s.enabled !== false, blockHomeFeed: s.blockHomeFeed !== false };
  }

  function flushCount() {
    countTimer = null;
    const delta = pending;
    pending = 0;
    if (delta > 0) chrome.runtime.sendMessage({ type: 'timeback:count', metric: 'videos', delta }).catch(() => {});
  }

  function applyStyle() {
    const existing = document.getElementById(STYLE_ID);
    if (!isActive()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    const root = document.head || document.documentElement;
    if (!root) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = HOME_FEED_CSS;
    root.appendChild(style);
  }

  function countHidden() {
    if (!isActive()) return;
    document.querySelectorAll(COUNT_SELECTOR).forEach(el => {
      if (el.hasAttribute(COUNTED_ATTR)) return;
      el.setAttribute(COUNTED_ATTR, '');
      pending++;
    });
    if (pending > 0 && !countTimer) countTimer = setTimeout(flushCount, 2000);
  }

  function tick() {
    tickTimer = null;
    applyStyle();
    countHidden();
  }

  function schedule() {
    if (!tickTimer) tickTimer = setTimeout(tick, 300);
  }

  applyStyle();
  chrome.storage.sync.get('settings')
    .then(({ settings: stored }) => { settings = normalize(stored); tick(); })
    .catch(() => tick());

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.settings) {
      settings = normalize(changes.settings.newValue);
      tick();
    }
  });

  window.addEventListener('pagehide', flushCount);
  const observer = new MutationObserver(schedule);
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
})();
