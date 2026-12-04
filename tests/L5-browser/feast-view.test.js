import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { FIRE } from '../../src/content/cook-fire.js';
import { KEY } from '../../src/platform/storage.js';
import { bestFire, must, newGame, settle, stocked, STOVE } from '../helpers.js';
import { root, launch, serve, frames, onScreen, until } from './browser.js';

function afternoon(burnt = false) {
  let g = newGame(burnt ? 9 : 42);
  settle(g);
  while (g.ask('clock').day < 38) must(g, 'sleep');
  g = stocked(g, { newRice: 6, pork: 6, ginger: 6, egg: 6, wood: 12 });
  const recipe = burnt
    ? { items: ['newRice', 'egg'], method: 'fry', servings: 1, at: STOVE }
    : { items: ['newRice', 'pork', 'ginger'], method: 'stew', servings: 3, at: STOVE };
  const best = bestFire(g, recipe);
  const plan = g.ask('cook.preview', recipe).plan;
  const over = best[0][0] + plan.color + 3 * plan.colorLong + FIRE.near + 100;
  const log = burnt ? [...best.filter(([, act]) => act !== 'serve'), [over, 'serve']] : best;
  must(g, 'cook', { ...recipe, log });
  const dish = g.ask('kitchen', STOVE).dishes.at(-1);
  assert.equal(dish.quality, burnt ? 'burnt' : 'great');
  if (burnt) must(g, 'dish.carry', { id: dish.id, at: STOVE });
  else must(g, 'pot.carry', { pot: dish.pot, at: STOVE });
  must(g, 'travel.to', { to: 'tea' });
  let minute = g.ask('clock').minute;
  while (minute < 720) {
    must(g, 'clock.advance', { minutes: Math.min(120, 720 - minute) });
    minute = g.ask('clock').minute;
  }
  return g;
}

test('桌面和手机点长桌上菜与落座；旁观、旧档、看完与跳过', async t => {
  const b = await launch();
  if (!b) return t.skip('本机没有可用的 Chrome');
  t.after(() => b.close());
  const out = '.cache/107-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  const dir = path.join(root, '.cache', '107-shots');
  await mkdir(dir, { recursive: true });
  const g = afternoon();
  const ordinary = newGame(42);
  settle(ordinary);
  must(ordinary, 'travel.to', { to: 'tea' });
  const saved = structuredClone(ordinary.save());
  Object.assign(saved.state.world.people.hero, { x: 12, y: 9, dir: 'down' });
  assert.ok(createGame({ saved }).ask('hero'));
  const results = [];
  for (const touch of [false, true]) {
    const ctx = await b.newContext({
      viewport: touch ? { width: 844, height: 390 } : { width: 1200, height: 750 },
      hasTouch: touch,
    });
    t.after(() => ctx.close());
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const url = 'http://127.0.0.1:' + server.address().port + '/?debug';
    let loaded = saved;
    await p.route('**/feast-fixture', route =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>秋社样本</title>' }),
    );
    const ready = async () => {
      await p.goto(new URL('/feast-fixture', url).href);
      await p.evaluate(
        ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
        [KEY, loaded],
      );
      await p.goto(url);
      await p.waitForFunction(() => window.__dao?.world.scene()?.map?.id === 'tea');
      await p.evaluate(() => {
        const s = window.__dao.world.scene();
        s.cameras.main.stopFollow();
        s.cameras.main.centerOn(12.5 * 16, 9.5 * 16);
      });
      const notice = p.locator('[data-kind="notes"] [data-do="close"]');
      if (await notice.isVisible()) await notice.click();
      await frames(p, 14);
    };
    const capture = async name => {
      await p.evaluate(() => document.fonts.ready.then(() => true));
      await p.screenshot({
        path: path.join(dir, (touch ? 'phone-' : 'desktop-') + name + '.png'),
        animations: 'disabled',
      });
    };
    const tap = async () => {
      const pt = await onScreen(p, 13, 9);
      if (touch) await p.touchscreen.tap(pt.x, pt.y);
      else await p.mouse.click(pt.x, pt.y);
    };
    await ready();
    assert.equal(await p.evaluate(() => window.__dao.world.scene().player.tile.y), 8);
    assert.equal(
      await p.evaluate(
        () =>
          window.__dao.world
            .scene()
            .children.list.filter(s => s.texture?.key?.startsWith('feast:teaBowl')).length,
      ),
      2,
    );
    await capture('1-tea');
    loaded = g.save();
    await ready();
    await p.waitForFunction(() => window.__dao.game.ask('banquet').open);
    assert.equal(
      await p.evaluate(() => {
        const s = window.__dao.world.scene();
        return s.villagers.filter(v => s.feast.seated(v)).length;
      }),
      6,
    );
    await tap();
    await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'), 450);
    assert.equal(await p.evaluate(() => window.__dao.game.ask('banquet').sat), false);
    await capture('2-served');
    await tap();
    await until(p, () => window.__dao.game.ask('banquet').sat);
    await p.waitForFunction(() =>
      window.__dao.world
        .scene()
        .children.list.some(s => s.texture?.key?.startsWith('feast:emptyBowl')),
    );
    await capture('3-eating');
    if (touch) await tap();
    const result = p.locator('[data-kind="feastResult"]');
    await result.waitFor({ timeout: 15000 });
    assert.match(await result.textContent(), /你端上桌.+社饭/);
    assert.match(await result.textContent(), /夸了/);
    await capture('4-result');
    results.push(await p.evaluate(() => window.__dao.game.ask('banquet').result));
    if (!touch) {
      loaded = afternoon(true).save();
      await ready();
      await tap();
      await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'), 450);
      await tap();
      await until(
        p,
        () =>
          window.__dao.world.scene().villagers.some(v => v.emote?.texture?.key === 'emote:sweat'),
        600,
      );
      assert.match(await p.evaluate(() => window.__dao.shell.get().toast?.text), /火跑快了吧/);
      await capture('5-burnt');
      await tap();
      await result.waitFor();
      assert.doesNotMatch(await result.textContent(), /夸了/);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  assert.deepEqual(results[0], results[1]);
});
