# Security

Please report security issues through the repository's private vulnerability
reporting channel if one is enabled. If not, open a minimal public issue that
states there is a security concern without posting exploit details or secrets.

## Security Model

TimeBack is built so that a compromised or malicious web page cannot use the
extension against you.

**Least privilege**

- Chrome requests `storage` and `scripting`. It has host access only to YouTube,
  Instagram, LinkedIn, and Gmail.
- Access to other sites (`<all_urls>`) is an optional permission. It is
  requested only when you save an OpenRouter key and removed when you clear it.
- There is no `tabs` permission, no `web_accessible_resources`, and
  `externally_connectable` allows no other extension or website to message
  TimeBack.
- Safari requests `storage` plus YouTube and Instagram, and nothing else.

**Isolated secrets**

- `chrome.storage.local`, which holds the optional OpenRouter key, is restricted
  to trusted extension contexts with `storage.local.setAccessLevel`. Content
  scripts running inside web pages cannot read it.
- The key is used only by the service worker, never by a script inside a web page.

**Validated messages**

- The service worker checks every message's sender:
  - popup-only actions are accepted only from the extension's own pages
  - Gmail actions only from a top-level `mail.google.com` frame
  - counters only from the site they count
  - AI requests only from tabs that Gmail's unsubscribe flow opened during an
    active clean-up
- All values are type-checked and clamped.

**Strict content security policy**

- Extension pages allow only their own scripts, no inline code, no `eval`, and
  no remote code.
- Network access is limited to `https://openrouter.ai` in Chrome and none in Safari.
- The popup and the Gmail overlay are built with DOM APIs; no `innerHTML`.

**Bounded AI use**

- The optional OpenRouter helper uses strict JSON-schema output.
- It is told to treat page text as untrusted (a prompt-injection defence) and
  may only choose a visible, same-tab, non-destructive button.
- It runs with a 20-second timeout, at most 4 steps per page, at most 40 calls
  a day, and spends at most $0.25 per clean-up and $1 per day.
- The OpenRouter request asks providers not to retain data and never includes
  the page's query string.

**Safe navigation**

- Redirects use same-origin paths only and have loop guards.

The test suite (`npm test`) checks these properties in a real browser:

- storage isolation
- forged-message rejection
- the manifest permission set
- the absence of `innerHTML`, `eval`, and remote scripts

## Handling Secrets

Do not commit API keys, exported browser profiles, packed extension keys, Apple
signing certificates or provisioning profiles, or release archives. The project
`.gitignore` excludes common secret and packaged extension file types, and the
generated Xcode project (`safari/xcode/`).

TimeBack does not ship an OpenRouter key. Users who enable off-site unsubscribe
assistance provide their own key, which is stored locally in Chrome extension
storage and can be cleared from the popup.

## Dependencies

The extensions have no runtime dependencies. Playwright is the only development
dependency, pinned to an exact version. Dependabot keeps it and the GitHub
Actions up to date.
