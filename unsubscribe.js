// unsubscribe.js — finishes an unsubscribe flow on a sender's own website.
//
// Not a static content script: the service worker injects this file only into
// tabs that Gmail opened while TimeBack was unsubscribing, and only after the
// user saved an OpenRouter key and granted the optional site permission.
// This script has no access to the key or to extension storage. It sends a
// text snapshot of the page to the service worker, which asks the model, and
// then applies its own safety checks before clicking anything.

(() => {
  'use strict';

  const MAX_CANDIDATES = 24;

  if (globalThis.__timebackUnsubscribe) {
    globalThis.__timebackUnsubscribe.run();
    return;
  }

  let inFlight = false;
  let lastSignature = '';

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();

  const UNSUB_CONTEXT = /(unsubscribe|opt[ -]?out|stop (?:receiving|emails)|email preferences|manage preferences|mailing list|newsletter|subscription)/i;
  const COMPLETE = /(you(?:'|’| a)?re (?:now )?unsubscribed|successfully unsubscribed|unsubscribe successful|email preferences (?:updated|saved)|you will no longer receive|removed from (?:our|the|this) (?:mailing )?list|opt[- ]?out successful|preferences saved)/i;
  const UNSAFE = /(sign ?in|log ?in|sign ?up|register|create (?:an )?account|start (?:free )?trial|buy|purchase|checkout|order|pay|donate|upgrade|subscribe now|resubscribe|re-subscribe|keep (?:me )?subscribed|stay subscribed|delete (?:my )?(?:account|profile|data)|remove (?:my )?account|close account|download|install|share)/i;
  const SAFE = /(unsubscribe|opt[ -]?out|stop (?:all )?(?:emails|messages|mail)|remove me|confirm|submit|save (?:my )?(?:preferences|changes|settings)|update (?:my )?preferences|yes|continue|done)/i;

  function isVisible(el) {
    if (!(el instanceof Element)) return false;
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.05 &&
      rect.width > 6 && rect.height > 6 && rect.bottom >= 0 && rect.right >= 0 &&
      rect.top <= innerHeight && rect.left <= innerWidth;
  }

  function labelOf(el) {
    return normalize(el.getAttribute('aria-label') || el.getAttribute('title') || (el instanceof HTMLInputElement ? el.value : '') || el.textContent).slice(0, 160);
  }

  // Only plain http(s) links on this page's site (or none, for buttons).
  function safeHref(el) {
    if (!(el instanceof HTMLAnchorElement)) return '';
    try {
      const url = new URL(el.href, location.href);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      return `${url.origin}${url.pathname}`.slice(0, 240);
    } catch (_) {
      return null;
    }
  }

  function inSensitiveForm(el) {
    const form = el.closest('form');
    return Boolean(form && form.querySelector('input[type="password"], input[autocomplete^="cc-"], input[name*="card" i], input[type="file"]'));
  }

  function collectCandidates() {
    const seen = new Set();
    const candidates = [];
    for (const el of document.querySelectorAll('button, a[href], input[type="submit"], input[type="button"], [role="button"]')) {
      if (candidates.length >= MAX_CANDIDATES) break;
      if (!isVisible(el) || el.matches('[disabled], [aria-disabled="true"]')) continue;
      const href = safeHref(el);
      if (href === null) continue; // javascript:, data:, mailto: … never clicked
      const label = labelOf(el);
      if (!label && !href) continue;
      const key = `${el.tagName}|${label}|${href}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ id: candidates.length + 1, label, href, tag: el.tagName.toLowerCase(), element: el });
    }
    return candidates;
  }

  function isSafeChoice(candidate) {
    const el = candidate.element;
    if (!el.isConnected || !isVisible(el) || inSensitiveForm(el)) return false;
    if (el instanceof HTMLAnchorElement && el.target && el.target !== '_self') return false;
    const text = `${candidate.label} ${candidate.href}`;
    return !UNSAFE.test(text) && SAFE.test(text);
  }

  function flash(el) {
    const { outline, outlineOffset } = el.style;
    el.style.outline = '3px solid rgba(102, 126, 234, 0.95)';
    el.style.outlineOffset = '2px';
    setTimeout(() => { el.style.outline = outline; el.style.outlineOffset = outlineOffset; }, 1800);
  }

  async function run() {
    if (inFlight) return;
    const text = normalize(document.body?.innerText);
    const context = `${document.title} ${location.pathname} ${text}`;
    if (!text || !UNSUB_CONTEXT.test(context) || COMPLETE.test(context)) return;

    const candidates = collectCandidates();
    if (!candidates.length) return;

    const signature = JSON.stringify([location.href, text.slice(0, 500), candidates.map(c => c.label)]);
    if (signature === lastSignature) return;
    lastSignature = signature;
    inFlight = true;

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'aiDecide',
        snapshot: {
          title: document.title,
          text: text.slice(0, 6000),
          candidates: candidates.map(({ id, label, href, tag }) => ({ id, label, href, tag })),
        },
      });
      const decision = response?.decision;
      if (!decision) return;

      if (decision.action === 'wait') {
        lastSignature = '';
        setTimeout(run, 1500);
        return;
      }
      if (decision.action !== 'click') return;

      const target = candidates.find(c => c.id === decision.elementId);
      if (!target || !isSafeChoice(target)) return;

      flash(target.element);
      await sleep(350);
      target.element.click();
      setTimeout(run, 2500); // multi-step flows (confirm pages)
    } catch (_) {
      // Service worker unavailable or the page navigated away.
    } finally {
      inFlight = false;
    }
  }

  globalThis.__timebackUnsubscribe = { run };
  run();
})();
