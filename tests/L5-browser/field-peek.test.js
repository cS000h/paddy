import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { CALENDAR } from '../../src/content/calendar.js';
import { KEY } from '../../src/platform/storage.js';
import { frames, launch, onScreen, root, serve } from './browser.js';
import { must, newGame, settle } from '../helpers.js';

const FIELD = { x: 8, y: 20, at: { x: 8, y: 19, dir: 'down' } };

test('看地卡贴着田地，时间照走；键鼠与触屏能护理、确认铲苗和走开收卡', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const output = '.cache/66-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', output],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, output));
  t.after(() => server.close());
  const dir = path.join(root, '.cache/66-shots');
  await mkdir(dir, { recursive: true });

  const game = newGame();
  settle(game);
  must(game, 'farm.till', FIELD);
  must(game, 'farm.water', FIELD);
  must(game, 'farm.sow', FIELD);
  const saved = structuredClone(game.save());
  const world = saved.state.world;
  world.clock.minute = CALENDAR.dark - 40;
  Object.assign(world.people.hero, FIELD.at);
  Object.assign(world.land.yard.plots['8,20'], { weeds: true, bugs: true });
  for (const [id, width, height, hasTouch] of [
    ['desktop', 1280, 800, false],
    ['tablet', 1024, 600, true],
    ['phone', 640, 300, true],
    ['rotated', 300, 640, true],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => message.type() === 'error' && errors.push(message.text()));
    try {
      await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
        key: KEY,
        data: saved,
      });
      await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
      await page.waitForFunction(() => window.__dao?.shell.get().hint?.verb === '拔草');
      const card = page.locator('[data-id="fieldPeek"]');
      const act = async () => {
        if (hasTouch) await page.locator('[data-id="do"]').tap();
        else await page.keyboard.press('Space');
      };
      const crop = () => page.evaluate(() => window.__dao.game.ask('farm.detail', 8, 20));
      const look = async () => {
        const menu = page.locator('[data-do="menu"]:visible');
        if (!(await page.locator('[data-do="field"]:visible').count())) await menu.click();
        await page.locator('[data-do="field"]:visible').click();
        await card.waitFor({ state: 'visible' });
      };
      await act();
      assert.equal((await crop()).weeds, false);
      await look();
      assert.equal(await page.evaluate(() => window.__dao.shell.paused()), false);
      const stamp = await onScreen(page, 8, 20);
      const box = await card.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
      assert.ok(box.y >= 0 && box.y + box.height <= height);
      assert.ok(
        stamp.x < box.x ||
          stamp.x > box.x + box.width ||
          stamp.y < box.y ||
          stamp.y > box.y + box.height,
        id + ' 看地卡盖住了目标',
      );
      for (const name of ['toolbar', 'stick', 'do']) {
        const control = await page.locator('[data-id="' + name + '"]').boundingBox();
        if (!control) continue;
        assert.ok(
          box.x + box.width <= control.x ||
            control.x + control.width <= box.x ||
            box.y + box.height <= control.y ||
            control.y + control.height <= box.y,
          id + ' 看地卡盖住了 ' + name,
        );
      }
      await page.screenshot({ path: path.join(dir, id + '.png') });
      const expand = card.locator('[data-do="fieldExpand"]');
      if (await expand.isVisible()) await expand.click();
      assert.match(await card.innerText(), /开沟：大雨天不积水/);
      assert.match(await card.innerText(), /施肥：收一茬地力掉 2/);
      assert.match(await card.innerText(), /天黑后再来捉/);
      assert.equal(await card.locator('[data-kind="bugs"]').count(), 0);
      await card.locator('summary').click();
      assert.equal(await card.locator('details').getAttribute('open'), '');
      const minute = await page.evaluate(() => window.__dao.game.ask('clock').minute);
      await page.waitForFunction(m => window.__dao.game.ask('clock').minute > m, minute);
      assert.equal(await card.isVisible(), true);
      await page.evaluate(dark => {
        const { game } = window.__dao;
        game.dispatch('clock.advance', { minutes: dark - game.ask('clock').minute });
      }, CALENDAR.dark);
      await page.waitForFunction(() => window.__dao.shell.get().hint?.verb === '捉虫');
      await act();
      assert.equal((await crop()).bugs, false);
      const uproot = card.locator('[data-do="fieldCare"][data-kind="uproot"]');
      await uproot.click();
      assert.match(await uproot.innerText(), /再点一下/);
      assert.equal((await crop()).crop, 'qingcai');
      await page.waitForFunction(() => !window.__dao.shell.get().peek?.confirm);
      assert.doesNotMatch(await uproot.innerText(), /再点一下/);
      await uproot.click();
      await uproot.click();
      assert.equal((await crop()).crop, null);
      if (hasTouch) {
        const next = await onScreen(page, 12, 18);
        assert.equal(
          await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, next),
          'CANVAS',
        );
        await page.touchscreen.tap(next.x, next.y);
      } else {
        await page.keyboard.down('ArrowRight');
        await frames(page, 20);
        await page.keyboard.up('ArrowRight');
      }
      await card.waitFor({ state: 'hidden' });
      assert.deepEqual(errors, []);
    } catch (error) {
      const state = await page.evaluate(() => window.__dao?.shell.get());
      console.error(id, state, errors);
      throw error;
    } finally {
      await context.close();
    }
  }
});
