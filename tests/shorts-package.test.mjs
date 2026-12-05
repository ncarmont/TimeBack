import assert from 'node:assert/strict';
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../shorts-only/', import.meta.url));
const manifest = () => readFile(resolve(root, 'manifest.json'), 'utf8').then(JSON.parse);
const allowedHosts = ['m.youtube.com', 'www.youtube.com', 'youtube.com'];
function checkScope(pattern) {
  assert.match(pattern, /^https:\/\/[a-z.]+\/\*$/);
  assert.ok(allowedHosts.includes(new URL(pattern).hostname), `Unexpected origin: ${pattern}`);
}

test('standalone extension is limited to desktop/mobile YouTube without broad permissions', async () => {
  const m = await manifest();
  assert.ok([2, 3].includes(m.manifest_version));
  const scripts = m.content_scripts ?? [];
  assert.ok(scripts.length > 0);
  const hosts = new Set();
  for (const entry of scripts) {
    assert.ok(!entry.all_frames && !entry.match_about_blank && !entry.match_origin_as_fallback);
    for (const pattern of entry.matches) {
      checkScope(pattern);
      hosts.add(new URL(pattern).hostname);
    }
  }
  for (const host of ['www.youtube.com', 'm.youtube.com']) assert.ok(hosts.has(host), host);
  for (const pattern of m.host_permissions ?? []) checkScope(pattern);
  assert.deepEqual(m.permissions ?? [], []);
  assert.deepEqual(m.optional_permissions ?? [], []);
  assert.deepEqual(m.optional_host_permissions ?? [], []);
  for (const field of ['background', 'externally_connectable', 'oauth2', 'devtools_page', 'update_url']) {
    assert.equal(m[field], undefined, field);
  }
});

test('standalone manifest points to local package files and has no remote executable content', async () => {
  const m = await manifest();
  const files = [...Object.values(m.icons ?? {}), ...m.content_scripts.flatMap(entry => [...entry.js ?? [], ...entry.css ?? []])];
  assert.ok(m.content_scripts.some(entry => entry.js?.length));
  const rootReal = await realpath(root);
  for (const file of files) {
    assert.equal(typeof file, 'string');
    const path = await realpath(resolve(root, file));
    const local = relative(rootReal, path);
    assert.ok(local && !isAbsolute(local) && local !== '..' && !local.startsWith('..' + sep), file);
    assert.ok((await stat(path)).isFile());
  }
  const js = await Promise.all(m.content_scripts.flatMap(entry => entry.js ?? []).map(file => readFile(resolve(root, file), 'utf8')));
  for (const source of js) {
    assert.doesNotMatch(source, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|eval|importScripts)\s*\(/,
      'Standalone filtering must not require outbound requests or remote code');
  }
});
