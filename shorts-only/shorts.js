// Both editions load this file in the extension's isolated content-script world.
globalThis.timeBackShorts = (() => {
  const hosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
  const dedicated = [
    'ytd-reel-shelf-renderer', 'ytm-reel-shelf-renderer', 'ytd-reel-item-renderer', 'ytm-reel-item-renderer',
    'ytd-rich-shelf-renderer[is-shorts]:not([is-shorts="false"])',
    'ytm-shorts-lockup-view-model', 'ytm-shorts-lockup-view-model-v2',
    'yt-shorts-lockup-view-model', 'yt-shorts-lockup-view-model-v2', '.shortsLockupViewModelHost', '.shortsLockupViewModelHostV2',
  ].join(',');
  const cards = [
    'ytd-rich-item-renderer', 'ytm-rich-item-renderer', 'ytd-rich-grid-media', 'ytd-video-renderer',
    'ytd-grid-video-renderer', 'ytd-compact-video-renderer', 'ytd-playlist-video-renderer',
    'ytd-playlist-panel-video-renderer', 'ytm-video-with-context-renderer', 'ytm-compact-video-renderer',
    'ytm-video-renderer', 'ytm-playlist-video-renderer', 'yt-lockup-view-model',
  ].join(',');
  const shelves = 'grid-shelf-view-model,ytd-rich-shelf-renderer,ytd-shelf-renderer,ytd-rich-section-renderer,ytm-shelf-renderer,ytm-rich-section-renderer';
  const navigation = [
    'ytd-guide-entry-renderer', 'ytd-mini-guide-entry-renderer', 'ytm-pivot-bar-item-renderer',
    'yt-tab-shape', 'tp-yt-paper-tab', 'ytm-tab-renderer', '[role="tab"]', 'nav a[href]',
    '[role="navigation"] a[href]', '[role="tablist"] a[href]', 'yt-chip-cloud-chip-renderer',
    'ytm-chip-cloud-chip-renderer', 'chip-cloud-chip-view-model',
  ].join(',');
  const candidates = [cards, shelves, navigation, 'a[href*="/shorts"]'].join(',');
  const shortsLabel = '[aria-label="Shorts" i],[title="Shorts" i],[tab-title="Shorts" i],[pivot-identifier="FEshorts"]';
  const media = [cards, dedicated].join(',');
  const marker = 'data-timeback-short';
  const ignored = [
    '#description', '#description-text', '#description-inline-expander', 'ytd-text-inline-expander',
    'ytd-expandable-video-description-body-renderer', '.metadata-snippet-container', '.media-item-byline',
    '#comments', '#content-text', 'ytd-comment-thread-renderer', 'ytd-comment-view-model', 'ytm-comment-thread-renderer',
  ].join(',');
  // Title and thumbnail links are the card's destinations. Never classify a card from incidental links.
  const primary = [
    ':scope > a[href]', 'a#thumbnail[href]', 'a#video-title[href]', 'a#video-title-link[href]',
    'h3 a[href]', 'h4.media-item-headline a[href]', 'a.media-item-thumbnail-container[href]',
    'a.compact-media-item-image[href]', '.media-item-headline a[href]', 'a.yt-lockup-view-model__content-image[href]',
    'a.yt-lockup-metadata-view-model__title[href]', '.yt-lockup-metadata-view-model__title a[href]',
    'ytd-thumbnail a[href]', 'yt-thumbnail-view-model a[href]',
  ].join(',');

  function youtubePath(link) {
    try {
      const url = new URL(link.getAttribute('href'), location.href);
      return url.protocol === 'https:' && hosts.has(url.host) ? url.pathname : '';
    } catch { return ''; }
  }
  function shortsPath(path) {
    return /^\/shorts(?:\/|$)/.test(path) || /^\/feed\/shorts\/?$/.test(path) ||
      /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/shorts\/?$/.test(path);
  }
  function isShortCard(el) {
    if (el.matches(dedicated)) return true;
    const links = [...el.querySelectorAll(primary)].filter(a => !a.closest(ignored));
    const paths = links.map(youtubePath);
    if (paths.some(path => /^\/(?:watch|live|playlist|clip)(?:\/|$)/.test(path))) return false;
    if (paths.some(shortsPath)) return true;
    const proof = el.querySelector(dedicated + ',[overlay-style="SHORTS"]');
    return Boolean(proof && !proof.closest(ignored));
  }
  function isShortShelf(el) {
    if (el.matches(dedicated)) return true;
    const items = el.querySelectorAll(media);
    if (!items.length) return false;
    for (const item of items) if (!item.matches(dedicated) && !item.hasAttribute(marker)) return false;
    // Some mixed shelves also render regular video links without a card wrapper.
    for (const link of el.querySelectorAll('a[href]')) {
      if (!link.closest(media) && /^\/(?:watch|live|playlist|clip)(?:\/|$)/.test(youtubePath(link))) return false;
    }
    return true;
  }
  function isShortNav(el) {
    if (el.closest(ignored)) return false;
    if (el.matches(navigation) && (el.matches(shortsLabel) || el.querySelector(shortsLabel))) return true;
    const links = el.matches('a[href]') ? [el] : el.querySelectorAll('a[href]');
    return [...links].some(link => shortsPath(youtubePath(link)));
  }

  let enabled = false;
  let redirectPath = '';
  let frame = 0;
  const added = new Set();
  const ancestors = new Set();
  function checkRoute() {
    if (!enabled) return;
    const path = location.pathname;
    if (!shortsPath(path)) { redirectPath = ''; return; }
    if (redirectPath === path) return;
    redirectPath = path;
    location.replace('/');
  }
  function flush() {
    frame = 0;
    document.documentElement?.toggleAttribute('data-timeback-shorts', enabled);
    const dirty = new Set(ancestors);
    for (const root of added) {
      if (!root.isConnected) continue;
      if (root.matches(candidates)) dirty.add(root);
      for (const el of root.querySelectorAll(candidates)) dirty.add(el);
    }
    added.clear();
    ancestors.clear();
    for (const el of dirty) {
      if (!el.isConnected || el.matches(shelves)) continue;
      const hide = el.matches(cards) ? isShortCard(el) : el.matches(candidates) && isShortNav(el);
      el.toggleAttribute(marker, hide);
    }
    // Process shelves after cards so a single Short never hides a mixed results row.
    for (const el of dirty) {
      if (el.isConnected && el.matches(shelves)) el.toggleAttribute(marker, isShortShelf(el));
    }
  }
  const observer = new MutationObserver(records => {
    checkRoute();
    for (const record of records) {
      if (record.type === 'attributes' && record.target.hasAttribute(marker)) ancestors.add(record.target);
      let node = record.target instanceof Element ? record.target.closest(candidates) : null;
      while (node) {
        ancestors.add(node);
        node = node.parentElement?.closest(candidates);
      }
      for (const child of record.addedNodes) if (child instanceof Element) added.add(child);
    }
    if (!frame && (added.size || ancestors.size)) frame = requestAnimationFrame(flush);
  });
  function setEnabled(value) {
    if (enabled === value || location.protocol !== 'https:' || !hosts.has(location.host)) return;
    enabled = value;
    if (enabled) {
      observer.observe(document, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['href', 'overlay-style', 'is-shorts', 'aria-label', 'title', 'tab-title', 'pivot-identifier', 'role'] });
      if (document.documentElement) added.add(document.documentElement);
      flush();
      checkRoute();
    } else {
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      redirectPath = '';
      added.clear();
      ancestors.clear();
      document.documentElement?.removeAttribute('data-timeback-shorts');
      for (const el of document.querySelectorAll('[' + marker + ']')) el.removeAttribute(marker);
    }
  }
  for (const event of ['yt-navigate-finish', 'yt-page-data-updated', 'popstate', 'pageshow']) {
    window.addEventListener(event, checkRoute, true);
  }
  window.navigation?.addEventListener('currententrychange', checkRoute);
  return { setEnabled, countSelector: [dedicated, ':is(' + cards + ')[' + marker + ']'].join(',') };
})();
