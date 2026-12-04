// Optional checks against the real YouTube website (Instagram needs a login,
// so it is covered by the fixture tests only). Off by default because YouTube
// rate-limits automated browsers. Run with:  TIMEBACK_LIVE=1 npm run test:live

'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ROOT, launchExtension, chromiumCopyOfSafariExtension, iphone } = require('./harness');

const LIVE = process.env.TIMEBACK_LIVE === '1';
const QUERY = 'https://%s/results?search_query=funny+cats';

// Count Shorts and long-form videos a person could actually see.
async function audit(page) {
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(1200);
  }
  return page.evaluate(() => {
    const shown = el => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().height > 8;
    const inPlayer = el => el.closest('#player, #movie_player, ytm-player, .html5-video-player');
    const shorts = [...document.querySelectorAll('a[href*="/shorts/"]')].filter(a => !inPlayer(a));
    const videos = [...document.querySelectorAll('a[href^="/watch"]')].filter(a => !inPlayer(a));
    return {
      url: location.href,
      blockedPage: /google\.com\/sorry|consent\./.test(location.href),
      shortsVisible: shorts.filter(shown).length,
      videosVisible: videos.filter(shown).length,
    };
  });
}

describe('live YouTube', { skip: !LIVE && 'set TIMEBACK_LIVE=1 to run' }, () => {
  for (const flavor of ['chrome', 'safari']) {
    describe(`${flavor} extension`, () => {
      let ext;
      let dir;
      before(async () => {
        dir = flavor === 'safari' ? chromiumCopyOfSafariExtension() : null;
        ext = await launchExtension(dir ?? ROOT, flavor === 'safari' ? { live: true, ...iphone() } : { live: true, viewport: { width: 1400, height: 1000 } });
      });
      after(async () => {
        await ext?.close();
        if (dir) fs.rmSync(dir, { recursive: true, force: true });
      });

      const host = flavor === 'safari' ? 'm.youtube.com' : 'www.youtube.com';

      test(`search results on ${host}: no Shorts, videos remain`, async t => {
        const page = await ext.context.newPage();
        await page.goto(QUERY.replace('%s', host), { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(5000);
        const result = await audit(page);
        if (result.blockedPage) return t.skip('YouTube showed a consent or rate-limit page');
        assert.equal(result.shortsVisible, 0, JSON.stringify(result));
        assert.ok(result.videosVisible > 3, JSON.stringify(result));
        await page.close();
      });

      test(`a Shorts link on ${host} opens in the normal player`, async t => {
        const page = await ext.context.newPage();
        await page.goto(`https://${host}/shorts/zRsWN0ZEBVs`, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForURL(/\/watch\?v=zRsWN0ZEBVs/, { timeout: 15000 }).catch(() => {});
        if (/google\.com\/sorry|consent\./.test(page.url())) return t.skip('YouTube showed a consent or rate-limit page');
        assert.match(page.url(), /\/watch\?v=zRsWN0ZEBVs/);
        await page.close();
      });
    });
  }
});
