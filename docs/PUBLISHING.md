# Publishing TimeBack

This guide covers listing TimeBack in two places:

1. **Chrome Web Store**: the full Chrome extension (Shorts, Reels, YouTube Home, LinkedIn feed, Gmail clean-up).
2. **Apple App Store**: the Safari extension for **iPhone, iPad and Mac**. It removes YouTube Shorts and Instagram Reels and nothing else.

Each part works on its own; you can publish one before the other.

---

## Before you start

| You need | Chrome Web Store | App Store (Safari) |
| --- | --- | --- |
| Account | A Google account with **2-Step Verification** on | An **Apple Developer Program** membership (US$99/year) |
| Fee | **US$5**, one time | Included in the membership |
| Computer | Any | A **Mac with Xcode 26** or later (free from the Mac App Store) |
| Privacy policy URL | Yes | Yes |
| Review time | Usually 1–3 days; can be longer | Usually 1–2 days |

For the privacy policy URL, use the policy in this repository:
`https://github.com/ncarmont/TimeBack/blob/main/PRIVACY.md` (after this branch is merged to `main`; until then, use the branch URL).
If the repository is private, publish the file somewhere public first, for example with GitHub Pages or a Gist. Both stores open the link without signing in.

---

## Part 1: Chrome Web Store

### 1. Build the upload file

```bash
npm ci                     # once: installs the test tools
npm test                   # optional: runs the browser tests
npm run package:chrome     # creates dist/timeback-chrome-<version>.zip
```

The zip contains only the files the extension runs. CI also builds it: on GitHub, open **Actions → CI → latest run → Artifacts → `timeback-chrome-web-store-zip`**.

For every later update, raise `"version"` in `manifest.json` (for example `2.1.0` → `2.1.1`), rebuild, and upload the new zip.

### 2. Create your developer account (once)

1. Go to <https://chrome.google.com/webstore/devconsole> and sign in.
2. Accept the developer agreement and pay the **US$5** registration fee.
3. Under **Account**, add a contact email and verify it.
4. Answer the **trader / non-trader** question (an EU requirement). If you are publishing a free hobby project, you are normally a non-trader. If you run it as a business, choose trader and fill in the business details.

### 3. Upload

1. In the developer dashboard, click **New item**, then upload `dist/timeback-chrome-<version>.zip`.
   - If TimeBack is already listed, open the item, go to **Package → Upload new package** instead.

### 4. Store listing tab

| Field | Suggested value |
| --- | --- |
| Title | TimeBack (taken from the manifest) |
| Summary | Reclaim your time: block YouTube Shorts, Instagram Reels, feeds, and newsletter clutter. (taken from the manifest) |
| Description | See the suggested text below |
| Category | **Productivity** (Workflow & Planning, if asked for a sub-category) |
| Language | English |
| Store icon | `icons/icon128.png` (128×128) |
| Screenshots | 1–5 images, **1280×800** (or 640×400), PNG or JPEG |
| Small promo tile | **440×280** PNG or JPEG |
| Official URL / homepage | `https://github.com/ncarmont/TimeBack` |
| Support URL | `https://github.com/ncarmont/TimeBack/issues` |

Suggested description:

> TimeBack removes the parts of the web built to keep you scrolling, without blocking whole sites.
>
> • YouTube Shorts: removes Shorts shelves, Shorts in search, the Shorts tab, and opens Shorts links in the normal player. Regular videos are untouched.
> • Instagram Reels: removes the Reels tab, reels in the feed, Explore and profiles. Photos, carousels, stories and messages stay.
> • YouTube Home feed and LinkedIn feed: optional, one tap each.
> • Gmail: opens your subscriptions page and unsubscribes from newsletters one by one, with pause and resume.
>
> Private by design: no account, no tracking, no TimeBack server. Settings and counters stay in your browser. An optional helper for external unsubscribe pages uses your own OpenRouter key, has hard spending caps, and asks for extra access only when you turn it on.

Screenshots: load the extension unpacked (`chrome://extensions` → Developer mode → Load unpacked), set the browser window to 1280×800, and capture the popup, a YouTube search with no Shorts, the Instagram feed without Reels, and the Gmail clean-up overlay. The images in `public/product-hunt/` are 1270×760; resize or re-export them to 1280×800 if you want to reuse them.

### 5. Privacy practices tab

**Single purpose:**

> TimeBack helps people reclaim time lost to attention-draining parts of websites. It hides short-form video and feeds (YouTube Shorts, Instagram Reels, the YouTube Home feed and the LinkedIn feed) and unsubscribes from newsletters in Gmail.

**Permission justifications:**

| Permission | Justification to paste |
| --- | --- |
| `storage` | Saves the user's blocker settings, local counters, unsubscribe results and, if the user adds one, their own OpenRouter API key. Nothing is sent to a TimeBack server. |
| `scripting` | Injects the unsubscribe helper only into pages that Gmail's unsubscribe flow opens, only while a clean-up is running, and only after the user grants optional site access. |
| Host permission `youtube.com`, `m.youtube.com` | Hides YouTube Shorts and, if enabled, the YouTube Home feed. |
| Host permission `instagram.com` | Hides Instagram Reels. |
| Host permission `linkedin.com` | Hides LinkedIn feed posts when the user enables it. |
| Host permission `mail.google.com` | Runs the Gmail subscriptions clean-up the user starts from the popup. |
| Optional host permission `<all_urls>` | Requested only when the user saves an OpenRouter key, so the helper can finish unsubscribe pages that senders host on their own websites. It is not granted at install time, and the user can remove it from the popup. |

**Remote code:** choose **No, I am not using remote code**. The OpenRouter reply is a JSON choice of which button to press, not code.

**Data usage:**

- Tick **Website content** only. Reason: when the optional unsubscribe helper is on, the text of an external unsubscribe page is sent to OpenRouter with the user's own key. Nothing else leaves the browser.
- Tick all three certifications: data is not sold, not used for unrelated purposes, and not used for creditworthiness or lending.
- **Privacy policy URL:** the PRIVACY.md link from "Before you start".

### 6. Distribution and submit

1. **Distribution:** Public, all regions (or Unlisted to test with a link first).
2. Click **Submit for review**. You can choose to publish automatically once it is approved.
3. Common rejection reasons and how TimeBack avoids them:
   - Broad host permissions: `<all_urls>` is optional, not requested at install.
   - Missing justifications: every permission is listed above.
   - Description doesn't match the features: keep the description above in step with what the popup actually does.

---

## Part 2: App Store (Safari on iPhone, iPad and Mac)

The Safari version lives in `safari/extension/`. Apple only distributes Safari extensions inside an app, so the build script wraps it in a small app. The app opens a help screen that explains how to switch the extension on.

### 1. Generate the Xcode project (on your Mac)

```bash
git clone https://github.com/ncarmont/TimeBack.git
cd TimeBack
git checkout claude/bold-knuth-r92xa9        # or main, once merged
BUNDLE_ID=com.yourname.TimeBack TEAM_ID=ABCDE12345 safari/build-xcode-project.sh
open safari/xcode/TimeBack/TimeBack.xcodeproj
```

- `BUNDLE_ID` must be unique and yours, for example `com.ncarmont.TimeBack`. The extension automatically gets `BUNDLE_ID.Extension`.
- `TEAM_ID` is the 10-character ID at <https://developer.apple.com/account> under **Membership details**. You can leave it out and choose the team in Xcode instead.
- For each new upload, run the script again with `BUILD_NUMBER=2`, `3`, and so on, or raise the build number in Xcode.

The project has two app targets, **TimeBack (iOS)** for iPhone and iPad, and **TimeBack (macOS)**, each with its extension. Both apps use the same bundle ID, so one App Store listing covers iPhone, iPad and Mac (Universal Purchase).

### 2. Signing

In Xcode, select the project. For **each of the four targets** (iOS app, iOS extension, macOS app, macOS extension), open **Signing & Capabilities**, tick **Automatically manage signing**, and choose your team. Xcode registers the bundle IDs for you.

### 3. Test before uploading

- **iPhone simulator:** choose the **TimeBack (iOS)** scheme and an iPhone simulator, then press **Run**. In the simulator, open **Settings → Apps → Safari → Extensions → TimeBack**, switch it on, and allow it on youtube.com and instagram.com. Then open m.youtube.com in Safari.
- **Your own iPhone:** connect it, choose it as the run destination, and press **Run**. If asked, turn on **Developer Mode** on the phone (Settings → Privacy & Security).
- **Mac:** choose **TimeBack (macOS)** and press **Run**, then enable the extension in **Safari → Settings → Extensions**.

### 4. Create the App Store Connect record

1. Go to <https://appstoreconnect.apple.com> → **Apps** → **+** → **New App**.
2. Tick **iOS** and **macOS**.
3. **Name:** for example *TimeBack: Focus Blocker*. Apple rejects app names that use other companies' trademarks, so keep "YouTube" and "Instagram" out of the name and subtitle. You can mention them in the description to say where it works.
4. **Primary language:** English. **Bundle ID:** the one you chose. **SKU:** `timeback-safari`. **User access:** Full access.

### 5. Upload the builds

1. In Xcode, choose the **TimeBack (iOS)** scheme with **Any iOS Device (arm64)** as destination.
2. **Product → Archive**. When the Organizer opens, choose **Distribute App → App Store Connect → Upload**.
3. Repeat with the **TimeBack (macOS)** scheme, choosing **Any Mac** as destination.
4. Wait about 10–30 minutes for processing. Export compliance is answered automatically: the build script sets `ITSAppUsesNonExemptEncryption = NO`, because the app uses no encryption of its own.
5. Optional: add yourself in **TestFlight** and install the build on your phone before you submit.

### 6. Fill in the listing

**For the iOS version:**

| Field | Suggested value |
| --- | --- |
| Subtitle | Hide short-video feeds in Safari |
| Category | Productivity (secondary: Utilities) |
| Price | Free |
| Privacy policy URL | The PRIVACY.md link |
| Support URL | `https://github.com/ncarmont/TimeBack/issues` |
| Keywords | focus,shorts,reels,blocker,safari,extension,distraction,screen time,productivity |
| Age rating | Answer "None" to every question in the questionnaire; the result is the lowest rating |
| Copyright | 2026 Your Name |

Suggested description:

> TimeBack is a Safari extension that removes short-form video so you can use YouTube and Instagram without the endless swipe.
>
> • YouTube: Shorts shelves, Shorts in search and the Shorts tab disappear, and any Shorts link opens in the normal video player. Regular videos, search, subscriptions and playlists work as usual.
> • Instagram: the Reels tab, reels in your feed, Explore and profiles are removed, and the Reels viewer can't open. Photos, carousels, stories and messages stay.
>
> It works in Safari on iPhone, iPad and Mac. To switch it on, open the TimeBack app and follow the steps, or go to Settings › Apps › Safari › Extensions.
>
> Private: TimeBack collects nothing, has no account, and makes no network requests. It runs only on youtube.com and instagram.com.
>
> Note: Safari extensions work in Safari only, not in the YouTube or Instagram apps.

**Screenshots** (PNG or JPEG, no transparency):

| Device | Size (portrait) | How to capture |
| --- | --- | --- |
| iPhone 6.9″ (required) | **1320×2868** (1290×2796 is also accepted) | iPhone 17 Pro Max (or 16 Pro Max) simulator, then **File → Save Screen** (⌘S) |
| iPad 13″ (required because the app runs on iPad) | **2064×2752** | iPad Pro 13-inch simulator, ⌘S |
| Mac | **2880×1800** (or 2560×1600, 1440×900, 1280×800) | Screenshot of Safari on your Mac |

Show the help screen in the app, the TimeBack popup with its two switches, YouTube search without Shorts, and the Instagram feed without Reels.

**App Privacy** (in the sidebar): click **Get Started**, then choose **No, we do not collect data from this app**. TimeBack has no network access at all.

**App Review information:**

- Sign-in: not required.
- Notes (paste this):
  > TimeBack is a Safari Web Extension. To test it: open the app to see the setup steps, then go to Settings › Apps › Safari › Extensions › TimeBack, switch it on and allow it on youtube.com and instagram.com. In Safari, visit https://m.youtube.com and search for anything. Shorts shelves and Shorts results are removed, while regular videos remain. Opening https://m.youtube.com/shorts/<any id> opens the same video in the normal player. On instagram.com, the Reels tab and feed reels are removed. The extension requests access only to youtube.com and instagram.com, makes no network requests and stores only two on/off settings and local counters.

**For the macOS version:** reuse the same text. Upload the Mac screenshots and choose the macOS build.

### 7. Submit

Under each platform, select the build, then click **Add for Review → Submit to App Review**.

What the reviewers check for Safari extensions (guidelines 4.4 and 4.4.2), and how TimeBack covers it:

- The app must do something itself: it has a help screen with setup steps.
- The extension may only ask for the sites it needs: it asks for youtube.com and instagram.com only.
- It must not interfere with Safari's own UI: it doesn't.
- The description must match what the app does.

### 8. How people use it on iPhone

1. Install **TimeBack** from the App Store and open it once.
2. Open **Settings → Apps → Safari → Extensions → TimeBack**. Turn it on, then set **youtube.com** and **instagram.com** to **Allow**.
   - Or, in Safari: tap the page menu in the address bar, then **Manage Extensions**, then **TimeBack**.
3. Visit youtube.com or instagram.com in Safari. Shorts and Reels are gone.

The extension can't change the YouTube or Instagram apps. For full coverage on your phone, delete those apps and use the websites in Safari, or limit the apps with Screen Time.

### Free options for personal use (no App Store)

- **Your own iPhone without the US$99 membership:** sign in to Xcode with a free Apple ID (Personal Team) and press **Run** with your phone selected. The app works for **7 days**, then you need to run it from Xcode again.
- **Your own Mac:** in Safari, open **Settings → Advanced** and tick **Show features for web developers**. Then go to **Developer → Allow unsigned extensions** and run the macOS app from Xcode. Safari resets this setting each time it quits.

---

## Quick checklist

- [ ] Chrome: `npm run package:chrome` → upload the zip → listing, privacy tab, justifications → submit
- [ ] Apple: run `safari/build-xcode-project.sh` on a Mac → signing → archive and upload iOS and macOS → App Store Connect listing, screenshots, "Data Not Collected" → submit
- [ ] Put the PRIVACY.md link in both listings
- [ ] For every update: raise the version (`manifest.json` for Chrome; `BUILD_NUMBER` and version for Apple)
