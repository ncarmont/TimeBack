#!/usr/bin/env bash
# Generates the TimeBack Xcode project (iPhone/iPad + Mac apps that contain the
# Safari Web Extension in safari/extension/). Run on a Mac with Xcode 26+.
#
#   safari/build-xcode-project.sh
#
# Optional environment variables:
#   BUNDLE_ID     App bundle identifier you own (default: com.ncarmont.TimeBack).
#                 The extension gets "$BUNDLE_ID.Extension".
#   TEAM_ID       Apple Developer Team ID to pre-fill signing (else pick it in Xcode).
#   BUILD_NUMBER  CFBundleVersion; must increase for every App Store upload (default: 1).
#   IOS_TARGET    Minimum iOS/iPadOS version (default: 16.4).
#   MACOS_TARGET  Minimum macOS version (default: 13.0).
#
# Output: safari/xcode/TimeBack/TimeBack.xcodeproj (git-ignored; safe to regenerate).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SAFARI="$ROOT/safari"
EXTENSION="$SAFARI/extension"
OUT="$SAFARI/xcode"
APP_NAME="TimeBack"
BUNDLE_ID="${BUNDLE_ID:-com.ncarmont.TimeBack}"
TEAM_ID="${TEAM_ID:-}"
BUILD_NUMBER="${BUILD_NUMBER:-1}"
IOS_TARGET="${IOS_TARGET:-16.4}"
MACOS_TARGET="${MACOS_TARGET:-13.0}"

fail() { echo "error: $*" >&2; exit 1; }

[[ "$(uname)" == "Darwin" ]] || fail "this script needs macOS with Xcode installed."
[[ "$BUNDLE_ID" =~ ^[A-Za-z0-9.-]+$ ]] || fail "BUNDLE_ID may only contain letters, digits, dots and hyphens."
[[ -z "$TEAM_ID" || "$TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || fail "TEAM_ID must be your 10-character Apple Team ID."
[[ "$BUILD_NUMBER" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]] || fail "BUILD_NUMBER must look like 1, 2 or 1.0.3."

# The shared blockers must match the Chrome copies in the repository root.
for f in youtube-shorts.js instagram-reels.js; do
  cmp -s "$ROOT/$f" "$EXTENSION/$f" || fail "safari/extension/$f is out of date. Run: node scripts/sync-shared.mjs"
done

# Apple renamed safari-web-extension-converter to safari-web-extension-packager.
if xcrun --find safari-web-extension-packager >/dev/null 2>&1; then
  TOOL="safari-web-extension-packager"
elif xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  TOOL="safari-web-extension-converter"
else
  fail "Xcode's Safari web extension packager was not found. Install Xcode and run: sudo xcode-select -s /Applications/Xcode.app"
fi

echo "Using $(xcodebuild -version | head -1) and $TOOL"
rm -rf "${OUT:?}/$APP_NAME"
mkdir -p "$OUT"

xcrun "$TOOL" "$EXTENSION" \
  --project-location "$OUT" \
  --app-name "$APP_NAME" \
  --bundle-identifier "$BUNDLE_ID" \
  --swift \
  --copy-resources \
  --no-open \
  --no-prompt \
  --force

PBXPROJ="$(find "$OUT" -path "*/$APP_NAME.xcodeproj/project.pbxproj" | head -1)"
[[ -n "$PBXPROJ" && -f "$PBXPROJ" ]] || fail "the packager did not create $APP_NAME.xcodeproj under $OUT"
XCODEPROJ="$(dirname "$PBXPROJ")"
PROJECT_DIR="$(dirname "$XCODEPROJ")"

# ── Bundle IDs, versions, deployment targets, signing team ────────────────────
export BUNDLE_ID TEAM_ID BUILD_NUMBER IOS_TARGET MACOS_TARGET
perl -pi -e '
  $_ = "" if $ENV{TEAM_ID} && /^\s*DEVELOPMENT_TEAM = /;
  if (/PRODUCT_BUNDLE_IDENTIFIER = /) {
    if (/\.Extension"?;/) { s/PRODUCT_BUNDLE_IDENTIFIER = .*;/PRODUCT_BUNDLE_IDENTIFIER = "$ENV{BUNDLE_ID}.Extension";/ }
    else { s/PRODUCT_BUNDLE_IDENTIFIER = .*;/PRODUCT_BUNDLE_IDENTIFIER = "$ENV{BUNDLE_ID}";/ }
    $_ .= "\t\t\t\tDEVELOPMENT_TEAM = $ENV{TEAM_ID};\n" if $ENV{TEAM_ID};
  }
  s/CURRENT_PROJECT_VERSION = [^;]*;/CURRENT_PROJECT_VERSION = $ENV{BUILD_NUMBER};/;
  s/IPHONEOS_DEPLOYMENT_TARGET = [^;]*;/IPHONEOS_DEPLOYMENT_TARGET = $ENV{IOS_TARGET};/;
  s/MACOSX_DEPLOYMENT_TARGET = [^;]*;/MACOSX_DEPLOYMENT_TARGET = $ENV{MACOS_TARGET};/;
' "$PBXPROJ"

# The Mac app asks Safari about the extension by bundle ID.
find "$PROJECT_DIR" -name 'ViewController.swift' -print0 | while IFS= read -r -d '' swift; do
  perl -pi -e 's/let extensionBundleIdentifier = ".*"/let extensionBundleIdentifier = "$ENV{BUNDLE_ID}.Extension"/' "$swift"
  # The help screen is taller than one iPhone screen; let it scroll.
  perl -pi -e 's/scrollView\.isScrollEnabled = false/scrollView.isScrollEnabled = true/' "$swift"
done

# ── Export compliance: no non-exempt encryption (skips the upload questionnaire)
for plist in "$PROJECT_DIR/iOS (App)/Info.plist" "$PROJECT_DIR/macOS (App)/Info.plist"; do
  [[ -f "$plist" ]] || continue
  /usr/libexec/PlistBuddy -c "Set :ITSAppUsesNonExemptEncryption false" "$plist" 2>/dev/null \
    || /usr/libexec/PlistBuddy -c "Add :ITSAppUsesNonExemptEncryption bool false" "$plist"
done

# ── App icon (opaque 1024px iOS icon + macOS sizes) and the in-app help screen ─
ICONSET="$(find "$PROJECT_DIR" -type d -name 'AppIcon.appiconset' | head -1)"
if [[ -n "$ICONSET" ]]; then
  rm -f "$ICONSET"/*.png "$ICONSET/Contents.json"
  cp "$SAFARI/app/AppIcon.appiconset/"* "$ICONSET/"
fi
APP_RESOURCES="$PROJECT_DIR/Shared (App)/Resources"
if [[ -d "$APP_RESOURCES" ]]; then
  cp "$SAFARI/app/Main.html" "$APP_RESOURCES/Base.lproj/Main.html"
  cp "$SAFARI/app/Style.css" "$APP_RESOURCES/Style.css"
  cp "$SAFARI/app/Icon.png" "$APP_RESOURCES/Icon.png"
fi

echo
echo "Generated: $XCODEPROJ"
echo "Bundle IDs: $BUNDLE_ID (app), $BUNDLE_ID.Extension (extension); build $BUILD_NUMBER; iOS $IOS_TARGET+, macOS $MACOS_TARGET+"
xcodebuild -list -project "$XCODEPROJ"
