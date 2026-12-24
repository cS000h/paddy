// L5-17：掌火前校验、空动作面板提示、手里的东西没了就松手、矮屏及竖屏旋转态下全村地图完整显示。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { root, launch, serve, open, until, tap, frames } from './browser.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { SEARCH_KINDS } from '../../src/content/search.js';

const outDir = path.join(root, '.cache', 'test-small-fixes');

test('掌火前校验体力、空棋桌提示、东西没了就松手、矮屏与旋转态全村地图不裁切', async t => {
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  const server = await serve(outDir);
  const port = server.address().port;
  try {
    // 1 & 2：640×300 下测体力不足点掌火与空棋桌面板
    const held = await open(browser, port, { viewport: { width: 640, height: 300 } });
    const p = held.page;

    // 消耗体力到不够做一锅饭（先在菜地锄地、浇水，再去溪边翻几处野货）
    const creekSpots = MAPS.creek.objects
      .filter(([k]) => SEARCH_KINDS[k])
      .map(([, x, y]) => {
        const d = [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ].find(([dx, dy]) => walkable(MAPS.creek, x + dx, y + dy));
        return d ? { spot: { x, y }, at: { x: x + d[0], y: y + d[1] } } : null;
      })
      .filter(Boolean);
    const well = MAPS.yard.objects.find(([k]) => k === 'well');
    const leftEnergy = await p.evaluate(
      ({ spots, w, h, wellAt }) => {
        const { game } = window.__dao;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (game.ask('hero').energy < 4) break;
            game.dispatch('farm.till', { x, y, at: { x, y } });
          }
        }
        for (const q of game.ask('farm.plots', 'yard')) {
          if (game.ask('hero').energy < 4) break;
          const r = game.dispatch('farm.water', { x: q.x, y: q.y, at: { x: q.x, y: q.y } });
          if (!r.ok && wellAt) {
            game.dispatch('farm.refill', {
              x: wellAt.x,
              y: wellAt.y,
              at: { x: wellAt.x, y: wellAt.y + 1 },
            });
            game.dispatch('farm.water', { x: q.x, y: q.y, at: { x: q.x, y: q.y } });
          }
        }
        if (game.ask('hero').energy >= 4) {
          game.dispatch('travel.to', { to: 'creek' });
          for (const s of spots) {
            if (game.ask('hero').energy < 4) break;
            game.dispatch('search', s);
          }
          game.dispatch('travel.to', { to: 'yard' });
        }
        return game.ask('hero').energy;
      },
      {
        spots: creekSpots,
        w: MAPS.yard.width,
        h: MAPS.yard.height,
        wellAt: well ? { x: well[1], y: well[2] } : null,
      },
    );
    assert.ok(leftEnergy < 4, `体力应已耗尽到 < 4，当前：${leftEnergy}`);
    await until(p, () => window.__dao.world.scene().map.id === 'yard');
    await frames(p, 10);

    // 走到院里灶台前打开灶台
    const stove = MAPS.yard.objects.find(([k]) => k === 'stove');
    await tap(p, stove[1], stove[2]);
    await until(p, () => window.__dao.shell.get().modal?.kind === 'kitchen');
    await p.locator('[data-do="cookPick"]').first().click();
    await p.locator('[data-do="cookHeat"]').click();
    await p.waitForTimeout(300);

    assert.equal(await p.evaluate(() => window.__dao.shell.get().modal?.kind), 'kitchen');
    const toast = await p.evaluate(() => window.__dao.shell.get().toast?.text || '');
    assert.match(toast, /太累了/);
    await p.locator('[data-do="close"]').click();

    // 2. 走到茶摊棋桌，在没有可做事项的时候打开它
    await p.evaluate(() => {
      const { game } = window.__dao;
      game.dispatch('travel.to', { to: 'tea' });
      game.dispatch('clock.advance', { minutes: 120 });
    });
    await until(p, () => window.__dao.world.scene().map.id === 'tea');
    await frames(p, 10);
    const chess = MAPS.tea.objects.find(([, , , d]) => d?.label === '棋桌');
    await tap(p, chess[1], chess[2]);
    await until(p, () => window.__dao.shell.get().modal?.kind === 'activity');
    const sheetText = await p.locator('.sheet').textContent();
    assert.match(sheetText, /眼下没有可以做的事/);
    assert.match(sheetText, /这会儿没什么可做/);
    await p.locator('[data-do="close"]').click();
    assert.deepEqual(held.errors, []);

    // 3. 拿在手里的东西没了就松手：以后再得到同一样，不点它就不该又拿着
    const grip = await open(browser, port, { viewport: { width: 1280, height: 800 } });
    const g = grip.page;
    const hand = () =>
      g.evaluate(() => {
        const { shell, game, world } = window.__dao;
        const cake = game.ask('pack', world.heroAt()).slots.find(s => s.key === 'cake');
        return { held: shell.get().held, hint: shell.get().hint?.text ?? '', cakes: cake?.n ?? 0 };
      });
    const act = (type, input = {}) =>
      g.evaluate(
        ([t, i]) => window.__dao.game.dispatch(t, { ...i, at: window.__dao.world.heroAt() }),
        [type, input],
      );
    await g.evaluate(() => window.__dao.intents.emit('hold', { key: 'cake' }));
    await frames(g, 5);
    const start = await hand();
    assert.equal(start.held, 'cake');
    assert.ok(start.cakes >= 2, '开局至少两块米糕');
    assert.equal((await act('eat', { item: 'cake' })).ok, true);
    await frames(g, 5);
    assert.equal((await hand()).held, 'cake', '还剩一块，手里接着拿');
    assert.equal((await act('pack.take', { item: 'cake', n: 'all' })).ok, true);
    await frames(g, 5);
    const gone = await hand();
    assert.equal(gone.cakes, 0);
    assert.equal(gone.held, null, '全收进橱柜，手里就空了');
    assert.equal((await act('pack.put', { item: 'cake', n: 1 })).ok, true);
    await frames(g, 5);
    const again = await hand();
    assert.equal(again.cakes, 1);
    assert.equal(again.held, null, '没点它，不该自己又拿着');
    assert.doesNotMatch(again.hint, /吃米糕/);
    assert.deepEqual(grip.errors, []);

    // 4. 700×300、640×300 横屏与 360×640 竖持旋转态下，全村地图每个地点都在 .sheet 内
    const viewports = [
      { viewport: { width: 700, height: 300 } },
      { viewport: { width: 640, height: 300 } },
      { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true },
    ];
    for (const opts of viewports) {
      const h = await open(browser, port, opts);
      const hp = h.page;
      await hp.locator('[data-do="map"]').click();
      await hp.waitForSelector('.atlas .place', { timeout: 10000 });
      const check = await hp.evaluate(() => {
        const s = document.querySelector('.sheet').getBoundingClientRect();
        const places = [...document.querySelectorAll('.atlas .place')].map(el => {
          const r = el.getBoundingClientRect();
          return {
            name: el.textContent.trim(),
            ok:
              r.left >= s.left - 1 &&
              r.top >= s.top - 1 &&
              r.right <= s.right + 1 &&
              r.bottom <= s.bottom + 1,
          };
        });
        return { places, count: places.length };
      });
      assert.ok(check.count > 0);
      assert.deepEqual(
        check.places.filter(x => !x.ok),
        [],
        `视口 ${JSON.stringify(opts.viewport)} 有地点超出 .sheet`,
      );
      assert.deepEqual(h.errors, []);
    }
  } finally {
    await browser.close();
    server.close();
  }
});
