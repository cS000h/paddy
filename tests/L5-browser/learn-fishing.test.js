import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { KEY } from '../../src/platform/storage.js';
import { root, launch, serve, frames, until, shot, tap } from './browser.js';
import { newGame, settle, must } from '../helpers.js';

test('从院门和秋社直达入口找老周，桌面和横屏触控都在真钓点学会', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const dir = path.join(root, '.cache', '272-build');
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', dir],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(dir);
  t.after(() => server.close());
  const g = newGame(1);
  settle(g);
  while (g.ask('clock').day < 4) must(g, 'sleep');
  for (const touch of [false, true])
    for (const river of [false, true]) {
      const device = touch ? 'phone' : 'desktop';
      const map = river ? 'river' : 'yard';
      const page = await browser.newPage({
        viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
        hasTouch: touch,
        isMobile: touch,
      });
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('console', m => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.setDefaultTimeout(8500);
      const click = async selector =>
        touch ? page.locator(selector).first().tap() : page.locator(selector).first().click();
      try {
        // 直达仍点落脚单的按钮，固定普通档种子，避免随机的雷阵雨拦住当天的课。
        await page.addInitScript(
          ([key, s]) => localStorage.setItem(key, s),
          [KEY, JSON.stringify(river ? newGame(1).save() : g.save())],
        );
        await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
        await page.waitForFunction(() => window.__dao?.world.scene()?.player);
        if (river) {
          await click('[data-do="originHarvest"]');
          await click('[data-kind="notes"] [data-do="close"]');
          assert.equal(await page.evaluate(() => window.__dao.game.ask('clock').day), 38);
          assert.equal(await page.evaluate(() => window.__dao.game.ask('match')), null);
          await click('[data-do="map"]:visible');
          await click('[data-do="mapPick"][data-to="river"]');
          await click('[data-do="goTo"]');
          await until(page, () => window.__dao.world.scene()?.map.id === 'river');
        } else {
          await click('.date .seal');
          const crafts = page.locator('.folio-future');
          assert.equal(await crafts.locator('.folio-known').textContent(), '看云识雨');
          assert.equal(
            await crafts.locator('.folio-hint').textContent(),
            '钓鱼　还不会 · 老周会，常在渡口',
          );
          await crafts.evaluate(el => el.scrollIntoView({ block: 'center' }));
          assert.ok(await crafts.evaluate(el => el.scrollWidth <= el.clientWidth));
          await page.waitForTimeout(400);
          await shot(page, '272-' + device + '-folio.png');
          await click('[data-do="close"]');
          await page.evaluate(() =>
            window.__dao.game.on('fish.scooped', () => (window.scooped = true)),
          );
          await tap(page, 38, 20);
          await until(page, () => window.scooped);
          assert.equal(await page.locator('[data-kind="fishing"]').count(), 0);
        }
        await frames(page, 25);
        await page.evaluate(() => {
          const s = window.__dao.world.scene(),
            z = s.villagers.find(v => v.id === 'zhou');
          s.tap(z.px, z.py - 12);
        });
        await until(page, () => !!document.querySelector('[data-do="encounterMenu"]'));
        await click('[data-do="encounterMenu"]');
        await click(river ? '[data-group="学钓鱼"]' : '[data-group="眼前的事"]');
        await page.waitForTimeout(450);
        await shot(page, '272-' + device + '-' + map + '-invite.png');
        await click(river ? '[data-key="lesson.learn"]' : '[data-key="scene.door.fishing.learn"]');
        await page.locator('[data-do="fishCast"]').waitFor();
        assert.equal(
          await page.evaluate(
            () => window.__dao.game.ask('fishing', window.__dao.world.heroAt()).spot.id,
          ),
          map,
        );
        await frames(page, 50);
        await page.waitForTimeout(500);
        await shot(page, '272-' + device + '-' + map + '.png');
        await click('[data-do="fishCast"]');
        await click('[data-do="fishQuit"]');
        assert.match(await page.locator('[data-kind="fishing"]').textContent(), /不急，再甩一竿/);
        await click('[data-do="fishCast"]');
        await click('[data-do="fishHook"]');
        await page.getByText(/老周接过竿/).waitFor();
        await page.waitForTimeout(500);
        await shot(page, '272-' + device + '-' + map + '-learned.png');
        assert.equal(await page.evaluate(() => window.__dao.game.ask('fishing').level), 1);
        if (river) assert.ok(await page.locator('[data-do="fishCast"]').isDisabled());
        await click('[data-do="close"]');
        if (!river) {
          await click('.date .seal');
          assert.equal(await page.locator('.folio-known').textContent(), '看云识雨、钓鱼');
          assert.equal(await page.locator('.folio-future .folio-hint').count(), 0);
        }
        assert.deepEqual(errors, []);
      } catch (e) {
        await shot(page, '272-error.png');
        console.log(
          device,
          map,
          errors,
          await page.evaluate(() => [
            window.__dao?.shell.get().modal,
            document.body.innerText.slice(-400),
          ]),
        );
        throw e;
      } finally {
        await page.close();
      }
    }
});
