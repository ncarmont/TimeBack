// instagram-reels.js — TimeBack Instagram Reels blocker (shared by Chrome + Safari).
//
// Removes Instagram Reels on www.instagram.com (desktop layout and the mobile
// layout iPhone Safari gets): the Reels tab and nav buttons, reels in the home
// feed, reel tiles on Explore / profiles / "More posts", and the profile Reels
// tab. A single reel someone sends you (/reel/<code>) opens as a normal post
// (/p/<code>) without the endless swipe feed. Photos, carousels, Stories, DMs
// and profiles keep working.
//
// This file is shared byte-for-byte with safari/extension/. Edit the copy in
// the repository root, then run `node scripts/sync-shared.mjs`.

(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  if (!api?.runtime?.id || !api.storage) return;
  if (globalThis.__timebackReelsLoaded) return;
  globalThis.__timebackReelsLoaded = true;

  const STYLE_ID = 'timeback-reels-style';
  const ROUTE_ATTR = 'data-timeback-ig-route';
  const HIDDEN_ATTR = 'data-timeback-reels';
  const COUNTED_ATTR = 'data-timeback-reels-counted';
  const HOPS_KEY = 'timeback-ig-hops';

  // Path segments that are never usernames.
  const NOT_USER = /^(explore|reels?|p|tv|video|stories|direct|accounts|share|ar|popular|about|legal|web|developer|challenge|emails|notifications|api|graphql|oauth|session|create|saved|tagged)$/;
  const USER = '[A-Za-z0-9._]{1,30}';
  const CODE = '[A-Za-z0-9_-]{5,}';

  // Link to a reel or to the reels viewer (but not audio/effect/app pages,
  // which also appear on photo posts with music).
  const REEL_VIEWER_LINK = 'a[href^="/reels/"]:not([href="/reels/"]):not([href^="/reels/audio/"]):not([href^="/reels/effect/"]):not([href^="/reels/app/"])';
  const REEL_LINK = 'a[href*="/reel/"]';
  const CLIP_BADGE = 'svg[aria-label="Clip"], svg[aria-label="Reel"]';
  const FEED_ARTICLE = `html[${ROUTE_ATTR}="home"] article:not(:has(article))`;

  // Reels nav icon path prefixes from Instagram's icon set (language-independent fallback).
  const REELS_ICON_PATHS = ['M22.942 7.464', 'M22.935 7.468', 'M11.5.49', 'M2.0493 7.002'];
  const REELS_LABELS = new Set(['reels', 'réels', 'リール', '릴스', 'reel']);

  const COLLAPSE = 'height: 8px !important; min-height: 8px !important; max-height: 8px !important; overflow: hidden !important; contain-intrinsic-size: 8px !important; visibility: hidden !important; pointer-events: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important;';
  const INVISIBLE = 'visibility: hidden !important; pointer-events: none !important;';
  const NONE = 'display: none !important;';

  // One rule per selector so one unsupported selector can't disable the rest.
  const CSS_RULES = [
    // Navigation: desktop sidebar + mobile bottom bar (and their empty slots)
    ['a[href="/reels/"]', NONE],
    ['a[href="https://www.instagram.com/reels/"]', NONE],
    ['div:has(> span:only-child > div:only-child > a[href="/reels/"]:only-child)', NONE],
    [':is(div, li, span):has(> a[href="/reels/"]):not(:has(a[href]:not([href="/reels/"])))', NONE],
    // Profile "Reels" tab
    ['main a[href$="/reels/"]:not([href="/reels/"])', NONE],
    // Reels in the home feed: collapse (display:none breaks Instagram's virtualized feed)
    ['html', 'overflow-anchor: none;'],
    [`${FEED_ARTICLE}:has(${REEL_LINK})`, COLLAPSE],
    [`${FEED_ARTICLE}:has(${REEL_VIEWER_LINK})`, COLLAPSE],
    // Reel tiles in Explore / search, profile grids, and "More posts" on post pages
    [`html[${ROUTE_ATTR}="explore"] main ${REEL_LINK}`, INVISIBLE],
    [`html[${ROUTE_ATTR}="explore"] main ${REEL_VIEWER_LINK}`, INVISIBLE],
    [`html[${ROUTE_ATTR}="explore"] main a[href*="/p/"]:has(${CLIP_BADGE})`, INVISIBLE],
    [`html[${ROUTE_ATTR}="profile"] main ${REEL_LINK}`, INVISIBLE],
    [`html[${ROUTE_ATTR}="profile"] main a[href*="/p/"]:has(${CLIP_BADGE})`, INVISIBLE],
    [`html[${ROUTE_ATTR}="post"] main ${REEL_LINK}:not(article a)`, INVISIBLE],
    // The Reels player, if it ever renders before the redirect
    [`html[${ROUTE_ATTR}="reels"] main`, NONE],
    [`html[${ROUTE_ATTR}="reels"] video`, NONE],
    // Elements hidden by the JS sweep (icon/label-only nav buttons)
    [`[${HIDDEN_ATTR}]`, NONE],
  ];

  const COUNT_SELECTORS = [
    `${FEED_ARTICLE}:has(${REEL_LINK})`,
    `${FEED_ARTICLE}:has(${REEL_VIEWER_LINK})`,
    `html[${ROUTE_ATTR}="explore"] main ${REEL_LINK}`,
    `html[${ROUTE_ATTR}="profile"] main ${REEL_LINK}`,
  ];

  const settingsAreaName = api.storage.sync ? 'sync' : 'local';
  const settingsArea = api.storage[settingsAreaName];

  let settings = { enabled: true, blockReels: true };
  let settingsLoaded = false;
  let lastHref = '';
  let previousPath = '';
  let pendingCount = 0;
  let countTimer = null;
  let sweepTimer = null;

  const isActive = () => settings.enabled && settings.blockReels;

  function normalizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return { enabled: s.enabled !== false, blockReels: s.blockReels !== false };
  }

  // ── Counting (sent to the background; content scripts never write storage) ──

  function flushCount() {
    clearTimeout(countTimer);
    countTimer = null;
    const delta = pendingCount;
    pendingCount = 0;
    if (delta <= 0) return;
    try {
      const p = api.runtime.sendMessage({ type: 'timeback:count', metric: 'reels', delta });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) { /* extension reloaded or background unavailable */ }
  }

  function addCount(n, immediate = false) {
    if (n <= 0) return;
    pendingCount += n;
    if (immediate) flushCount();
    else if (!countTimer) countTimer = setTimeout(flushCount, 2000);
  }

  // ── Routes ──────────────────────────────────────────────────────────────────

  function classify(pathname) {
    const p = pathname.replace(/\/*$/, '/');
    let m;
    if (p === '/reels/') return { kind: 'reelsTab' };
    if (/^\/reels\/(audio|effect|app|videos)\//.test(p) || /^\/ar\/reels\//.test(p)) return { kind: 'reelsGrid' };
    if ((m = p.match(new RegExp(`^/reels/(${CODE})/`)))) return { kind: 'reelsViewer', code: m[1] };
    m = p.match(new RegExp(`^/(?:(?!share/)${USER}/)?(?:reel|video)/(?!upload/|drafts/)(${CODE})/`));
    if (m) return { kind: 'reel', code: m[1] };
    m = p.match(new RegExp(`^/(${USER})/(reels|series)/`));
    if (m && !NOT_USER.test(m[1])) return { kind: 'profileReels', user: m[1] };
    return { kind: 'other' };
  }

  function routeName(pathname) {
    const p = pathname.replace(/\/*$/, '/');
    if (p === '/') return 'home';
    const kind = classify(pathname).kind;
    if (kind !== 'other' && kind !== 'reel') return 'reels';
    if (/^\/explore\//.test(p) || /^\/popular\//.test(p)) return 'explore';
    if (/^\/direct\//.test(p)) return 'direct';
    if (/^\/(?:[^/]+\/)?(?:p|reel|tv)\//.test(p)) return 'post';
    const m = p.match(new RegExp(`^/(${USER})/(?:(?:tagged|reposts|posts|feed|saved)/(?:.*))?$`));
    if (m && !NOT_USER.test(m[1])) return 'profile';
    return 'other';
  }

  // Where a reels URL should go instead. `fromDirect` is true when the user
  // opened it from Messages (a reel a friend sent): show it as a single post.
  function redirectTarget(info, fromDirect) {
    switch (info.kind) {
      case 'reelsTab':
      case 'reelsGrid':
        return '/';
      case 'reelsViewer':
        return fromDirect ? `/p/${info.code}/` : '/';
      case 'reel':
        return `/p/${info.code}/`;
      case 'profileReels':
        return `/${info.user}/`;
      default:
        return null;
    }
  }

  function pauseAllVideos() {
    document.querySelectorAll('video').forEach(video => {
      try { video.pause(); } catch (_) { /* ignore */ }
    });
  }

  // Loop guard: if Instagram keeps sending us back (same target 3 times in
  // 15 seconds), stop redirecting; the route CSS still hides the player.
  function safeReplace(target) {
    if (target === location.pathname + location.search) return false;
    const now = Date.now();
    let hops = [];
    try {
      hops = JSON.parse(sessionStorage.getItem(HOPS_KEY) || '[]')
        .filter(h => Array.isArray(h) && typeof h[0] === 'number' && now - h[0] < 15000 && typeof h[1] === 'string')
        .slice(-20);
    } catch (_) { hops = []; }
    if (hops.filter(h => h[1] === target).length >= 3) return false;
    hops.push([now, target]);
    try { sessionStorage.setItem(HOPS_KEY, JSON.stringify(hops)); } catch (_) { /* ignore */ }
    pauseAllVideos();
    addCount(1, true);
    location.replace(target);
    return true;
  }

  function onRoute() {
    if (location.href === lastHref) return false;
    const before = previousPath;
    lastHref = location.href;
    previousPath = location.pathname;

    const root = document.documentElement;
    if (!root) return false;
    if (!isActive()) {
      root.removeAttribute(ROUTE_ATTR);
      return false;
    }
    root.setAttribute(ROUTE_ATTR, routeName(location.pathname));
    if (!settingsLoaded) return false;

    const info = classify(location.pathname);
    const fromDirect = before.startsWith('/direct/') || classify(before).kind === 'reel';
    const target = redirectTarget(info, fromDirect);
    if (target && safeReplace(target)) return true;
    if (target) pauseAllVideos(); // loop guard tripped: the route CSS keeps the player hidden
    return false;
  }

  // Stop Instagram's router from opening the Reels tab / swipe viewer at all.
  function onClick(event) {
    if (!isActive() || event.defaultPrevented) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest('a[href]');
    if (!link) return;
    const button = target.closest('button, [role="button"]');
    if (button && link.contains(button)) return; // e.g. mute / like buttons inside a media link
    let url;
    try { url = new URL(link.href, location.href); } catch (_) { return; }
    if (url.origin !== location.origin) return;
    const info = classify(url.pathname);
    if (info.kind === 'other') return;
    const fromDirect = location.pathname.startsWith('/direct/');
    const destination = redirectTarget(info, fromDirect || info.kind === 'reelsViewer' && Boolean(link.closest('article')));
    if (!destination) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    addCount(1, true);
    location.assign(destination);
  }

  // Pause any reel video that starts playing inside a hidden feed item.
  function onPlay(event) {
    if (!isActive()) return;
    const video = event.target;
    if (!(video instanceof HTMLVideoElement)) return;
    const route = document.documentElement.getAttribute(ROUTE_ATTR);
    const article = video.closest('article');
    const hiddenFeedReel = route === 'home' && article && !article.querySelector('article') &&
      (article.querySelector(REEL_LINK) || article.querySelector(REEL_VIEWER_LINK));
    if (route === 'reels' || hiddenFeedReel) {
      video.muted = true;
      video.pause();
    }
  }

  // ── Stylesheet ──────────────────────────────────────────────────────────────

  function buildCss() {
    return CSS_RULES.map(([selector, body]) => `${selector} { ${body} }`).join('\n');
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

  // ── JS sweep: icon/label-only Reels nav buttons + counting ──────────────────

  function isNavContainer(el) {
    if (el.matches('nav, [role="navigation"]')) return true;
    let core = 0;
    for (const href of ['/', '/explore/', '/direct/inbox/', '/notifications/']) {
      if (el.querySelector(`a[href="${href}"]`)) core++;
    }
    return core >= 2;
  }

  function insideNav(el) {
    for (let node = el.parentElement, depth = 0; node && node !== document.body && depth < 12; node = node.parentElement, depth++) {
      if (isNavContainer(node)) return true;
    }
    return false;
  }

  // Hide the control plus any wrappers that only exist to hold it.
  function hideSlot(control) {
    let el = control;
    while (el.parentElement && el.parentElement !== document.body && el.parentElement.childElementCount === 1 && !isNavContainer(el.parentElement)) {
      el = el.parentElement;
    }
    el.setAttribute(HIDDEN_ATTR, '');
  }

  function looksLikeReelsIcon(svg) {
    if (REELS_LABELS.has((svg.getAttribute('aria-label') || '').trim().toLowerCase())) return true;
    for (const path of svg.querySelectorAll('path')) {
      const d = path.getAttribute('d') || '';
      if (REELS_ICON_PATHS.some(prefix => d.startsWith(prefix))) return true;
    }
    return false;
  }

  function sweep() {
    if (!isActive()) return;
    applyStyle();

    for (const svg of document.querySelectorAll('svg[aria-label], a svg, [role="button"] svg')) {
      if (!looksLikeReelsIcon(svg)) continue;
      const control = svg.closest('a, [role="button"], [role="link"]');
      if (!control || control.hasAttribute(HIDDEN_ATTR)) continue;
      const href = control.getAttribute('href');
      // Real content links (a post, a story, a profile) are never the nav button.
      if (href && href !== '/reels/' && href !== '#') continue;
      if (insideNav(control)) hideSlot(control);
    }

    let seen = 0;
    for (const selector of COUNT_SELECTORS) {
      let found;
      try { found = document.querySelectorAll(selector); } catch (_) { continue; }
      for (const el of found) {
        if (el.hasAttribute(COUNTED_ATTR)) continue;
        el.setAttribute(COUNTED_ATTR, '');
        seen++;
      }
    }
    addCount(seen);
  }

  function tick() {
    sweepTimer = null;
    if (onRoute()) return;
    sweep();
  }

  function scheduleTick(delay = 120) {
    if (!sweepTimer) sweepTimer = setTimeout(tick, delay);
  }

  function applySettings(next) {
    settings = normalizeSettings(next);
    applyStyle();
    if (!isActive()) {
      document.documentElement?.removeAttribute(ROUTE_ATTR);
      document.querySelectorAll(`[${HIDDEN_ATTR}]`).forEach(el => el.removeAttribute(HIDDEN_ATTR));
      return;
    }
    lastHref = '';
    tick();
  }

  // ── Init ────────────────────────────────────────────────────────────────────

  applyStyle(); // hide immediately, before settings load, to avoid a flash
  if (document.documentElement) document.documentElement.setAttribute(ROUTE_ATTR, routeName(location.pathname));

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
  document.addEventListener('auxclick', onClick, true);
  document.addEventListener('play', onPlay, true);
  window.addEventListener('popstate', () => scheduleTick(0), true);
  window.addEventListener('pageshow', () => scheduleTick(0));
  window.addEventListener('pagehide', flushCount);
  try {
    globalThis.navigation?.addEventListener('currententrychange', () => scheduleTick(0));
  } catch (_) { /* Navigation API not available */ }
  // Instagram sometimes changes the URL with no event and no DOM change.
  setInterval(() => {
    if (location.href !== lastHref) scheduleTick(0);
  }, 250);

  const observer = new MutationObserver(() => scheduleTick());
  const startObserver = () => observer.observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver, { once: true });
})();
