import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { CALENDAR } from '../../src/content/calendar.js';
import { MAPS, farmable, walkable } from '../../src/content/maps/index.js';
import { KEY } from '../../src/platform/storage.js';
import { TILE, facing } from '../../src/world/logic.js';
import { frames, launch, root, serve } from './browser.js';
import { must, newGame, settle } from '../helpers.js';

const FIELD = { x: 6, y: 19, at: { x: 6, y: 18, dir: 'down' } };

test('田地小签和居中册页：四种尺寸可点开，照料和铲苗确认照旧', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const output = '.cache/249-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', output],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, output));
  t.after(() => server.close());
  const dir = path.join(root, '.cache/249-shots');
  await mkdir(dir, { recursive: true });

  const game = newGame();
  settle(game);
  must(game, 'farm.till', FIELD);
  must(game, 'farm.water', FIELD);
  must(game, 'farm.sow', FIELD);
  const saved = structuredClone(game.save());
  const world = saved.state.world;
  world.clock.minute = CALENDAR.dark - 40;
  Object.assign(world.land.yard.plots['6,19'], { weeds: true, bugs: true });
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
      const side = id === 'phone';
      const at = side ? { x: 5, y: 19, dir: 'up' } : FIELD.at;
      Object.assign(world.people.hero, at);
      if (side) {
        const front = facing(at.x, at.y, at.dir);
        assert.equal(walkable(MAPS.yard, front.x, front.y), true);
        assert.equal(farmable(MAPS.yard, front.x, front.y), false);
      }
      await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
        key: KEY,
        data: saved,
      });
      await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
      await page.waitForFunction(() => window.__dao?.shell.get().hint?.verb === '拔草');
      await frames(page, 8);
      const sign = await page.evaluate(() => {
        const { world, platform } = window.__dao;
        const scene = world.scene();
        const tag = scene.children.getByName('plot-sign');
        if (!tag.visible) throw Error('光标所选的地块没有小签');
        const { worldView, zoom } = scene.cameras.main;
        const x = Math.round((tag.x - worldView.x) * zoom);
        const y = Math.round((tag.y - worldView.y) * zoom - 24);
        const point = platform.viewport.size().rotated ? { x: innerWidth - y, y: x } : { x, y };
        const css = getComputedStyle(document.getElementById('app')).getPropertyValue(
          '--font-body',
        );
        const { x: tx, y: ty, kind } = scene.target();
        return {
          point,
          target: { x: tx, y: ty, kind },
          cursor: { x: scene.cursor.x, y: scene.cursor.y },
          anchor: { x: tag.x, y: tag.y },
          bodyFont: tag.list[2].style.fontFamily,
          css,
        };
      });
      assert.deepEqual(sign.target, { x: FIELD.x, y: FIELD.y, kind: 'plot' });
      assert.deepEqual(sign.cursor, { x: FIELD.x * TILE, y: FIELD.y * TILE });
      assert.deepEqual(sign.anchor, { x: sign.cursor.x + TILE / 2, y: sign.cursor.y + 1 });
      assert.ok(sign.css.trim());
      assert.equal(sign.bodyFont, sign.css.trim().replace(/\s+/g, ' '));
      const { point } = sign;
      const book = page.getByRole('dialog', { name: '看地' });
      assert.equal(await book.count(), 0);
      await page.screenshot({ path: path.join(dir, id + '-tag.png') });
      if (side) await page.screenshot({ path: path.join(dir, 'phone-side-target-tag.png') });
      if (hasTouch) await page.touchscreen.tap(point.x, point.y);
      else await page.mouse.click(point.x, point.y);
      await book.waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => window.__dao.shell.paused()), true);
      assert.deepEqual(
        await page.evaluate(() => {
          const { x, y } = window.__dao.shell.get().modal;
          return { x, y };
        }),
        { x: FIELD.x, y: FIELD.y },
      );
      assert.equal(await book.locator('h2 small').textContent(), '约 3 日后可收');
      await book.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      const box = await book.boundingBox();
      assert.ok(box.x >= -0.5 && box.x + box.width <= width + 0.5, id + ' 册页横向出界');
      assert.ok(box.y >= -0.5 && box.y + box.height <= height + 0.5, id + ' 册页纵向出界');
      assert.equal(await book.locator('.field-status > div').count(), 4);
      assert.equal(await book.locator('.field-status dt img').count(), 4);
      assert.equal(await book.locator('.field-portrait .field-progress').count(), 1);
      assert.equal(
        await book.locator('.field-portrait > img').evaluate(img => img.naturalWidth),
        72,
      );
      const artBefore = await book.locator('.field-portrait > img').getAttribute('src');
      assert.equal(await book.locator('details').getAttribute('open'), null);
      assert.doesNotMatch(await book.innerText(), /开沟：大雨天|展开|收拢/);
      assert.equal(await book.locator('[data-kind="bugs"]').count(), 0);
      await frames(page, 14);
      await page.screenshot({ path: path.join(dir, id + '-sheet.png') });
      await book.locator('summary').click();
      assert.equal(await book.locator('details').getAttribute('open'), '');
      await book.locator('[data-kind="weed"]').click();
      const crop = () =>
        page.evaluate(({ x, y }) => window.__dao.game.ask('farm.detail', x, y), FIELD);
      assert.equal((await crop()).weeds, false);
      assert.notEqual(await book.locator('.field-portrait > img').getAttribute('src'), artBefore);
      // 册页会暂停，关掉后“做”仍按昼夜和田况在捉虫与看地之间切换。
      await book.locator('[data-do="dismiss"]').click();
      await book.waitFor({ state: 'hidden' });
      const act = async () => {
        if (hasTouch) await page.locator('[data-id="do"]').tap();
        else await page.keyboard.press('Space');
      };
      await page.evaluate(dark => {
        const { game } = window.__dao;
        game.dispatch('clock.advance', { minutes: dark - game.ask('clock').minute });
      }, CALENDAR.dark);
      await page.waitForFunction(() => window.__dao.shell.get().hint?.verb === '捉虫');
      await act();
      await page.waitForFunction(() => window.__dao.shell.get().hint?.verb === '看地');
      assert.equal((await crop()).bugs, false);
      await act();
      await book.waitFor({ state: 'visible' });
      const uproot = book.locator('[data-kind="uproot"]');
      await uproot.click();
      assert.match(await uproot.innerText(), /再点一下/);
      assert.equal((await crop()).crop, 'qingcai');
      await page.waitForFunction(() => !window.__dao.shell.get().modal?.confirm);
      assert.doesNotMatch(await uproot.innerText(), /再点一下/);
      await uproot.click();
      await uproot.click();
      assert.equal((await crop()).crop, null);
      await book.locator('[data-do="dismiss"]').click();
      await book.waitFor({ state: 'hidden' });
      const menu = page.locator('[data-do="menu"]:visible');
      if (!(await page.locator('[data-do="field"]:visible').count())) await menu.click();
      await page.locator('[data-do="field"]:visible').click();
      await book.waitFor({ state: 'visible' });
      assert.equal(await book.locator('h2').textContent(), '空地尚未下种');
      assert.equal(await book.locator('h2 small').textContent(), '尚未下种');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
