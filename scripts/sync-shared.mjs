#!/usr/bin/env node
// Copies the blockers shared by the Chrome and Safari extensions from the
// repository root into safari/extension/. Run after editing either file.
//   node scripts/sync-shared.mjs          copy root → safari/extension
//   node scripts/sync-shared.mjs --check  exit 1 if the copies differ (CI)

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHARED = ['youtube-shorts.js', 'instagram-reels.js'];
const check = process.argv.includes('--check');
let stale = 0;

for (const name of SHARED) {
  const source = readFileSync(join(root, name));
  const targetPath = join(root, 'safari', 'extension', name);
  let target = null;
  try { target = readFileSync(targetPath); } catch { /* missing */ }
  if (target && source.equals(target)) continue;
  if (check) {
    console.error(`safari/extension/${name} differs from ${name}. Run: node scripts/sync-shared.mjs`);
    stale++;
  } else {
    writeFileSync(targetPath, source);
    console.log(`Updated safari/extension/${name}`);
  }
}

if (stale) process.exit(1);
if (check) console.log('Shared blockers are in sync.');
