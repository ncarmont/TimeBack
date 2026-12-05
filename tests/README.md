# Shorts filter regression tests

Run the package checks with Node 22 or newer from the repository root.

```sh
node --test tests/shorts-package.test.mjs
```

The browser tests use Playwright as a local test tool. It is separate from the extension. Use a local installation of Playwright and a compatible Chromium or Chrome browser. Playwright’s WebKit build is also supported. If Playwright is installed in the test project's node_modules, omit TIMEBACK_PLAYWRIGHT. Otherwise give the absolute path to its module directory.

```sh
TIMEBACK_PLAYWRIGHT=/absolute/path/to/node_modules/playwright node --test tests/shorts-browser.test.mjs
TIMEBACK_PLAYWRIGHT=/absolute/path/to/node_modules/playwright TIMEBACK_BROWSER=webkit node --test tests/shorts-browser.test.mjs
```

Use TIMEBACK_CHROME to select an installed Chromium executable. On macOS the default is installed Google Chrome, when available. Each test creates a fresh browser context. The HTML responses are synthetic, and the browser routes every page request to a fixture or aborts it. No YouTube account or browser profile is needed.

The browser tests run the content scripts and styles that the standalone manifest declares. The iPhone-sized cases use mobile YouTube markup and touch-device emulation. Running on WebKit checks that engine locally. Installing through Safari on a physical iPhone is a separate device check.

GitHub runs both engines and the package checks on pull requests and main-branch updates. To reproduce its environment, run `npm ci --prefix tests --ignore-scripts`, then `tests/node_modules/.bin/playwright install chromium webkit`. The package lock pins the test tools. The standalone extension and the Safari app ship none of these packages.
