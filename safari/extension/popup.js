// popup.js — TimeBack for Safari. Two switches and two counters.
// Content scripts react to setting changes through storage.onChanged.

'use strict';

const api = globalThis.browser ?? globalThis.chrome;
// Safari's storage.sync behaves like local storage; the content scripts use the
// same area-selection rule, so both sides always read and write the same place.
const settingsArea = api.storage.sync ?? api.storage.local;

const shortsToggle = document.getElementById('toggle-shorts');
const reelsToggle = document.getElementById('toggle-reels');
const shortsCount = document.getElementById('shorts-count');
const reelsCount = document.getElementById('reels-count');
const resetButton = document.getElementById('reset');

let settings = { enabled: true, blockShorts: true, blockReels: true };

function fmt(n) {
  const value = Number(n) || 0;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

async function loadSettings() {
  const { settings: stored } = await settingsArea.get('settings');
  const s = stored && typeof stored === 'object' ? stored : {};
  settings = {
    ...s,
    enabled: true,
    blockShorts: s.blockShorts !== false,
    blockReels: s.blockReels !== false,
  };
  shortsToggle.checked = settings.blockShorts;
  reelsToggle.checked = settings.blockReels;
}

async function saveSettings() {
  settings = { ...settings, enabled: true, blockShorts: shortsToggle.checked, blockReels: reelsToggle.checked };
  await settingsArea.set({ settings });
}

async function loadCounts() {
  const { counts, igCounts } = await api.storage.local.get(['counts', 'igCounts']);
  shortsCount.textContent = fmt(counts?.shorts);
  reelsCount.textContent = fmt(igCounts?.reels);
}

shortsToggle.addEventListener('change', saveSettings);
reelsToggle.addEventListener('change', saveSettings);
resetButton.addEventListener('click', async () => {
  await api.storage.local.set({ counts: { shorts: 0 }, igCounts: { reels: 0 } });
  await loadCounts();
});

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.counts || changes.igCounts)) loadCounts();
});

loadSettings().catch(() => {});
loadCounts().catch(() => {});
