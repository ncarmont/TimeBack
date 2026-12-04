# TimeBack for Safari (iPhone, iPad, Mac)

A Safari Web Extension that removes **YouTube Shorts** and **Instagram Reels** and nothing else. Regular YouTube videos, Instagram photos, carousels, stories and messages are untouched.

## What it removes

**YouTube** (www.youtube.com and the mobile site m.youtube.com):

- Shorts shelves on Home, Subscriptions, search results and watch pages
- Individual Shorts in search results and grids
- The Shorts tab in the sidebar, mini sidebar and mobile bottom bar, and the "Shorts" filter chips
- Channel Shorts tabs, which open the channel's Videos tab instead
- `/shorts/<id>` links, which open the same video in the normal player. If YouTube forces a video back into the Shorts player, TimeBack leaves for the home page instead of looping.

**Instagram** (www.instagram.com):

- The Reels tab in the sidebar and the mobile bottom bar
- Reels in the home feed, which are collapsed and paused
- Reel tiles on Explore and profile grids, and the profile Reels tab
- The Reels viewer: `/reels/` goes home and `/reel/<code>/` opens as a normal post

## Privacy and permissions

- Host access: `www.youtube.com`, `m.youtube.com` and `www.instagram.com` only.
- API permission: `storage` only, for two on/off switches and local counters.
- Network: none. The CSP sets `connect-src 'none'`, and there is no analytics and no remote code.

## Files

```text
extension/                 The web extension (Manifest V3)
  manifest.json
  background.js            Counts blocked items, validates senders
  popup.html/.css/.js      Two switches + counters
  youtube-shorts.js        Shared with Chrome (identical copy)
  instagram-reels.js       Shared with Chrome (identical copy)
  icons/
app/                       Wrapper-app resources copied into the Xcode project
  AppIcon.appiconset/      Opaque 1024px iOS icon + macOS sizes
  Main.html, Style.css     Help screen shown when the app opens
build-xcode-project.sh     Generates the Xcode project (macOS + Xcode 26+)
```

The two blockers are written once in the repository root and copied here. After you edit them, run `npm run sync`. CI fails if the copies drift.

## Build

On a Mac with Xcode 26 or later:

```bash
BUNDLE_ID=com.yourname.TimeBack TEAM_ID=ABCDE12345 safari/build-xcode-project.sh
open safari/xcode/TimeBack/TimeBack.xcodeproj
```

The script runs Apple's `safari-web-extension-packager` (or the older `safari-web-extension-converter`) and then:

- sets the bundle IDs, team, build number and deployment targets (iOS 16.4+, macOS 13+)
- installs the app icon and help screen
- declares no non-exempt encryption

The generated project in `safari/xcode/` is git-ignored and can be regenerated at any time.

CI builds both apps unsigned on every push (the `safari` job in `.github/workflows/ci.yml`).

## Test

`npm test` runs the same extension in Chromium with an iPhone 15 Pro profile against offline copies of the YouTube and Instagram pages. On real devices, test in the Simulator or on a phone as described in [docs/PUBLISHING.md](../docs/PUBLISHING.md).

## Publish

See [docs/PUBLISHING.md](../docs/PUBLISHING.md), part 2.
