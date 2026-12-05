# TimeBack Shorts in Safari

The same local JavaScript and CSS run in Safari and desktop Chrome. Apple's packager creates the Safari app from the standalone manifest. It copies only the declared files, restricts the extension to three YouTube hosts, and replaces the generated native message handler with an empty response.

On a Mac with Xcode and Python 3, run the following from the repository root. Replace `com.example` with your own organization prefix. Choose a fresh output folder when regenerating after a change.

```sh
python3 safari/package.py ios com.example build/iphone
open 'build/iphone/TimeBack Shorts/TimeBack Shorts.xcodeproj'
```

In Xcode, select your paid Apple Developer team for **TimeBack Shorts** and **TimeBack Shorts Extension**, select your connected iPhone, then press Run. Keep the same team and organization prefix for future updates. Apple signs the host and extension separately. The shorter of their certificate and profile lifetimes determines when to rebuild. A Personal Team installation has a much shorter lifetime.

To verify a Release build before installing it, provide the built app path, its actual identifier, your team ID and the iPhone identifier from Xcode. The command checks both signatures, embedded profiles, the selected device, the signed extension files and remaining lifetime. The minimum accepted lifetime is 30 days. Keep certificates, profiles and device identifiers on your Mac.

```sh
python3 safari/verify_iphone.py '/path/to/TimeBack Shorts.app' com.example.TimeBack-Shorts YOUR_TEAM_ID YOUR_DEVICE_ID
```

On iPhone, go to **Settings → Apps → Safari → Extensions → TimeBack Shorts**, turn on **Allow Extension**, and allow it on YouTube when Safari asks. If you use Safari profiles, enable it for each profile you want. Open the YouTube website and reload any existing tabs. A direct Shorts link returns to the home page. Ordinary watch links can still play.

For Mac Safari, run `python3 safari/package.py macos com.example build/mac`, open the generated project, and build the app. Put the app in Applications and enable **TimeBack Shorts** in Safari's Extensions settings. Safari app updates require rebuilding and signing after you change the extension sources.
