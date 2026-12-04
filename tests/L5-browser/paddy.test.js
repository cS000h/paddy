import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { root, launch, serve, open, frames, onScreen } from './browser.js';

test('水田交互：键盘与真触控均可割稻、掼稻、舂米，重复割不会再给', async t => {
  const built = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  const server = await serve();
  try {
    for (const touch of [false, true]) {
      const port = server.address().port;
      const { page, errors } = await open(browser, port, {
        viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
        hasTouch: touch,
      });
      try {
        await page.evaluate(() => {
          const { game } = window.__dao;
          while (game.ask('clock').day < 36) {
            const out = game.dispatch('sleep');
            if (!out.ok) throw new Error(out.reason);
          }
          for (const { id } of game.ask('pack').items) {
            const out = game.dispatch('pack.take', { item: id, n: 'all', at: { x: 9, y: 9 } });
            if (!out.ok) throw new Error(out.reason);
          }
        });
        async function use(x, y, px, py, dir) {
          await page.evaluate(
            ([a, b, heading]) => {
              const player = window.__dao.world.scene().player;
              player.px = a * 16 + 8;
              player.py = b * 16 + 13;
              player.face(heading);
              player.sync();
            },
            [px, py, dir],
          );
          await frames(page, 10);
          if (touch) {
            const screen = await onScreen(page, x, y);
            await page.touchscreen.tap(screen.x, screen.y);
            await frames(page, 12);
          } else await page.keyboard.press('e');
        }
        await use(29, 19, 29, 18, 'down');
        await page.waitForFunction(() => window.__dao.game.ask('paddy').sheaves.japonica === 1);
        await use(29, 19, 29, 18, 'down');
        assert.equal(await page.evaluate(() => window.__dao.game.ask('paddy').sheaves.japonica), 1);
        await use(23, 13, 24, 13, 'left');
        await page.waitForFunction(() =>
          window.__dao.game.ask('pack').items.some(i => i.id === 'grain' && i.n === 3),
        );
        await use(23, 14, 24, 14, 'left');
        await page.waitForFunction(() =>
          window.__dao.game
            .ask('pack')
            .items.some(i => (i.id === 'newRice' || i.id === 'newRice.fine') && i.n === 2),
        );
        assert.deepEqual(errors, []);
      } finally {
        await page.context().close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});
