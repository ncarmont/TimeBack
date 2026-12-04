// background.js — TimeBack for Safari.
// Its only job is to keep the "blocked" counters shown in the popup. Content
// scripts send small, validated count messages; nothing leaves the device.

'use strict';

const api = globalThis.browser ?? globalThis.chrome;

const COUNT_TARGETS = {
  shorts: { key: 'counts', field: 'shorts', hosts: ['www.youtube.com', 'm.youtube.com'] },
  reels: { key: 'igCounts', field: 'reels', hosts: ['www.instagram.com'] },
};

let writeQueue = Promise.resolve();

function senderHost(sender) {
  try {
    return new URL(sender.url || sender.tab?.url || '').hostname;
  } catch (_) {
    return '';
  }
}

api.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== 'timeback:count') return;
  const target = COUNT_TARGETS[message.metric];
  const delta = message.delta;
  if (!target || !Number.isInteger(delta) || delta < 1 || delta > 500) return;
  if (sender.id !== api.runtime.id || !sender.tab) return;
  if (!target.hosts.includes(senderHost(sender))) return;

  writeQueue = writeQueue
    .then(async () => {
      const stored = await api.storage.local.get(target.key);
      const bucket = stored[target.key] && typeof stored[target.key] === 'object' ? stored[target.key] : {};
      const current = Number.isFinite(bucket[target.field]) ? bucket[target.field] : 0;
      await api.storage.local.set({ [target.key]: { ...bucket, [target.field]: current + delta } });
    })
    .catch(() => {});
});
