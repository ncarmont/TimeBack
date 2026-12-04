// LinkedIn Focus — linkedin.js
// Hides feed posts on the LinkedIn feed page.
// LinkedIn uses hashed/obfuscated class names, so we rely on
// structural markers: the "Feed post" h2 and data-view-name attributes.
// Counters are sent to the service worker; this script never writes storage.

(() => {
'use strict';

if (globalThis.__timebackLinkedInLoaded) return;
globalThis.__timebackLinkedInLoaded = true;

let settings = {
  enabled: true,
  blockFeedPosts: true,
};

let pendingPosts = 0;
let countTimer = null;
let lastPath = location.pathname;

function normalize(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return { enabled: s.enabled !== false, blockFeedPosts: s.blockFeedPosts !== false };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isFeedPage() {
  return location.pathname === '/feed' || location.pathname.startsWith('/feed/');
}

function flushStats() {
  countTimer = null;
  const delta = pendingPosts;
  pendingPosts = 0;
  if (delta > 0) chrome.runtime.sendMessage({ type: 'timeback:count', metric: 'posts', delta }).catch(() => {});
}

function saveStats(n) {
  pendingPosts += n;
  if (!countTimer) countTimer = setTimeout(flushStats, 2000);
}

// ─── Post Hiding ──────────────────────────────────────────────────────────────

function hideFeedPosts() {
  if (!settings.enabled || !settings.blockFeedPosts || !isFeedPage()) return;

  let n = 0;

  // Strategy 1: h2 elements with "Feed post" screen-reader text
  document.querySelectorAll('h2').forEach(h2 => {
    const parent = h2.parentElement;
    if (!parent || parent.dataset.lifHidden) return;
    const span = h2.querySelector('span');
    if (span && span.textContent.trim() === 'Feed post') {
      parent.dataset.lifHidden = '1';
      parent.style.setProperty('display', 'none', 'important');
      n++;
    }
  });

  // Strategy 2: data-view-name="feed-actor-image" → walk up to post container
  document.querySelectorAll('[data-view-name="feed-actor-image"]').forEach(el => {
    let container = el.parentElement;
    let depth = 0;
    while (container && depth < 6) {
      if (container.dataset.lifHidden) break;
      if (container.querySelector(':scope > h2')) {
        container.dataset.lifHidden = '1';
        container.style.setProperty('display', 'none', 'important');
        n++;
        break;
      }
      container = container.parentElement;
      depth++;
    }
  });

  // Strategy 3: data-view-name="feed-commentary" → walk up
  document.querySelectorAll('[data-view-name="feed-commentary"]').forEach(el => {
    let container = el.parentElement;
    let depth = 0;
    while (container && depth < 6) {
      if (container.dataset.lifHidden) break;
      if (container.querySelector(':scope > h2')) {
        container.dataset.lifHidden = '1';
        container.style.setProperty('display', 'none', 'important');
        n++;
        break;
      }
      container = container.parentElement;
      depth++;
    }
  });

  // Strategy 4: promo / suggested content cards
  document.querySelectorAll('[data-view-name="feed-full-width-promo"]').forEach(el => {
    let container = el.parentElement;
    let depth = 0;
    while (container && depth < 6) {
      if (container.dataset.lifHidden) break;
      if (container.getAttribute('componentkey')) {
        container.dataset.lifHidden = '1';
        container.style.setProperty('display', 'none', 'important');
        n++;
        break;
      }
      container = container.parentElement;
      depth++;
    }
  });

  if (n > 0) saveStats(n);
}

function showFeedPosts() {
  document.querySelectorAll('[data-lif-hidden]').forEach(el => {
    el.style.removeProperty('display');
    delete el.dataset.lifHidden;
  });
}

// ─── Init ─────────────────────────────────────────────────────────────────────

chrome.storage.sync.get('liSettings')
  .then(({ liSettings }) => { settings = normalize(liSettings); hideFeedPosts(); })
  .catch(() => hideFeedPosts());

// Live settings updates from the popup.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !changes.liSettings) return;
  settings = normalize(changes.liSettings.newValue);
  if (!settings.enabled || !settings.blockFeedPosts) showFeedPosts();
  else hideFeedPosts();
});

window.addEventListener('pagehide', flushStats);

// ─── MutationObserver ─────────────────────────────────────────────────────────

let tickTimer = null;

const mo = new MutationObserver(() => {
  if (location.pathname !== lastPath) {
    lastPath = location.pathname;
    clearTimeout(tickTimer);
    tickTimer = setTimeout(() => {
      hideFeedPosts();
      setTimeout(hideFeedPosts, 500);
      setTimeout(hideFeedPosts, 1500);
    }, 100);
    return;
  }
  clearTimeout(tickTimer);
  tickTimer = setTimeout(hideFeedPosts, 250);
});

(function startObserver() {
  const target = document.documentElement || document.body;
  if (target) mo.observe(target, { childList: true, subtree: true });
  else document.addEventListener('DOMContentLoaded', () => {
    mo.observe(document.documentElement, { childList: true, subtree: true });
  });
})();
})();
