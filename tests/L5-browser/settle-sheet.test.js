import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ORIGINS, KEEPSAKES } from '../../src/content/settle.js';
import { PAIRS, TEMPERS } from '../../src/content/traits.js';
import { temperNotes } from '../../src/panels/traits-text.js';
import { frames, launch, root, serve, shot } from './browser.js';

test('落脚单：翻整页来历、挑两种性子，桌面与手机横竖持都能落脚，能走动了才展开做法说明', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const output = '.cache/270-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', output],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, output));
  t.after(() => server.close());
  for (const [id, width, height] of [
    ['desktop', 1280, 800],
    ['landscape', 844, 390],
    ['portrait', 390, 844],
    ['tight', 640, 300],
  ]) {
    const touch = id !== 'desktop';
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
      const body = page.locator('.settle-body');
      await body.waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      assert.equal(await page.locator('#app.rotated').count(), Number(width < height));
      const press = selector =>
        touch ? page.locator(selector).tap() : page.locator(selector).click();
      const next = '.settle-arrow[data-dir="1"]';
      const back = '.settle-arrow[data-dir="-1"]';
      const title = body.locator('.settle-page strong');
      assert.equal(await body.locator('.settle-dots i').count(), 13);
      assert.equal(await body.locator('.settle-family button').count(), 3);
      assert.equal(await body.locator('.settle-own button').count(), 16);
      assert.match(await body.locator('.settle-unknown').innerText(), /还不知道/);
      // 调试从石伯迎门那一户起；桌面把十三页的旧物、旧识和小点逐一核实。
      await press(back);
      if (!touch) {
        for (const [i, origin] of Object.values(ORIGINS).entries()) {
          assert.equal(await title.innerText(), origin.name);
          assert.equal(await body.locator('.settle-friend img').count(), origin.ties.length);
          const picture = body.locator('.settle-picture img');
          assert.equal(await picture.getAttribute('alt'), KEEPSAKES[origin.keepsake].name);
          await picture.evaluate(el => el.decode());
          assert.ok(await picture.evaluate(el => el.naturalWidth > 0));
          assert.equal(await body.locator('.settle-dots i').nth(i).getAttribute('class'), 'here');
          await press(next);
        }
      }
      await press(next);
      await press(next);
      assert.equal(await title.innerText(), ORIGINS['flood-boat'].name);
      assert.equal(await body.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      if (touch) await shot(page, '270-' + id + '-origin.png');

      const family = key => `.settle-family [data-id="${key}"]`;
      const own = key => `.settle-own [data-id="${key}"]`;
      await press(family('brave'));
      for (const key of PAIRS[TEMPERS.brave.pair]) {
        assert.ok(await page.locator(own(key)).isDisabled());
      }
      await press(family('calm'));
      const calm = page.locator(family('calm'));
      assert.equal(await calm.locator('span').innerText(), temperNotes('calm')[2]);
      if (touch) {
        await body.locator('.settle-family').evaluate(el => el.scrollIntoView({ block: 'start' }));
      }
      await press(own('diligent'));
      assert.equal(await page.locator('.settle-own .chosen').innerText(), TEMPERS.diligent.name);
      if (touch) {
        assert.ok(await body.evaluate(el => el.scrollTop > 0));
        await shot(page, '270-' + id + '-family.png');
        await body.evaluate(el => (el.scrollTop = el.scrollHeight));
      }
      await shot(page, '270-' + id + '.png');
      await press('[data-do="originSettle"]');
      await page.locator('[data-kind="greet"]').waitFor();
      assert.deepEqual(await page.evaluate(() => window.__dao.game.ask('growth').origin), {
        origin: 'flood-boat',
        family: 'calm',
        own: 'diligent',
      });
      await press('[data-do="close"]');
      assert.deepEqual(errors, []);
    } finally {
      await page.context().close();
    }
  }

  // 「下一步」的做法说明：在落脚单上看再久也不算数，关掉迎接、能走动了才展开，九秒后收起。
  for (const [id, viewport] of [
    ['desktop', { width: 1280, height: 800 }],
    ['landscape', { width: 844, height: 390 }],
  ]) {
    const touch = id !== 'desktop';
    const context = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch });
    try {
      const page = await context.newPage();
      const press = selector =>
        touch ? page.locator(selector).tap() : page.locator(selector).click();
      const opened = () =>
        page.locator('[data-id="next"]').evaluate(el => el.classList.contains('open'));
      const nextStep = text =>
        page.waitForFunction(
          t => document.querySelector('[data-id="next"] [data-step]')?.dataset.step === t,
          text,
        );
      await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
      await page.locator('.settle-body').waitFor();
      await page.waitForTimeout(10000);
      await press('[data-do="originSettle"]');
      await page.locator('[data-kind="greet"]').waitFor();
      await press('[data-do="close"]');
      await page.waitForTimeout(300);
      assert.equal(await opened(), true, `${id}：能走动时说明应当展开`);
      await shot(page, `next-hint-${id}.png`);
      await page.waitForTimeout(9500);
      assert.equal(await opened(), false, `${id}：九秒后收起`);

      // 做完头一个目标换下一个：桌面再展开一回，手机只亮一行
      await page.evaluate(() => {
        const at = { x: 6, y: 18, dir: 'down' };
        window.__dao.game.dispatch('farm.till', { x: 6, y: 19, at });
      });
      await nextStep('sow');
      await frames(page, 5);
      assert.equal(await opened(), !touch, `${id}：换了目标以后`);
    } finally {
      await context.close();
    }
  }
});
