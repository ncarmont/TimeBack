// youtube-shorts.js — TimeBack YouTube Shorts blocker (shared by Chrome + Safari).
//
// Removes every YouTube Shorts surface on www.youtube.com (desktop) and
// m.youtube.com (iPhone / mobile web) and sends /shorts/<id> pages to the
// normal /watch?v=<id> player. Long-form videos are never touched: every rule
// below requires a Shorts-only marker (a /shorts/ link, a Shorts lockup
// element, a SHORTS badge, or the Shorts navigation entry).
//
// This file is shared byte-for-byte with safari/extension/. Edit the copy in
// the repository root, then run `node scripts/sync-shared.mjs`.

(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  if (!api?.runtime?.id || !api.storage) return;
  if (globalThis.__timebackShortsLoaded) return;
  globalThis.__timebackShortsLoaded = true;

  const STYLE_ID = 'timeback-shorts-style';
  const HIDDEN_ATTR = 'data-timeback-shorts';
  const COUNTED_ATTR = 'data-timeback-shorts-counted';
  const HOPS_KEY = 'timeback-yt-hops';
  const SHORTS_ID_PATH = /^\/shorts\/([A-Za-z0-9_-]{5,32})\/?$/;
  // /@name/shorts, /channel/UC…/shorts, /c/name/shorts, /user/name/shorts,
  // /hashtag/tag/shorts → same page without the Shorts tab.
  const SHORTS_TAB_PATH = /^(\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+|hashtag\/[^/]+))\/shorts\/?$/;
  // Both the desktop guide icon and the mobile SHORTS badge draw the Shorts
  // logo with this path prefix; used as a language-independent fallback.
  const SHORTS_ICON_PATH = /^m1\d\.\d+ \d\.\d+-8 4\.7a/i;
  // Localized "Shorts" labels; the page's own label is learned at runtime too.
  const SHORTS_LABELS = new Set(['shorts', 'youtube shorts', 'ショート', '쇼츠', 'шортс']);
  const SHORTS_FILTER_PARAM = 'EgIQCQ'; // search "Type: Shorts" filter (sp=EgIQCQ%3D%3D)

  const SHORTS_LINK = 'a[href^="/shorts/"], a[href*="youtube.com/shorts/"]';
  const SHORTS_LOCKUP = 'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, .shortsLockupViewModelHost';
  const SHORTS_BADGE = '[overlay-style="SHORTS"], [data-style="SHORTS"]';
  const SHORTS_MARKER = `${SHORTS_LINK}, ${SHORTS_LOCKUP}, ${SHORTS_BADGE}`;
  // A long-form video link: shelves holding one are never hidden as a whole.
  const LONG_FORM = 'a[href^="/watch"], a[href*="youtube.com/watch"]';

  // One rule per selector, so an unsupported selector can never invalidate
  // the others (a single bad selector drops a whole comma-separated rule).
  const CSS_SELECTORS = [
    // Shelves and carousels made only of Shorts (home, subscriptions, search, watch, channel)
    'ytd-reel-shelf-renderer',
    'ytm-reel-shelf-renderer',
    `ytd-rich-shelf-renderer[is-shorts]:not(:has(${LONG_FORM}))`,
    `ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]):not(:has(${LONG_FORM}))`,
    `ytd-rich-section-renderer:has(${SHORTS_LOCKUP}):not(:has(${LONG_FORM}))`,
    'ytd-rich-section-renderer:has(ytd-reel-shelf-renderer)',
    `yt-rich-section-renderer:has(${SHORTS_LOCKUP}):not(:has(${LONG_FORM}))`,
    `ytm-rich-section-renderer:has(${SHORTS_LOCKUP}):not(:has(${LONG_FORM}))`,
    'ytm-rich-section-renderer:has(ytm-reel-shelf-renderer)',
    `grid-shelf-view-model:has(${SHORTS_LOCKUP}):not(:has(${LONG_FORM}))`,
    `grid-shelf-view-model:has(${SHORTS_LINK}):not(:has(${LONG_FORM}))`,
    `.ytGridShelfViewModelGridShelfItem:has(${SHORTS_LOCKUP})`,
    'ytd-rich-grid-renderer[is-shorts-grid]',
    'ytm-rich-grid-renderer.is_shorts',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    'ytd-reel-item-renderer',
    'yt-shorts-suggested-action-view-model',

    // Single Shorts mixed into feeds, search results, sidebars, playlists, notifications
    `ytd-rich-item-renderer:has(${SHORTS_MARKER})`,
    `yt-rich-item-renderer:has(${SHORTS_MARKER})`,
    `ytd-video-renderer:has(${SHORTS_MARKER})`,
    `ytd-grid-video-renderer:has(${SHORTS_MARKER})`,
    `ytd-compact-video-renderer:has(${SHORTS_MARKER})`,
    `ytd-playlist-video-renderer:has(${SHORTS_LINK})`,
    `ytd-playlist-panel-video-renderer:has(${SHORTS_LINK})`,
    `yt-lockup-view-model:has(${SHORTS_LINK})`,
    `ytd-notification-renderer:has(${SHORTS_LINK})`,
    `ytm-video-with-context-renderer:has(${SHORTS_MARKER})`,
    `ytm-compact-video-renderer:has(${SHORTS_MARKER})`,
    `ytm-rich-item-renderer:has(${SHORTS_MARKER})`,
    `ytm-playlist-video-renderer:has(${SHORTS_LINK})`,

    // Player end screens
    'a.ytp-videowall-still[href*="/shorts/"]',
    'a.ytp-modern-videowall-still[href*="/shorts/"]',
    '.ytp-ce-element:has(a[href*="/shorts/"])',

    // Navigation: desktop guide + mini guide, mobile bottom bar, channel tab, search filter
    'ytd-guide-entry-renderer:has(a[title="Shorts"]:not([href]))',
    'ytd-guide-entry-renderer:has(> a#endpoint[href^="/shorts"])',
    'ytd-mini-guide-entry-renderer:has(> a#endpoint[href^="/shorts"])',
    'ytd-mini-guide-entry-renderer[aria-label="Shorts"]',
    'ytm-pivot-bar-item-renderer:has(.pivot-shorts)',
    'ytm-pivot-bar-item-renderer:has(> .pivot-bar-item-tab.shorts)',
    'yt-tab-shape[tab-title="Shorts"]',
    `ytd-search-filter-renderer:has(a[href*="sp=${SHORTS_FILTER_PARAM}"])`,

    // The Shorts player itself (only visible for a moment before the redirect)
    'ytd-shorts',
    'shorts-page',

    // Elements this script hides by JS heuristics
    `[${HIDDEN_ATTR}]`,
  ];

  // Containers the JS sweep may hide when they hold a /shorts/ link.
  const ITEM_CONTAINERS = [
    'ytd-rich-item-renderer',
    'yt-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-playlist-panel-video-renderer',
    'ytd-notification-renderer',
    'ytd-reel-item-renderer',
    'yt-lockup-view-model',
    'ytm-video-with-context-renderer',
    'ytm-compact-video-renderer',
    'ytm-rich-item-renderer',
    'ytm-playlist-video-renderer',
    'ytm-shorts-lockup-view-model-v2',
    'ytm-shorts-lockup-view-model',
  ].join(',');

  const SHELF_CONTAINERS = [
    'grid-shelf-view-model',
    'ytd-reel-shelf-renderer',
    'ytm-reel-shelf-renderer',
    'ytd-shelf-renderer',
    'ytd-rich-shelf-renderer',
    'ytd-horizontal-card-list-renderer',
    'ytm-shelf-renderer',
    'ytm-horizontal-card-list-renderer',
  ].join(',');

  const NAV_ENTRIES = 'ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, ytm-pivot-bar-item-renderer';
  const CHIPS = 'yt-chip-cloud-chip-renderer, ytm-chip-cloud-chip-renderer, chip-view-model';
  const TABS = 'yt-tab-shape';

  const settingsAreaName = api.storage.sync ? 'sync' : 'local';
  const settingsArea = api.storage[settingsAreaName];

  let settings = { enabled: true, blockShorts: true };
  let settingsLoaded = false;
  let pendingCount = 0;
  let countTimer = null;
  let sweepTimer = null;
  let lastHref = '';
  let redirectedFrom = '';

  const isActive = () => settings.enabled && settings.blockShorts;

  function normalizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return { enabled: s.enabled !== false, blockShorts: s.blockShorts !== false };
  }

  // ── Counting (sent to the background; content scripts never write storage) ──

  function flushCount() {
    clearTimeout(countTimer);
    countTimer = null;
    const delta = pendingCount;
    pendingCount = 0;
    if (delta <= 0) return;
    try {
      const p = api.runtime.sendMessage({ type: 'timeback:count', metric: 'shorts', delta });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) { /* extension reloaded or background unavailable */ }
  }

  function addCount(n, immediate = false) {
    if (n <= 0) return;
    pendingCount += n;
    if (immediate) flushCount();
    else if (!countTimer) countTimer = setTimeout(flushCount, 2000);
  }

  // ── Stylesheet ──────────────────────────────────────────────────────────────

  function buildCss() {
    return CSS_SELECTORS.map(sel => `${sel} { display: none !important; }`).join('\n');
  }

  function applyStyle() {
    const existing = document.getElementById(STYLE_ID);
    if (!isActive()) {
      if (existing) existing.remove();
      return;
    }
    if (existing && existing.isConnected) return;
    const root = document.head || document.documentElement;
    if (!root) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = buildCss();
    root.appendChild(style);
  }

  // JS-hidden elements carry the reason they were hidden, so they can be
  // re-checked: YouTube recycles elements for new content, and a recycled
  // element must not stay hidden once it shows a normal video.
  function hide(el, reason) {
    if (!el || el.hasAttribute(HIDDEN_ATTR)) return false;
    el.setAttribute(HIDDEN_ATTR, reason);
    return true;
  }

  function unhideAll() {
    document.querySelectorAll(`[${HIDDEN_ATTR}]`).forEach(el => el.removeAttribute(HIDDEN_ATTR));
  }

  // ── URL helpers ─────────────────────────────────────────────────────────────

  function isYouTubeHost(hostname) {
    return hostname === 'youtube.com' || hostname.endsWith('.youtube.com');
  }

  function shortsIdFromUrl(href) {
    try {
      const url = new URL(href, location.href);
      if (!isYouTubeHost(url.hostname)) return null;
      const match = url.pathname.match(SHORTS_ID_PATH);
      return match ? match[1] : null;
    } catch (_) {
      return null;
    }
  }

  function watchUrl(id, from = location.href) {
    let t = null;
    try { t = new URL(from, location.href).searchParams.get('t'); } catch (_) { /* ignore */ }
    const time = t && /^\d+s?$/.test(t) ? `&t=${t}` : '';
    return `${location.origin}/watch?v=${encodeURIComponent(id)}${time}`;
  }

  // Redirect away from any Shorts page. Returns true when navigating.
  // Cross-page loop guard. If YouTube sends us straight back to the Short we
  // just redirected away from (it can force some Shorts into the Shorts
  // player), stop converting it and leave the Shorts page instead.
  function readHops() {
    const now = Date.now();
    try {
      return JSON.parse(sessionStorage.getItem(HOPS_KEY) || '[]')
        .filter(h => Array.isArray(h) && typeof h[0] === 'number' && now - h[0] < 8000 && typeof h[1] === 'string')
        .slice(-20);
    } catch (_) {
      return [];
    }
  }

  function recordHop(target) {
    const hops = readHops();
    hops.push([Date.now(), target]);
    try { sessionStorage.setItem(HOPS_KEY, JSON.stringify(hops)); } catch (_) { /* ignore */ }
  }

  function recentlyTried(target) {
    return readHops().some(h => h[1] === target);
  }

  function pauseVideos() {
    document.querySelectorAll('video').forEach(video => {
      try { video.pause(); } catch (_) { /* ignore */ }
    });
  }

  function checkLocation() {
    if (!settingsLoaded || !isActive()) return false;
    if (location.href === redirectedFrom) return true;

    const path = location.pathname;
    let target = null;

    const id = shortsIdFromUrl(location.href);
    if (id) {
      target = watchUrl(id);
      // Looped back here: YouTube will not open this Short in the normal player.
      if (recentlyTried(target)) target = `${location.origin}/`;
    } else if (path === '/shorts' || path === '/shorts/') {
      target = `${location.origin}/`;
    } else if (/^\/feed\/subscriptions\/shorts\/?$/.test(path)) {
      target = `${location.origin}/feed/subscriptions`;
    } else if (path === '/results' && (new URLSearchParams(location.search).get('sp') || '').startsWith(SHORTS_FILTER_PARAM)) {
      const params = new URLSearchParams(location.search);
      params.delete('sp');
      target = `${location.origin}/results?${params}`;
    } else {
      const tab = path.match(SHORTS_TAB_PATH);
      if (tab) target = `${location.origin}${tab[1].startsWith('/hashtag/') ? tab[1] : `${tab[1]}/videos`}`;
    }

    if (!target) return false;
    redirectedFrom = location.href;
    // Never send the same redirect twice in a row: the Shorts UI stays hidden by CSS.
    if (recentlyTried(target)) {
      pauseVideos();
      return true;
    }
    recordHop(target);
    pauseVideos();
    addCount(1, true);
    location.replace(target);
    return true;
  }

  // Intercept taps/clicks on Shorts links before YouTube's router handles them.
  function onClick(event) {
    if (!isActive() || event.defaultPrevented) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest('a[href]');
    if (!link) return;
    const id = shortsIdFromUrl(link.href);
    if (!id) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const destination = watchUrl(id, link.href);
    recordHop(destination);
    addCount(1, true);
    location.assign(destination);
  }

  // ── JS sweep: catches what the CSS rules cannot express ─────────────────────

  function textLabel(el) {
    return (el.getAttribute('title') || el.getAttribute('aria-label') || el.getAttribute('tab-title') || el.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function hasShortsIcon(el) {
    for (const path of el.querySelectorAll('svg path')) {
      if (SHORTS_ICON_PATH.test(path.getAttribute('d') || '')) return true;
    }
    return false;
  }

  // Learn this page's localized "Shorts" label from language-independent entries.
  function learnLabels() {
    const sources = document.querySelectorAll('ytd-mini-guide-entry-renderer > a[href^="/shorts"], .pivot-bar-item-title.pivot-shorts');
    for (const el of sources) {
      const label = textLabel(el);
      if (label && label.length <= 30) SHORTS_LABELS.add(label);
    }
  }

  // The desktop guide's Shorts entry is the only main entry without an href.
  function isGuideShortsEntry(entry) {
    if (entry.localName !== 'ytd-guide-entry-renderer') return false;
    if (entry.id === 'expander-item' || entry.id === 'collapser-item' || entry.closest('ytd-guide-collapsible-entry-renderer')) return false;
    const section = entry.closest('ytd-guide-section-renderer');
    if (!section || section !== document.querySelector('ytd-guide-section-renderer')) return false;
    const anchor = entry.querySelector('a#endpoint, a');
    return Boolean(anchor && !anchor.hasAttribute('href') && (hasShortsIcon(entry) || SHORTS_LABELS.has(textLabel(anchor))));
  }

  function isShortsNavEntry(entry) {
    const anchor = entry.querySelector('a');
    const href = anchor?.getAttribute('href');
    if (href) return href.startsWith('/shorts');
    // Real destinations (Home, a playlist called "Shorts", …) always have an href.
    if (entry.querySelector('.pivot-shorts, .pivot-bar-item-tab.shorts')) return true;
    if (entry.localName === 'ytd-guide-entry-renderer') return isGuideShortsEntry(entry);
    return SHORTS_LABELS.has(textLabel(anchor || entry)) || hasShortsIcon(entry);
  }

  function stillShorts(el) {
    switch (el.getAttribute(HIDDEN_ATTR)) {
      case 'item': return Boolean(el.querySelector(SHORTS_MARKER));
      case 'shelf': return Boolean(el.querySelector(SHORTS_MARKER)) && !el.querySelector(LONG_FORM);
      case 'nav': return isShortsNavEntry(el);
      case 'label': return SHORTS_LABELS.has(textLabel(el));
      default: return false;
    }
  }

  function sweep() {
    if (!isActive()) return;
    applyStyle();
    learnLabels();
    let newlySeen = 0;

    // 0. Re-validate everything hidden earlier.
    for (const el of document.querySelectorAll(`[${HIDDEN_ATTR}]`)) {
      if (!stillShorts(el)) el.removeAttribute(HIDDEN_ATTR);
    }

    // 1. Any item container holding a /shorts/ link or a Shorts lockup.
    for (const marker of document.querySelectorAll(`${SHORTS_LINK}, ${SHORTS_LOCKUP}`)) {
      if (marker.localName === 'a' && !shortsIdFromUrl(marker.href)) continue;
      const item = marker.closest(ITEM_CONTAINERS);
      if (!item) continue; // e.g. a link inside a comment or description: the click handler covers it
      hide(item, 'item');
      if (!item.hasAttribute(COUNTED_ATTR)) {
        item.setAttribute(COUNTED_ATTR, '');
        newlySeen++;
      }
    }

    // 2. Shelves that contain Shorts and no long-form videos.
    for (const shelf of document.querySelectorAll(SHELF_CONTAINERS)) {
      if (shelf.hasAttribute(HIDDEN_ATTR)) continue;
      if (shelf.querySelector(SHORTS_MARKER) && !shelf.querySelector(LONG_FORM)) hide(shelf, 'shelf');
    }

    // 3. Navigation entries in any language.
    for (const entry of document.querySelectorAll(NAV_ENTRIES)) {
      if (!entry.hasAttribute(HIDDEN_ATTR) && isShortsNavEntry(entry)) hide(entry, 'nav');
    }

    // 4. "Shorts" filter chips and channel / hashtag tabs.
    for (const chip of document.querySelectorAll(`${CHIPS}, ${TABS}`)) {
      if (!chip.hasAttribute(HIDDEN_ATTR) && SHORTS_LABELS.has(textLabel(chip))) hide(chip, 'label');
    }

    addCount(newlySeen);
  }

  function scheduleSweep(delay = 150) {
    if (sweepTimer) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = null;
      onTick();
    }, delay);
  }

  function onTick() {
    if (location.href !== lastHref) {
      lastHref = location.href;
      if (checkLocation()) return;
    }
    sweep();
  }

  function applySettings(next) {
    settings = normalizeSettings(next);
    applyStyle();
    if (!isActive()) {
      unhideAll();
      return;
    }
    lastHref = '';
    onTick();
  }

  // ── Init ────────────────────────────────────────────────────────────────────

  applyStyle(); // hide immediately, before settings load, to avoid a flash

  Promise.resolve()
    .then(() => settingsArea.get('settings'))
    .then(result => {
      settingsLoaded = true;
      applySettings(result?.settings);
    })
    .catch(() => {
      settingsLoaded = true;
      applySettings(null);
    });

  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === settingsAreaName && changes.settings) applySettings(changes.settings.newValue);
  });

  document.addEventListener('click', onClick, true);
  window.addEventListener('popstate', () => scheduleSweep(0));
  window.addEventListener('pagehide', flushCount);
  // Desktop and mobile YouTube fire these DOM events on in-app navigation.
  for (const type of ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated', 'state-navigatestart', 'state-navigateend']) {
    document.addEventListener(type, () => scheduleSweep(0), true);
    window.addEventListener(type, () => scheduleSweep(0), true);
  }
  // Cheap safety net for any navigation the events above miss.
  setInterval(() => {
    if (location.href !== lastHref) scheduleSweep(0);
  }, 400);

  const observer = new MutationObserver(() => scheduleSweep());
  const startObserver = () => observer.observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver, { once: true });
})();
