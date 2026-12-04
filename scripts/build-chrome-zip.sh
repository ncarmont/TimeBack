#!/usr/bin/env bash
# Packages the Chrome extension for the Chrome Web Store: dist/timeback-chrome-<version>.zip
# Only the files the extension runs are included (no tests, docs or marketing).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

node scripts/sync-shared.mjs --check

VERSION="$(node -p "require('./manifest.json').version")"
FILES=(
  manifest.json
  background.js
  popup.html popup.css popup.js
  youtube-shorts.js youtube-home.js instagram-reels.js linkedin.js gmail.js unsubscribe.js
  icons/icon16.png icons/icon48.png icons/icon128.png
)

# Every file named in the manifest must be in the package.
node -e '
  const m = require("./manifest.json");
  const files = new Set(process.argv.slice(1));
  const needed = [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons),
    ...Object.values(m.action.default_icon), ...m.content_scripts.flatMap(c => c.js)];
  const missing = needed.filter(f => !files.has(f));
  if (missing.length) { console.error("missing from package:", missing.join(", ")); process.exit(1); }
' "${FILES[@]}"

mkdir -p dist
OUT="dist/timeback-chrome-$VERSION.zip"
rm -f "$OUT"
zip -X -q "$OUT" "${FILES[@]}"
echo "Built $OUT"
unzip -l "$OUT"
