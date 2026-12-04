<p align="center">
  <img src="icons/icon128.png" alt="TimeBack logo" width="96" height="96">
</p>

# TimeBack

Block Shorts, Reels, feeds, and newsletter clutter in Chrome and Safari.

TimeBack is an open-source browser extension for reclaiming attention from the
small loops that quietly drain the day: YouTube Shorts, Instagram Reels, YouTube
Home, LinkedIn feed posts, and Gmail subscriptions.

- **Chrome**: the full toolkit (Shorts, Reels, YouTube Home, LinkedIn feed, Gmail clean-up).
- **Safari on iPhone, iPad and Mac**: a focused version that removes YouTube
  Shorts and Instagram Reels, and nothing else. See [safari/README.md](safari/README.md).

![TimeBack Product Hunt hero](public/product-hunt/gallery-01-hero.png)

## Why It Exists

Most focus tools ask you to block whole sites. TimeBack is narrower: it removes
the distracting surfaces while leaving the useful parts of the web available.
Search YouTube without the Home feed, use LinkedIn without the feed, and clean
Gmail subscriptions without clicking every sender by hand.

## Features

- Removes YouTube Shorts on desktop and mobile YouTube: shelves, search
  results, grids, the Shorts tab and chips, and channel Shorts tabs. A `/shorts/`
  link opens the same video in the normal player. Regular videos are never hidden.
- Removes Instagram Reels: the Reels tab, reels in the feed, Explore and profile
  reels, and the swipe viewer. Photos, carousels, stories, and DMs stay.
- Optionally hides the YouTube Home recommendation feed.
- Hides LinkedIn feed posts while leaving the rest of LinkedIn available.
- Opens Gmail's subscriptions page and unsubscribes from visible subscription
  rows in sequence.
- Includes pause and resume controls for Gmail cleanup.
- Optionally uses your own OpenRouter API key for external unsubscribe pages.
- Shows local counters and estimated time saved.

## Preview

| Choose the blockers | Clean Gmail faster |
| --- | --- |
| ![TimeBack blocker controls](public/product-hunt/gallery-03-ask.png) | ![TimeBack Gmail cleanup](public/product-hunt/gallery-06-action.png) |

| Runs in Chrome | Clear trust model |
| --- | --- |
| ![TimeBack Chrome mechanism](public/product-hunt/gallery-04-proof.png) | ![TimeBack trust facts](public/product-hunt/gallery-07-trust.png) |

## Install Locally

**Chrome** (version 140 or newer):

1. Clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on `Developer mode`.
4. Click `Load unpacked`.
5. Select this `TimeBack` folder.
6. Pin the extension and open the popup.

The extension itself needs no build step or backend. Node.js is only used for
tests and packaging.

**Safari** (iPhone, iPad, Mac): run `safari/build-xcode-project.sh` on a Mac with
Xcode 26+, then run the app from Xcode. See [safari/README.md](safari/README.md).

**Publishing** to the Chrome Web Store and the App Store is covered step by step
in [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Usage

Use the master toggle to turn all focus blockers on or off. Each pill controls
one surface: YouTube Shorts, Instagram Reels, YouTube Home, or LinkedIn Feed.
Changes apply to open tabs immediately.

Click `Unsubscribe All` to open Gmail's subscriptions page. TimeBack waits for
Gmail to load the subscription table, then clicks each unsubscribe action one at
a time. The Gmail overlay and extension popup both expose pause and resume.

The OpenRouter field is optional. It is only needed when a sender opens an
external unsubscribe page outside Gmail and you want TimeBack to ask a model
which safe confirmation action to click. Saving a key asks Chrome for optional
access to other sites; clearing the key removes that access again.

## Privacy And Trust

TimeBack does not include a TimeBack server or bundled API key.

- Focus settings are stored in `chrome.storage.sync`.
- Counters, Gmail unsubscribe results, AI usage totals, and the optional
  OpenRouter key are stored in `chrome.storage.local`, which is locked so that
  scripts running inside web pages cannot read it.
- YouTube, Instagram, and LinkedIn blocking is done with local CSS rules and DOM checks.
- Gmail cleanup runs in the Gmail tab.
- Optional off-site unsubscribe assistance sends the external page URL (without
  its query string), title, visible text, and clickable action candidates to
  OpenRouter using your key. It is capped at $0.25 per clean-up and $1 per day.
- The Safari version makes no network requests at all.

See [PRIVACY.md](PRIVACY.md) for the full data-handling summary and
[SECURITY.md](SECURITY.md) for reporting guidance.

## Permissions

Chrome:

| Permission | Why TimeBack Uses It |
| --- | --- |
| `storage` | Saves blocker settings, counters, unsubscribe results, optional OpenRouter key, and AI usage caps. |
| `scripting` | Injects the unsubscribe helper into pages opened by Gmail's unsubscribe flow, only during a clean-up and only with the optional permission below. |
| `https://www.youtube.com/*`, `https://m.youtube.com/*` | Hides Shorts and, if enabled, Home recommendations on YouTube. |
| `https://www.instagram.com/*` | Hides Instagram Reels. |
| `https://www.linkedin.com/*` | Hides LinkedIn feed posts. |
| `https://mail.google.com/*` | Runs Gmail subscription cleanup. |
| `<all_urls>` (optional) | Not granted at install. Requested only when you save an OpenRouter key, so the helper can finish unsubscribe pages on senders' own sites. Removed when you clear the key. |

There is no `tabs` permission, no web-accessible resource, and no remote code.
The popup runs under a strict content security policy that only allows
connections to `https://openrouter.ai`.

Safari: `storage`, plus access to `www.youtube.com`, `m.youtube.com`, and
`www.instagram.com` only.

## Product Hunt Assets

Launch copy, gallery planning, source HTML, and PNG exports are included so the
launch can be reproduced from the repository.

| Asset | Path |
| --- | --- |
| Launch kit copy | `marketing/product-hunt/product-hunt-launch-kit.md` |
| Gallery plan | `marketing/product-hunt/gallery-plan.md` |
| Render source | `marketing/product-hunt/slides.html` |
| Export script | `marketing/product-hunt/export-product-hunt-media.sh` |
| Gallery PNGs | `public/product-hunt/gallery-01-hero.png` through `gallery-08-outcomes.png` |
| Thumbnail | `public/product-hunt/thumbnail.png` |

Regenerate the Product Hunt images with:

```bash
bash marketing/product-hunt/export-product-hunt-media.sh
```

The gallery exports are `1270 x 760` PNGs and the thumbnail is a square
`240 x 240` PNG.

## Project Structure

```text
manifest.json         Chrome extension manifest
background.js         Service worker: validated messages, counters, Gmail/AI coordination
popup.html/.css/.js   Extension popup
youtube-shorts.js     YouTube Shorts blocker (shared with Safari)
instagram-reels.js    Instagram Reels blocker (shared with Safari)
youtube-home.js       YouTube Home feed blocker
linkedin.js           LinkedIn feed blocker
gmail.js              Gmail subscription cleanup automation
unsubscribe.js        Optional off-site unsubscribe assistant (injected on demand)
icons/                Extension icons
safari/               Safari Web Extension + Xcode project generator
scripts/              Sync shared files, build the Chrome Web Store zip
tests/                Playwright tests with offline YouTube/Instagram/Gmail/LinkedIn pages
docs/PUBLISHING.md    Chrome Web Store and App Store listing guide
marketing/            Product Hunt launch kit and export source
public/product-hunt   Exported Product Hunt PNG assets
```

## Tests

```bash
npm ci
npx playwright install chromium
npm test                  # Chrome + Safari extensions against offline pages (desktop + iPhone)
TIMEBACK_LIVE=1 npm run test:live   # optional: checks against the real youtube.com
```

The tests load the real extensions into Chromium and check that:

- every kind of Short and Reel is hidden, and regular videos and posts stay visible
- redirects work and cannot loop
- the toggles apply live
- web pages cannot read the extension's storage
- forged messages are rejected
- the Gmail clean-up completes

CI runs them on every push and also builds the Safari apps for iOS and macOS.

## Pre-Publish Checks

```bash
npm run check             # shared blockers identical in Chrome and Safari
npm test
npm run package:chrome    # dist/timeback-chrome-<version>.zip
git diff --check
```

Run your preferred secret scanner before publishing a release archive.

## License

MIT. See [LICENSE](LICENSE).
