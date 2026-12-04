// popup.js — unified controller for all TimeBack features.
// Settings live in chrome.storage.sync; content scripts pick up changes via
// storage.onChanged, so the popup never needs to message web pages directly.

'use strict';

// Time saved estimates in hours/week per feature
const TIME_MAP = { blockShorts: 3.5, blockReels: 3, blockHomeFeed: 2.5, blockFeedPosts: 1.5 };
const ALL_SITES = { origins: ['<all_urls>'] };
const KEY_PATTERN = /^[\x21-\x7e]{20,200}$/; // printable ASCII, no spaces

// ── DOM refs ────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);
const masterEl = $('master');
const heroTime = $('hero-time');
const heroUnit = $('hero-unit');
const heroFill = $('hero-fill');
const heroAnnual = $('hero-annual');
const heroDaysYear = $('hero-days-year');
const heroDaysLife = $('hero-days-life');
const pillShorts = $('pill-shorts');
const pillReels = $('pill-reels');
const pillHome = $('pill-home');
const pillLi = $('pill-li');
const pillGmail = $('pill-gmail');
const gmailTime = $('gmail-time');
const shortsCount = $('shorts-count');
const reelsCount = $('reels-count');
const videosCount = $('videos-count');
const liCount = $('li-count');
const unsubCount = $('unsub-count');
const resetBtn = $('reset-btn');
const gmailActiveBar = $('gmail-active-bar');
const gmailActiveText = $('gmail-active-text');
const gmailPauseBtn = $('gmail-pause-btn');
const gmailPauseLabel = $('gmail-pause-label');
const gmailPauseIcon = $('gmail-pause-icon');
const gmailPlayIcon = $('gmail-play-icon');
const gmailFocusBtn = $('gmail-focus-btn');
const openRouterInput = $('openrouter-key');
const openRouterSaveBtn = $('save-openrouter-key');
const openRouterClearBtn = $('clear-openrouter-key');
const openRouterStatus = $('openrouter-status');
const openRouterBadge = $('openrouter-badge');
const openRouterModel = $('openrouter-model');
const openRouterSessionSpend = $('openrouter-session-spend');
const openRouterDaySpend = $('openrouter-day-spend');
const openRouterCallCount = $('openrouter-call-count');

// ── State ───────────────────────────────────────────────────────────────────

let ytSettings = { enabled: true, blockShorts: true, blockReels: true, blockHomeFeed: true };
let liSettings = { enabled: true, blockFeedPosts: true };
let gmailResult = null;
let aiReady = false;

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n) {
  const value = Number(n) || 0;
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(1) + 'M';
  if (value >= 1_000) return (value / 1_000).toFixed(1) + 'k';
  return String(value);
}

function fmtUsd(n) {
  const value = Number(n || 0);
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(4)}`;
}

function formatHoursForDisplay(hours) {
  const value = Number(hours || 0);
  if (value >= 24) return { value: (value / 24).toFixed(1), unit: 'days' };
  return { value: value.toFixed(1), unit: 'hrs' };
}

function boolOr(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function setStatus(message, kind = '') {
  openRouterStatus.textContent = message;
  openRouterStatus.classList.toggle('ready', kind === 'ready');
  openRouterStatus.classList.toggle('error', kind === 'error');
}

// ── Rendering ────────────────────────────────────────────────────────────────

function updateHero() {
  const on = ytSettings.enabled;
  let total = 0;
  if (on && ytSettings.blockShorts) total += TIME_MAP.blockShorts;
  if (on && ytSettings.blockReels) total += TIME_MAP.blockReels;
  if (on && ytSettings.blockHomeFeed) total += TIME_MAP.blockHomeFeed;
  if (on && liSettings.blockFeedPosts) total += TIME_MAP.blockFeedPosts;
  if (gmailResult) total += (Number(gmailResult.hrsPerYear) || 0) / 52;

  const weekly = formatHoursForDisplay(total);
  heroTime.textContent = weekly.value;
  heroUnit.textContent = `${weekly.unit} / week saved`;

  const hrsYear = total * 52;
  heroDaysYear.textContent = (hrsYear / 24).toFixed(1);
  heroDaysLife.textContent = ((hrsYear * 40) / 24).toFixed(0); // ~40 yr working life
  heroAnnual.textContent = 'Estimated from your current weekly savings';
  heroFill.style.width = `${Math.min(100, (total / 12) * 100)}%`;
}

function renderPill(pill, isOn, masterOn) {
  pill.classList.toggle('active', isOn);
  pill.classList.toggle('off', !isOn);
  pill.classList.toggle('disabled', !masterOn);
  pill.setAttribute('aria-pressed', String(isOn));
  pill.querySelector('.pill-state').textContent = isOn ? 'ON' : 'OFF';
}

function updatePills() {
  const on = ytSettings.enabled;
  masterEl.checked = on;
  renderPill(pillShorts, on && ytSettings.blockShorts, on);
  renderPill(pillReels, on && ytSettings.blockReels, on);
  renderPill(pillHome, on && ytSettings.blockHomeFeed, on);
  renderPill(pillLi, on && liSettings.blockFeedPosts, on);
}

function updateAll() {
  updatePills();
  updateHero();
}

function renderAiUsage(rawUsage) {
  const usage = rawUsage || {};
  const sessionCap = Number(usage.sessionCap) || 0.25;
  const dayCap = Number(usage.dayCap) || 1;
  const sessionSpent = Number(usage.sessionSpent) || 0;
  const daySpent = Number(usage.daySpent) || 0;

  openRouterModel.textContent = usage.lastModel || 'Not used yet';
  openRouterSessionSpend.textContent = `${fmtUsd(sessionSpent)} / ${fmtUsd(sessionCap)}`;
  openRouterDaySpend.textContent = `${fmtUsd(daySpent)} / ${fmtUsd(dayCap)}`;
  openRouterCallCount.textContent = fmt(usage.callsToday);

  if (aiReady && (sessionSpent >= sessionCap || daySpent >= dayCap)) {
    setStatus(`AI spend cap reached (${fmtUsd(sessionCap)} per session, ${fmtUsd(dayCap)} per day).`, 'error');
  }
}

async function refreshAiState(message) {
  const [{ openrouterApiKey }, granted] = await Promise.all([
    chrome.storage.local.get('openrouterApiKey'),
    chrome.permissions.contains(ALL_SITES),
  ]);
  const hasKey = typeof openrouterApiKey === 'string' && openrouterApiKey.length > 0;
  aiReady = hasKey && granted;

  openRouterBadge.textContent = aiReady ? 'Ready' : hasKey ? 'Needs Access' : 'Optional';
  openRouterBadge.classList.toggle('ready', aiReady);
  openRouterInput.value = '';

  if (message) return;
  if (aiReady) setStatus('Key stored locally (never shared with web pages). Used only for pages Gmail opens.', 'ready');
  else if (hasKey) setStatus('Key saved, but site access was not granted. Save the key again to grant access.', 'error');
  else setStatus('Only needed for pages outside Gmail.');
}

// ── Persistence ─────────────────────────────────────────────────────────────

function saveYT() {
  chrome.storage.sync.set({ settings: ytSettings });
}

function saveLI() {
  chrome.storage.sync.set({ liSettings });
}

async function loadStats() {
  const result = await chrome.storage.local.get(['counts', 'igCounts', 'liCounts', 'timebackResults', 'timebackAiUsage']);
  const yt = result.counts || {};
  shortsCount.textContent = fmt(yt.shorts);
  videosCount.textContent = fmt(yt.videos);
  reelsCount.textContent = fmt(result.igCounts?.reels);
  liCount.textContent = fmt(result.liCounts?.posts);

  if (result.timebackResults) {
    gmailResult = result.timebackResults;
    unsubCount.textContent = fmt(gmailResult.completed);
    if (gmailResult.hrsPerYear > 0) {
      const weekly = formatHoursForDisplay(gmailResult.hrsPerYear / 52);
      gmailTime.textContent = `~${weekly.value}${weekly.unit === 'days' ? 'd' : 'h'}`;
    }
    updateHero();
  }
  renderAiUsage(result.timebackAiUsage);
}

// ── Init ────────────────────────────────────────────────────────────────────

chrome.storage.sync.get(['settings', 'liSettings']).then(async (result) => {
  const s = result.settings || {};
  const l = result.liSettings || {};
  ytSettings = {
    enabled: boolOr(s.enabled, true),
    blockShorts: boolOr(s.blockShorts, true),
    blockReels: boolOr(s.blockReels, true),
    blockHomeFeed: boolOr(s.blockHomeFeed, true),
  };
  liSettings = { enabled: ytSettings.enabled, blockFeedPosts: boolOr(l.blockFeedPosts, true) };
  updateAll();
  await refreshAiState();
  await loadStats();
});

setInterval(() => { loadStats().catch(() => {}); }, 1200);

// ── Events ──────────────────────────────────────────────────────────────────

masterEl.addEventListener('change', () => {
  ytSettings.enabled = masterEl.checked;
  liSettings.enabled = masterEl.checked;
  updateAll();
  saveYT();
  saveLI();
});

for (const [pill, key] of [[pillShorts, 'blockShorts'], [pillReels, 'blockReels'], [pillHome, 'blockHomeFeed']]) {
  pill.addEventListener('click', () => {
    if (!ytSettings.enabled) return;
    ytSettings[key] = !ytSettings[key];
    updateAll();
    saveYT();
  });
}

pillLi.addEventListener('click', () => {
  if (!ytSettings.enabled) return;
  liSettings.blockFeedPosts = !liSettings.blockFeedPosts;
  updateAll();
  saveLI();
});

pillGmail.addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'openGmailSub' }).catch(() => {});
});

let isPaused = false;
gmailPauseBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: isPaused ? 'resumeGmail' : 'pauseGmail' }).catch(() => {});
});

gmailFocusBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'focusGmailTab' }).catch(() => {});
});

async function pollGmailStatus() {
  let resp;
  try {
    resp = await chrome.runtime.sendMessage({ action: 'getGmailTab' });
  } catch (_) {
    resp = null;
  }
  const s = resp?.status;
  const visible = Boolean(resp?.tabId != null && s && (s.processing || s.paused || s.currentName || s.aiNeedsKey));
  gmailActiveBar.hidden = !visible;
  if (!visible) {
    isPaused = false;
    return;
  }

  isPaused = Boolean(s.paused);
  gmailActiveBar.classList.toggle('paused', isPaused);
  gmailPauseLabel.textContent = isPaused ? 'Resume' : 'Pause';
  gmailPauseIcon.hidden = isPaused;
  gmailPlayIcon.hidden = !isPaused;

  const title = resp.title || 'Gmail';
  const shortTitle = title.length > 20 ? `${title.slice(0, 20)}…` : title;
  if (s.current != null && s.total) {
    gmailActiveText.textContent = `${isPaused ? 'Paused' : 'Running'}: ${s.current}/${s.total} — ${s.currentName || ''}`;
  } else if (s.currentName) {
    gmailActiveText.textContent = s.currentName;
  } else if (s.aiNeedsKey) {
    gmailActiveText.textContent = 'Waiting for OpenRouter key for off-site unsubscribe';
  } else {
    gmailActiveText.textContent = isPaused ? `Paused on "${shortTitle}"` : `Running on "${shortTitle}"`;
  }
}

setInterval(pollGmailStatus, 800);
pollGmailStatus();

openRouterSaveBtn.addEventListener('click', async () => {
  const key = openRouterInput.value.trim();
  if (!KEY_PATTERN.test(key)) {
    setStatus('Paste a valid OpenRouter API key (it usually starts with "sk-or-").', 'error');
    return;
  }

  // Ask for site access first, while this click still counts as a user gesture.
  let granted = false;
  try {
    granted = await chrome.permissions.request(ALL_SITES);
  } catch (_) {
    granted = false;
  }
  if (!granted) {
    setStatus('Site access is required to finish unsubscribes on other websites. Key not saved.', 'error');
    return;
  }

  try {
    // Make sure web pages can never read the key before storing it.
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  } catch (_) {
    setStatus('This version of Chrome cannot store the key securely. Update Chrome and try again.', 'error');
    return;
  }

  await chrome.storage.local.set({ openrouterApiKey: key });
  openRouterInput.value = '';
  setStatus('OpenRouter key saved locally.', 'ready');
  await refreshAiState('saved');
});

openRouterClearBtn.addEventListener('click', async () => {
  await chrome.storage.local.remove('openrouterApiKey');
  try {
    await chrome.permissions.remove(ALL_SITES);
  } catch (_) { /* already removed */ }
  openRouterInput.value = '';
  setStatus('OpenRouter key and site access removed.');
  await refreshAiState('cleared');
});

resetBtn.addEventListener('click', async () => {
  await chrome.storage.local.set({ counts: { shorts: 0, videos: 0 }, igCounts: { reels: 0 }, liCounts: { posts: 0 } });
  await loadStats();
});
