import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { KEY } from '../../src/platform/storage.js';
import { newGame, settle, must } from '../helpers.js';
import { root, launch, serve, frames, shot, until } from './browser.js';

const at = { x: 7, y: 21, dir: 'right' };

test('夏季自动播黄瓜，小条换种后播另一种', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const out = '.cache/67-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  const game = newGame();
  settle(game);
  must(game, 'farm.till', { at, x: 8, y: 21 });
  const save = structuredClone(game.save());
  const w = save.state.world;
  w.clock.day = 15;
  Object.assign(w.people.hero, at);
  w.households.home.items.seedCuke = 3;
  w.households.home.items.seedBean = 2;
  w.households.home.items['seed.qingcai'] = 2;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [KEY, save],
  );
  await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
  await page.waitForFunction(() => window.__dao?.world.scene()?.player);
  await page.evaluate(at => {
    const { game, shell } = window.__dao;
    const watered = game.dispatch('farm.water', { at, x: 8, y: 21 });
    if (!watered.ok && !game.ask('farm.detail', 8, 21).wet) throw Error(watered.reason);
    shell.set({ modal: null });
  }, at);
  await frames(page, 4);
  await page.waitForFunction(() => window.__dao.shell.get().hint?.text.includes('黄瓜'));
  await page.keyboard.press('Space');
  await until(page, () => window.__dao.game.ask('farm.detail', 8, 21).crop === 'cucumber');
  await page.locator('.award').waitFor({ state: 'detached' });
  await page.locator('[data-do="field"]:visible').click();
  const sheet = page.getByRole('dialog', { name: '看地' });
  await sheet.waitFor();
  await sheet.locator('[data-do="dismiss"]').click();
  await sheet.waitFor({ state: 'hidden' });
  await page.locator('[data-tool="seed"]').click();
  const bar = page.locator('.seed-bar');
  await bar.waitFor();
  assert.equal(await page.evaluate(() => window.__dao.shell.paused()), false);
  assert.equal(await bar.locator('[data-seed="seed.qingcai"]').isDisabled(), true);
  await shot(page, '67-seeds-1280.png');
  await page.locator('.seed-bar [data-seed="seedBean"]').click();
  assert.equal(await page.evaluate(() => window.__dao.shell.get().seed), 'seedBean');
  await page.locator('.seed-bar').waitFor({ state: 'hidden' });
  await page.evaluate(() => {
    const { game, world } = window.__dao;
    const at = { x: 7, y: 22, dir: 'right' };
    for (const command of ['farm.till', 'farm.water']) {
      const out = game.dispatch(command, { at, x: 8, y: 22 });
      if (!out.ok && !game.ask('farm.detail', 8, 22)?.wet) throw Error(out.reason);
    }
    const actor = world.scene().player;
    actor.px = 7 * 16 + 8;
    actor.py = 22 * 16 + 13;
    actor.face('right');
    actor.sync();
  });
  await frames(page, 4);
  await page.keyboard.press('Space');
  await until(page, () => window.__dao.game.ask('farm.detail', 8, 22).crop === 'longbean');
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 640, height: 300 },
  ]) {
    const phone = await browser.newPage({ viewport, hasTouch: true });
    await phone.addInitScript(
      ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
      [KEY, save],
    );
    await phone.goto('http://127.0.0.1:' + server.address().port + '/?debug');
    await phone.waitForFunction(() => window.__dao?.world.scene()?.player);
    await phone.evaluate(() => window.__dao.shell.set({ modal: null }));
    const seedTool = phone.locator('[data-tool="seed"]');
    const plotTag = (visible = true) =>
      phone.waitForFunction(
        want => window.__dao.world.scene().children.getByName('plot-sign')?.visible === want,
        visible,
      );
    await plotTag();
    await seedTool.tap();
    const bar = phone.locator('.seed-bar');
    await bar.waitFor();
    const card = await bar.boundingBox();
    for (const selector of ['.do', '.stick', '.slots']) {
      const other = await phone.locator(selector).boundingBox();
      assert.ok(other, selector);
      assert.ok(
        card.x + card.width <= other.x ||
          other.x + other.width <= card.x ||
          card.y + card.height <= other.y ||
          other.y + other.height <= card.y,
        '选种条挡住 ' + selector,
      );
    }
    await plotTag(viewport.width !== 640);
    await shot(phone, '67-seeds-' + viewport.width + '.png');
    await seedTool.tap();
    await bar.waitFor({ state: 'hidden' });
    await plotTag();
    await phone.close();
  }
  const winterSave = structuredClone(save);
  winterSave.state.world.clock.day = 43;
  const winter = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await winter.addInitScript(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [KEY, winterSave],
  );
  await winter.goto('http://127.0.0.1:' + server.address().port + '/?debug');
  await winter.waitForFunction(() => window.__dao?.world.scene()?.player);
  await winter.evaluate(at => {
    const { game, shell } = window.__dao;
    const watered = game.dispatch('farm.water', { at, x: 8, y: 21 });
    if (!watered.ok && !game.ask('farm.detail', 8, 21).wet) throw Error(watered.reason);
    shell.set({ modal: null });
  }, at);
  await winter.waitForFunction(() => {
    const hint = window.__dao.shell.get().hint;
    return hint?.ok === false && /冬天能种.*杂货铺/.test(hint.text);
  });
  await winter.keyboard.press('Space');
  assert.equal(await winter.evaluate(() => window.__dao.game.ask('farm.detail', 8, 21).crop), null);
  await winter.close();
});
