import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { launch, root, serve } from './browser.js';
import { KEY } from '../../src/platform/storage.js';
import { PLAYLOG_KEY } from '../../src/platform/playlog.js';
import { harvestRoute } from '../harvest-route.js';

test('秋社入口桌面与矮横屏可见，普通档不被覆盖；两端直达后完整走到次日', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const outDir = '.cache/112-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, outDir));
  t.after(() => server.close());
  for (const touch of [false, true]) {
    const context = await browser.newContext({
      viewport: touch ? { width: 690, height: 340 } : { width: 1280, height: 750 },
      hasTouch: touch,
      acceptDownloads: true,
    });
    try {
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror', err => errors.push(String(err)));
      p.on('console', message => message.type() === 'error' && errors.push(message.text()));
      await p.goto('http://127.0.0.1:' + server.address().port + '/?debug');
      await p.waitForFunction(() => window.__dao?.world.scene()?.player);
      const origin = p.locator('[data-kind="origin"]');
      const normal = p.locator('[data-do="originSettle"]');
      const autumn = p.locator('[data-do="originHarvest"]');
      await origin.waitFor();
      await p.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          document
            .getAnimations()
            .filter(a => a.effect?.getTiming().iterations !== Infinity)
            .map(a => a.finished.catch(() => {})),
        );
      });
      const bounds = await Promise.all([normal.boundingBox(), autumn.boundingBox()]);
      const view = p.viewportSize();
      for (const b of bounds) {
        assert.ok(
          b && b.x >= 0 && b.y >= 0 && b.x + b.width <= view.width && b.y + b.height <= view.height,
        );
      }
      const [a, b] = bounds;
      assert.ok(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
      );
      assert.equal(await p.locator('.settle-body').evaluate(el => el.scrollTop), 0);
      if (touch) assert.ok(await p.locator('#app.narrow.compact.tight').count());
      await p.screenshot({
        path: path.join(root, '.cache', touch ? '112-phone.png' : '112-desktop.png'),
        animations: 'disabled',
      });
      // 先真正落脚，保存普通档；再从进度页开另一份落脚单。
      await normal.click();
      await p.locator('[data-do="close"]').click();
      await p.waitForFunction(key => !!localStorage.getItem(key), KEY);
      const old = await p.evaluate(key => localStorage.getItem(key), KEY);
      await p.locator('[data-do="journal"]:visible').first().click();
      await p.locator('[data-do="saves"]:visible').first().click();
      await p.locator('[data-do="openHarvest"]').click();
      const start = performance.now();
      await autumn.click();
      const morning = p.locator('[data-kind="notes"]');
      await morning.getByText('今天可以做的').waitFor();
      assert.match(await morning.textContent(), /第\s*38\s*日/);
      assert.equal(await p.evaluate(() => location.hash), '#qiushe');
      const version = await p.evaluate(() => window.__dao.game.save().version);
      assert.equal(version, 55);
      const metrics = await p.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAYLOG_KEY);
      assert.ok(
        metrics.events.some(e => e.what === 'start' && e.startMode === 'qiushe' && e.day === 38),
      );
      assert.ok(!metrics.events.some(e => e.what === 'day' && e.day > 1 && e.day < 38));
      assert.equal(
        JSON.parse(await p.evaluate(key => localStorage.getItem(key), KEY)).state.world.clock.day,
        JSON.parse(old).state.world.clock.day,
      );
      const originalAfterSwitch = await p.evaluate(key => localStorage.getItem(key), KEY);
      await morning.locator('[data-do="close"]').click();
      const note = await harvestRoute({
        ask: (name, ...args) =>
          p.evaluate(([name, args]) => window.__dao.game.ask(name, ...args), [name, args]),
        dispatch: (type, input) =>
          p.evaluate(([type, input]) => window.__dao.game.dispatch(type, input), [type, input]),
      });
      const seconds = Math.round((performance.now() - start) / 100) / 10;
      t.diagnostic(
        (touch ? '手机横屏' : '桌面') +
          '点击入口、自动化端口复跑到第39日：' +
          seconds +
          '秒；' +
          note,
      );
      await p.locator('[data-do="journal"]:visible').first().click();
      await p.locator('[data-do="saves"]:visible').first().click();
      const download = p.waitForEvent('download');
      await p.locator('[data-do="exportSave"]').click();
      assert.equal((await download).suggestedFilename(), '稻-秋社-第39日-进度.json');
      assert.equal(await p.evaluate(key => localStorage.getItem(key), KEY), originalAfterSwitch);
      await p.locator('[data-do="openSpring"]').click();
      await p.waitForFunction(() => window.__dao?.game.ask('clock').day === 1 && !location.hash);
      assert.ok(await p.evaluate(key => !!localStorage.getItem(key + '.qiushe'), KEY));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
