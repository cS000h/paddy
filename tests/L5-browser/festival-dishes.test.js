import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, root, serve, tap, until } from './browser.js';
import { must, newGame, stocked } from '../helpers.js';

test('秋社应景小签：桌面与手机横屏的首做预览和出锅都能看见', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const build = '.cache/festival-food-browser';
  const result = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', build],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const server = await serve(path.join(root, build));
  t.after(() => server.close());
  const scenario = newGame();
  must(scenario, 'origin.settle', {
    reason: 'keeper',
    keepsake: 'basket',
    family: 'kind',
    own: 'gregarious',
    friend: 'gui',
  });
  while (scenario.ask('clock').day < 38) must(scenario, 'sleep');
  const saved = stocked(scenario, { stickyRice: 4, redBean: 4, wood: 6 }).save();
  await mkdir(path.join(root, '.cache/104-screenshots'), { recursive: true });
  for (const phone of [false, true]) {
    const kind = phone ? 'phone' : 'desktop';
    const context = await browser.newContext({
      viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 720 },
      hasTouch: phone,
    });
    const errors = [];
    await context.addInitScript(
      raw => localStorage.setItem('dao.save.v1', raw),
      JSON.stringify(saved),
    );
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
    await page.waitForFunction(() => window.__dao?.world.scene()?.player, null, { timeout: 15000 });
    await page.evaluate(() => window.__dao.shell.set({ modal: null }));
    assert.equal(await page.evaluate(() => window.__dao.game.ask('almanac').today.id), 'qiushe');
    await tap(page, 10, 8);
    await until(page, () => window.__dao.shell.get().modal?.kind === 'kitchen');
    await page.locator('[data-do="cookPick"][data-item="stickyRice"]').click();
    await page.locator('[data-do="cookPick"][data-item="redBean"]').click();
    const preview = page.locator('.kitchen-preview');
    const before = preview.locator('.festival-label');
    assert.equal(await before.innerText(), '应景');
    assert.doesNotMatch(await preview.textContent(), /糍团|饱腹|滋味/);
    await before.scrollIntoViewIfNeeded();
    const shot = async name => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const el of document.querySelectorAll('.sheet, .sheet *'))
          if (el.scrollTop) el.scrollTop = 0;
      });
      await page.waitForTimeout(500);
      await page.screenshot({
        path: path.join(root, '.cache/104-screenshots', kind + '-' + name + '.png'),
        animations: 'disabled',
      });
    };
    await shot('preview');
    await page.locator('[data-do="cookPlain"]').click();
    await until(page, () => window.__dao.shell.get().modal?.kind === 'cooked');
    const stamp = page.locator('.fire-head .festival-label');
    assert.equal(await stamp.innerText(), '应景');
    assert.match(await page.locator('.cooked-card').textContent(), /糍团/);
    assert.equal(await page.locator('.cooked-card .cooked-new').innerText(), '新');
    const bounds = await stamp.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
    await shot('cooked');
    assert.deepEqual(errors, []);
    await context.close();
  }
});
