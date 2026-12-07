import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { BANQUET_LINES as words } from '../../src/content/banquet.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { KEY } from '../../src/platform/storage.js';
import { frames, launch, onScreen, root, serve } from './browser.js';
import { afternoon } from './feast-service.js';

const layout = [
  { mode: 'desktop', width: 1280, height: 800 },
  { mode: 'phone', width: 844, height: 390, hasTouch: true },
  { mode: 'tight', width: 640, height: 300, hasTouch: true },
];

async function boot(page, url, save) {
  await page.goto(new URL('fixture', url).href);
  await page.evaluate(
    ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
    [KEY, save],
  );
  await page.goto(url);
  await page.waitForFunction(() => window.__dao?.world.scene()?.map?.id === 'tea');
  const notice = page.locator('[data-kind="notes"] [data-do="close"]');
  if (await notice.isVisible()) await notice.click();
  await frames(page, 14);
}

const progress = page => page.evaluate(() => window.__dao.world.scene().feast.stageProgress());
const reading = page => page.evaluate(() => window.__dao.shell.get().toast);
const settled = page =>
  page.evaluate(() => {
    const { game } = window.__dao;
    const { dishes, result } = game.ask('banquet');
    const board = window.__dao.world
      .scene()
      .children.list.filter(image => /^feast:(pot|dish):/.test(image.texture?.key))
      .map(image => image.texture.key);
    return { dishes, result, board };
  });

test('秋社先挑菜再动筷；玩家一口等手势或六秒；饭后能闲聊与坐到散席', async t => {
  const browser = await launch();
  if (!browser) return t.skip('没有可用的 Chrome');
  t.after(() => browser.close());
  const out = '.cache/180-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  const dir = path.join(root, 'docs/images/issue-180');
  if (process.env.FEAST_180_SHOTS === '1') await mkdir(dir, { recursive: true });
  const url = 'http://127.0.0.1:' + server.address().port + '/?debug';
  const save = structuredClone(afternoon(false, true).save());
  const seat = TEA_FEAST_SEATS[1];
  Object.assign(save.state.world.people.hero, { x: seat.x, y: seat.y, dir: seat.dir });
  const results = [];

  viewport: for (const { mode, width, height, hasTouch } of layout) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.route('**/fixture', route =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>秋社</title>' }),
    );
    const hit = async (x, y) => {
      const at = await onScreen(page, (x - 8) / 16, (y - 8) / 16);
      if (hasTouch) await page.touchscreen.tap(at.x, at.y);
      else await page.mouse.click(at.x, at.y);
    };
    const confirm = () =>
      hasTouch
        ? page.locator('[data-id="do"]').tap()
        : page.locator('[data-do="feastConfirm"]').click();
    const capture = async name => {
      if (process.env.FEAST_180_SHOTS !== '1') return;
      await page.evaluate(() => document.fonts.ready.then(() => true));
      if (['guide', 'confirm-empty', 'your-turn'].includes(name))
        await page.waitForFunction(() => {
          const band = document.querySelector('.caption.band');
          return band && Number(getComputedStyle(band).opacity) > 0.94;
        });
      await page.screenshot({
        path: path.join(dir, mode + '-' + name + '.png'),
        animations: name === 'after-window' ? 'disabled' : 'allow',
      });
    };
    const start = async () => {
      await boot(page, url, save);
      await hit(seat.px, seat.py);
      await page.locator('.feast-bar').waitFor();
      await frames(page, 16);
    };

    if (mode !== 'tight') {
      await start();
      assert.equal((await reading(page)).text, words.guide);
      assert.equal((await reading(page)).keep, true);
      assert.deepEqual(await page.locator('.feast-slot-empty').allTextContents(), [
        words.emptySlot,
        words.emptySlot,
      ]);
      await page.locator('.caption.band').filter({ hasText: words.guide }).waitFor();
      await capture('guide');
      await confirm();
      assert.equal((await reading(page)).text, words.confirmEmpty);
      assert.equal(await page.evaluate(() => window.__dao.shell.get().feastStage), false);
      await page.locator('.caption.band').filter({ hasText: words.confirmEmpty }).waitFor();
      await capture('confirm-empty');
      await confirm();
      await page.waitForFunction(() => window.__dao.shell.get().feastStage);
    }
    await boot(page, url, save);

    await hit(seat.px, seat.py);
    await page.locator('.feast-bar').waitFor();
    await frames(page, 16);
    const dishes = await page.evaluate(() =>
      window.__dao.world
        .scene()
        .children.list.filter(image => /^feast:(pot|dish):/.test(image.texture?.key))
        .map(image => ({ x: image.x, y: image.y })),
    );
    assert.ok(dishes.length >= 2);
    for (const { x, y } of dishes.slice(0, 2)) await hit(x, y);
    assert.equal(await page.locator('.feast-slot img.served-dish').count(), 2);
    await confirm();

    let waits = 0;
    let last = -1;
    const result = page.locator('[data-kind="feastResult"]');
    while (!(await result.isVisible())) {
      const turn = await page.waitForFunction(
        idx => {
          const { shell, world } = window.__dao;
          const info = world.scene().feast.stageProgress();
          if (shell.get().modal?.kind === 'feastResult') return { done: true };
          return info?.waiting?.idx > idx ? info : false;
        },
        last,
        { timeout: 15000 },
      );
      const info = await turn.jsonValue();
      if (info.done) break;
      last = info.waiting.idx;
      waits++;
      assert.match((await reading(page)).text, /^轮到你了：点.+夹一筷$/);
      if (waits === 1) {
        const before = Date.now() - info.waiting.since;
        await page.waitForTimeout(220);
        assert.equal((await progress(page)).elapsed, info.elapsed);
        assert.equal(
          await page.evaluate(() =>
            window.__dao.world
              .scene()
              .children.list.some(n => n.name?.startsWith('feast-rim:') && n.visible),
          ),
          true,
        );
        const band = page.locator('.caption.band').filter({ hasText: /^轮到你了/ });
        const skip = page.locator('[data-do="feastSkip"]');
        await band.waitFor();
        const b = await band.boundingBox();
        const k = await skip.boundingBox();
        assert.ok(b && k && b.y > height / 2, '轮到你夹的字幕必须在底部');
        assert.ok(b.y >= k.y + k.height, '底部字幕和右上略过按钮不重叠');
        await capture('your-turn');
        if (mode === 'tight') {
          assert.deepEqual(errors, []);
          await ctx.close();
          continue viewport;
        }
        if (!hasTouch) await page.keyboard.press('Space');
        await page.waitForFunction(
          at => (window.__dao.world.scene().feast.stageProgress()?.elapsed ?? at) > at,
          info.elapsed,
          { timeout: hasTouch ? 7000 : 1100 },
        );
        const wait = Date.now() - before;
        if (hasTouch) assert.ok(wait >= 5950 && wait <= 7000, `自动继续耗时 ${wait}ms`);
        else assert.ok(wait < 6000);
      } else if (!hasTouch) {
        await hit(TEA_FEAST_CENTER.x, TEA_FEAST_CENTER.y);
      }
    }
    assert.equal(waits, 2);
    const ending = await settled(page);
    results.push({ ending, card: await result.locator('.sheet').innerText() });
    await result.locator('[data-do="close"]').click();

    const guests = await page.evaluate(() => {
      const s = window.__dao.world.scene();
      return s.villagers.filter(v => s.feast.seated(v)).map(v => v.id);
    });
    await page.waitForFunction(
      () => {
        const s = window.__dao.world.scene();
        return s.villagers.some(v => s.feast.seated(v) && /:raise$/.test(v.sprite.texture.key));
      },
      null,
      { timeout: 10000 },
    );
    await capture('after-toast');
    await hit(TEA_FEAST_CENTER.x, TEA_FEAST_CENTER.y);
    const after = page.getByRole('dialog', { name: words.afterTitle });
    await after.waitFor();
    await capture('after-window');
    const linger = after.locator('[data-do="feastLinger"]');
    if (!hasTouch) {
      await linger.click();
      await page.keyboard.down('ArrowLeft');
      await page.waitForFunction(
        () => !window.__dao.world.scene().player.sprite.texture.key.startsWith('feast:sit:'),
      );
      await page.keyboard.up('ArrowLeft');
      const minute = await page.evaluate(() => window.__dao.game.ask('clock').minute);
      await page.waitForTimeout(550);
      assert.ok((await page.evaluate(() => window.__dao.game.ask('clock').minute)) - minute < 20);
      await hit(TEA_FEAST_CENTER.x, TEA_FEAST_CENTER.y);
      await after.waitFor();
    }
    await linger.click();
    await page.waitForFunction(() => window.__dao.game.ask('clock').minute >= 900);
    await page.waitForFunction(ids => {
      const s = window.__dao.world.scene();
      return ids.some(id => !s.feast.seated(s.villagers.find(v => v.id === id)));
    }, guests);
    await hit(TEA_FEAST_CENTER.x, TEA_FEAST_CENTER.y);
    await after.waitFor();
    assert.equal(await linger.count(), 0);
    await after.getByRole('button', { name: words.walkAway }).click();
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  assert.deepEqual(results[0], results[1], '主动动筷与自动继续的盘面和结算一样');
});
