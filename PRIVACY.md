# Privacy

TimeBack runs entirely in your browser. There is no TimeBack account, server,
analytics, or bundled API key, and TimeBack never sells or shares data.

## Safari version (iPhone, iPad, Mac)

The Safari extension collects no data and makes no network requests.

- It runs only on `www.youtube.com`, `m.youtube.com`, and `www.instagram.com`.
- It stores two on/off settings and two counters ("Shorts blocked", "Reels
  blocked") in Safari's extension storage on your device.
- Deleting the app removes them.

## Chrome version

### Data stored by the extension

- Blocker settings (YouTube Shorts, Instagram Reels, YouTube Home, LinkedIn
  feed) are stored with `chrome.storage.sync`. If you use Chrome Sync, Chrome
  syncs them across your browsers.
- Blocked-item counters, Gmail unsubscribe results, OpenRouter usage totals, and
  an optional OpenRouter API key are stored with `chrome.storage.local` on your
  device. Web pages cannot read this storage.
- The optional OpenRouter key can be cleared from the popup at any time.
  Clearing it also removes the optional site access described below.

### Network calls

- The YouTube, Instagram, and LinkedIn blockers work locally and send nothing anywhere.
- Gmail unsubscribe automation runs on Gmail's subscriptions page in your own
  Gmail tab.
- **Optional external-page helper.** This only applies if you save your own
  OpenRouter key. If a sender's unsubscribe link opens a page outside Gmail
  during a clean-up you started, TimeBack sends that page's:
  - address, without the query string
  - title
  - visible text, up to 6,000 characters
  - list of clickable buttons

  It sends these to OpenRouter (`openrouter.ai`) using your key, so a model
  (Anthropic Claude Haiku) can choose the unsubscribe confirmation button.

  TimeBack asks OpenRouter to route only to providers that do not retain data.
  Use is capped at $0.25 per clean-up and $1 per day. OpenRouter's own privacy
  policy applies to those requests.

### Permissions

TimeBack has access to YouTube, Instagram, LinkedIn, and Gmail. Access to other
sites is an optional permission. It is requested only when you save an
OpenRouter key, so the helper can complete unsubscribe pages on senders' own
websites. Even then, it runs only in tabs that Gmail's unsubscribe flow opens
while a clean-up is running.

## Contact

Questions: open an issue at https://github.com/ncarmont/TimeBack/issues.
