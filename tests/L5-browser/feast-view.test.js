import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { feastPlates, feastTableSize } from '../../src/art/feast-table.js';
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

function afternoon(burnt = false, empty = false) {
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
  else if (!empty) must(g, 'pot.carry', { pot: dish.pot, at: STOVE });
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
  const out = '.cache/129-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  const dir = path.join(root, '.cache', '129-shots');
  await mkdir(dir, { recursive: true });
  const g = afternoon();
  const emptyHanded = afternoon(false, true).save();
  const fullTable = afternoon();
  const at = TEA_FEAST_SEATS[0];
  const serveHeld = () =>
    must(fullTable, 'feast.put', { id: fullTable.ask('table').hands[0].id, at });
  serveHeld();
  for (const items of [
    ['newRice', 'egg'],
    ['newRice', 'ginger'],
  ]) {
    must(fullTable, 'travel.to', { to: 'yard' });
    const recipe = { items, method: 'fry', servings: 1, at: STOVE };
    must(fullTable, 'cook', { ...recipe, log: bestFire(fullTable, recipe) });
    const dish = fullTable.ask('kitchen', STOVE).dishes.at(-1);
    must(fullTable, 'dish.carry', { id: dish.id, at: STOVE });
    must(fullTable, 'travel.to', { to: 'tea' });
    serveHeld();
  }
  const ordinary = newGame(42);
  settle(ordinary);
  must(ordinary, 'travel.to', { to: 'tea' });
  const saved = structuredClone(ordinary.save());
  Object.assign(saved.state.world.people.hero, { x: 12, y: 9, dir: 'down' });
  assert.ok(createGame({ saved }).ask('hero'));
  const placeAtFeast = save => {
    const { x, y, dir } = TEA_FEAST_SEATS[1];
    Object.assign(save.state.world.people.hero, { x, y, dir });
  };
  const results = [];
  const picksResults = [];
  for (const touch of [false, true]) {
    const ctx = await b.newContext({
      viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 800 },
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
    const ready = async (follow = false) => {
      await p.goto(new URL('/feast-fixture', url).href);
      await p.evaluate(
        ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
        [KEY, loaded],
      );
      await p.goto(url);
      await p.waitForFunction(() => window.__dao?.world.scene()?.map?.id === 'tea');
      if (!follow)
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
    const tapAt = async (x, y) => {
      const pt = await onScreen(p, x, y);
      if (touch) await p.touchscreen.tap(pt.x, pt.y);
      else await p.mouse.click(pt.x, pt.y);
    };
    const tap = () => tapAt(13, 9);
    const point = (x, y) => tapAt((x - 8) / 16, (y - 8) / 16);
    const bar = p.locator('.feast-bar');
    const stamp = p.locator('[data-id="do"]');
    const confirm = async () => {
      await bar.waitFor();
      if (touch) {
        assert.equal(await stamp.textContent(), '动筷');
        await stamp.tap();
      } else await bar.locator('[data-do="feastConfirm"]').click();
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
    assert.equal(
      await p.evaluate(
        () =>
          window.__dao.world
            .scene()
            .children.list.filter(
              s =>
                s.texture?.key === 'feast:teaCup' || s.texture?.key === 'feast:festivalTeaCounter',
            ).length,
      ),
      0,
    );
    await capture('1-tea');
    loaded = emptyHanded;
    await ready();
    await p.waitForFunction(() => window.__dao.game.ask('banquet').open);
    assert.equal(
      await p.evaluate(() => {
        const s = window.__dao.world.scene();
        return s.villagers.filter(v => s.feast.seated(v)).length;
      }),
      6,
    );
    assert.equal(
      await p.evaluate(() => {
        const table = window.__dao.game.ask('banquet');
        return table.dishes.filter(d => d.common && d.left === d.portions).length;
      }),
      1,
    );
    const fullPot = await p.evaluate(
      () =>
        window.__dao.world.scene().children.list.find(s => s.texture?.key?.startsWith('feast:pot:'))
          ?.texture.key,
    );
    assert.ok(fullPot, '空手赴席也有真实公锅');
    assert.equal(await p.evaluate(() => window.__dao.game.ask('table').hands.length), 0);
    await capture('1-open-without-player-dish');
    loaded = fullTable.save();
    await ready();
    await tap();
    await confirm();
    await until(p, () => window.__dao.game.ask('banquet').sat);
    const count = await p.evaluate(() => {
      const scene = window.__dao.world.scene();
      const sprites = prefix => scene.children.list.filter(s => s.texture?.key?.startsWith(prefix));
      return [
        sprites('feast:pot:').length,
        sprites('feast:dish:').length,
        sprites('feast:dinerBowl').length,
        sprites('feast:teaCup').length,
        sprites('feast:festivalTeaCounter').length,
      ];
    });
    assert.deepEqual(count, [1, 8, 7, 7, 1], '满桌菜、各席饭碗与茶盏都在，壶留在茶摊');
    await capture('full-table');
    loaded = g.save();
    await ready();
    await tap();
    await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'), 450);
    assert.equal(await p.evaluate(() => window.__dao.game.ask('banquet').sat), false);
    await capture('2-served');
    await tap();
    await confirm();
    await until(p, () => window.__dao.game.ask('banquet').sat);
    await p.waitForFunction(() =>
      window.__dao.world
        .scene()
        .children.list.some(s => s.texture?.key?.startsWith('feast:morsel:')),
    );
    await capture('3-eating');
    const smaller = await p.waitForFunction(
      full =>
        window.__dao.world
          .scene()
          .children.list.some(
            s => s.texture?.key?.startsWith('feast:pot:') && s.texture.key !== full,
          ),
      fullPot,
    );
    assert.ok(smaller, '同一口公锅按回放真实减量');
    await capture('3b-pot-depleted');
    if (touch) await tap();
    const result = p.getByRole('dialog', { name: '秋社散席' });
    await result.waitFor({ timeout: 15000 });
    assert.match(await result.locator('.feast-card-name b').textContent(), /社饭/);
    assert.equal(await result.locator('.feast-chip.festive').textContent(), '应景');
    const rule = await p.evaluate(() => window.__dao.game.ask('banquet'));
    const mine = rule.dishes.find(d => d.by === 'hero');
    assert.ok(rule.result.reactions.some(r => r.kind === 'praise'));
    assert.equal(await result.locator('.feast-chip.empty').count(), Number(mine.left === 0));
    assert.match(await result.locator('.feast-card-replies > p').textContent(), /都动了筷/);
    const rows = result.locator('.feast-card-replies li');
    assert.ok((await rows.count()) > 0 && (await rows.count()) <= 3);
    assert.doesNotMatch(await rows.allTextContents().then(r => r.join('')), /社饭/);
    assert.match(await result.locator('.feast-card-foot p').textContent(), /同席尝了/);
    const noScroll = () =>
      result.locator('.sheet').evaluate(el => el.scrollHeight <= el.clientHeight + 1);
    assert.ok(await noScroll(), '宴后卡单屏可见');
    await capture('4-result');
    if (touch) {
      await p.setViewportSize({ width: 640, height: 300 });
      await frames(p, 12);
      assert.ok(await noScroll(), '矮横屏也不需要滚动');
      await capture('5-tight-result');
      await p.setViewportSize({ width: 844, height: 390 });
      await frames(p, 12);
    }
    await result.getByRole('button', { name: '起身' }).click();
    await result.waitFor({ state: 'hidden' });
    results.push(await p.evaluate(() => window.__dao.game.ask('banquet').result));
    if (!touch) {
      loaded = afternoon(true).save();
      await ready();
      await tap();
      await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'), 450);
      await tap();
      await confirm();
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
      assert.match(await result.locator('.feast-card-replies li').textContent(), /火跑快了吧/);
      assert.doesNotMatch(await result.locator('.feast-card-replies').textContent(), /还想吃/);
      await capture('6-burnt-result');
      loaded = afternoon(false, true).save();
      await ready();
      await tap();
      await confirm();
      await until(p, () => window.__dao.game.ask('banquet').sat);
      await tap();
      await result.waitFor();
      assert.match(await result.locator('.feast-card-dish').textContent(), /空手来坐坐/);
      assert.equal(await result.locator('.feast-chip').count(), 0);
      assert.match(await result.locator('.feast-card-foot p').textContent(), /同席尝了/);
      await capture('7-empty-result');
    }
    for (const [id, seat] of TEA_FEAST_SEATS.entries()) {
      loaded = structuredClone(g.save());
      const { x, y, dir, px, py } = seat;
      Object.assign(loaded.state.world.people.hero, { x, y, dir });
      await ready();
      const tapSeat = () => tapAt((px - 8) / 16, (py - 8) / 16);
      await tapSeat();
      await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'));
      assert.equal(await p.evaluate(() => window.__dao.game.ask('banquet').sat), false);
      await tapSeat();
      await confirm();
      await until(p, () => window.__dao.game.ask('banquet').sat);
      const picked = await p.evaluate(() => {
        const { game, world } = window.__dao;
        const { x, y, dir } = game.ask('hero');
        return {
          seat: game.ask('banquet').result.playerSeat,
          at: { x, y, dir },
          tile: world.scene().player.tile,
        };
      });
      assert.deepEqual(picked, { seat: id, at: { x, y, dir }, tile: { x, y } });
    }
    loaded = structuredClone(emptyHanded);
    loaded.state.world.vitals.hero.thirst = 75;
    const nearEmpty = loaded.state.world.banquet.dishes[0];
    const lastDish = loaded.state.world.banquet.dishes[1];
    nearEmpty.left = 2;
    lastDish.left = 1;
    if (touch) await p.setViewportSize({ width: 640, height: 300 });
    placeAtFeast(loaded);
    await ready(true);
    await tapAt(11, 11);
    await bar.waitFor();
    if (touch) assert.ok(await p.locator('#app.compact.narrow').count());
    assert.equal(await p.evaluate(() => window.__dao.game.ask('banquet').sat), false);
    const original = await p.evaluate(() => window.__dao.game.save());
    if (!touch) {
      await p.keyboard.press('Escape');
      await bar.waitFor({ state: 'hidden' });
      assert.deepEqual(await p.evaluate(() => window.__dao.game.save()), original);
      await tapAt(11, 11);
      await bar.waitFor();
    }
    await frames(p, 12);
    const tableSeparation = await p.evaluate(
      ({ x, y, rx, originY, height }) => {
        const camera = window.__dao.world.scene().cameras.main;
        const { worldView, zoom } = camera;
        const table = {
          left: (x - rx - worldView.x) * zoom,
          right: (x + rx - worldView.x) * zoom,
          top: (y - originY - worldView.y) * zoom,
          bottom: (y + height - originY - worldView.y) * zoom,
        };
        const r = document.querySelector('.feast-bar').getBoundingClientRect();
        return {
          tabletop: table.bottom,
          bar: r.top,
          separated:
            r.top >= table.bottom ||
            r.bottom <= table.top ||
            r.right <= table.left ||
            r.left >= table.right,
        };
      },
      { ...TEA_FEAST_CENTER, ...feastTableSize },
    );
    assert.ok(tableSeparation.separated, JSON.stringify(tableSeparation));
    assert.equal(await p.locator('.feast-tag:visible').count(), 0);
    await capture('10-initial');
    const starting = await p.evaluate(() => {
      const scene = window.__dao.world.scene();
      const dots = scene.add.image(220, 150, 'emote:dots').setName('feast-test-dots');
      return scene.children.list
        .filter(v => /^feast:(pot|dish):/.test(v.texture?.key))
        .map(v => [v.texture.key, v.x, v.y]);
    });
    await frames(p, 4);
    const dotsVisible = () =>
      p.evaluate(
        () =>
          window.__dao.world
            .scene()
            .children.list.filter(v => v.texture?.key === 'emote:dots' && v.visible).length,
      );
    assert.equal(await dotsVisible(), 0);
    const { x: tableX, y: tableY } = TEA_FEAST_CENTER;
    await point(tableX, tableY - 5);
    const tag = p.locator('.feast-tag');
    assert.match(await tag.textContent(), /见底/);
    const available = await p.evaluate(() => {
      const s = window.__dao.world.scene();
      const seated = s.villagers
        .filter(v => s.feast.seated(v))
        .map(v => v.id)
        .sort();
      const badges = s.children.list
        .filter(v => v.texture?.key === 'feast-bowl:offer')
        .map(v => v.name.slice('feast-bowl:'.length))
        .sort();
      const target = s.villagers.filter(v => seated.includes(v.id)).sort((a, b) => b.px - a.px)[0];
      const pose = s.children.getByName('feast-bowl:' + target.id);
      return {
        seated,
        badges,
        to: target.id,
        x: target.px,
        y: target.py - 8,
        bowl: { x: pose.x, y: pose.y },
      };
    });
    assert.ok(available.seated.length > 0 && available.seated.length < TEA_FEAST_SEATS.length);
    assert.deepEqual(available.badges, available.seated);
    await point(available.x, available.y);
    assert.equal(await bar.locator('.feast-bar-gift [data-solid=true]').count(), 1);
    await point(available.bowl.x, available.bowl.y);
    assert.equal(await bar.locator('.feast-bar-gift [data-solid=true]').count(), 0);
    await point(available.bowl.x, available.bowl.y);
    assert.deepEqual(
      await p.evaluate(() =>
        window.__dao.world
          .scene()
          .children.list.filter(v => v.texture?.key?.startsWith('feast-bowl:'))
          .map(v => v.texture.key),
      ),
      ['feast-bowl:given'],
    );
    const [dx, dy] = feastPlates[0];
    await point(tableX + dx, tableY + dy);
    assert.match(await tag.textContent(), /末一口/);
    await frames(p, 4);
    const anchors = await p.evaluate(start => {
      const scene = window.__dao.world.scene();
      const list = scene.children.list;
      const same = (a, b) => a.texture?.key === b[0] && a.x === b[1];
      const lifted = list.filter(v => start.some(d => same(v, d) && v.y === d[2] - 2));
      const dish = lifted.find(v => v.texture.key.startsWith('feast:dish:'));
      const { worldView, zoom } = scene.cameras.main;
      const x = (dish.x + (12 - dish.width * dish.originX) * dish.scaleX - worldView.x) * zoom;
      const y = (dish.y + (7 - dish.height * dish.originY) * dish.scaleY - worldView.y) * zoom;
      const tail = document.querySelector('.feast-tag i').getBoundingClientRect();
      const tag = document.querySelector('.feast-tag').getBoundingClientRect();
      const hud = document.querySelector('#ui > .left').getBoundingClientRect();
      return {
        lifted: lifted.length,
        error: Math.hypot(tail.left - x, tail.top - y),
        inBounds:
          tag.left >= 0 && tag.right <= innerWidth && tag.top >= 0 && tag.bottom <= innerHeight,
        hudClear: tag.left >= hud.right || tag.top >= hud.bottom || tag.right <= hud.left,
        seals: list
          .filter(v => v.name.startsWith('feast-seal:'))
          .map(v => v.texture.key.split(':')[1]),
        barSeals: [...document.querySelectorAll('.feast-slot [data-solid=true]')].map(
          v => v.dataset.seal,
        ),
      };
    }, starting);
    assert.equal(anchors.lifted, 2);
    assert.ok(anchors.error <= 2, JSON.stringify(anchors));
    assert.ok(anchors.inBounds && anchors.hudClear, JSON.stringify(anchors));
    assert.deepEqual(anchors.seals.sort(), anchors.barSeals.sort());
    assert.equal(await dotsVisible(), 0);
    await frames(p, 18);
    await capture('11-picked');
    if (touch) await confirm();
    else await p.keyboard.press('Space');
    await until(p, () => window.__dao.game.ask('banquet').sat);
    assert.ok((await dotsVisible()) > 0);
    const chosen = await p.evaluate(() => window.__dao.game.ask('banquet').result);
    assert.deepEqual(
      chosen.eaten.map(d => d.id),
      [nearEmpty.id, lastDish.id],
    );
    assert.equal(chosen.meals[available.to][0].id, nearEmpty.id);
    if (touch) await tap();
    await result.waitFor({ timeout: 15000 });
    picksResults.push(await p.evaluate(() => window.__dao.game.ask('banquet').result));
    assert.deepEqual(picksResults.at(-1), chosen);

    loaded = structuredClone(emptyHanded);
    const dryWorld = loaded.state.world;
    dryWorld.vitals.hero.thirst = 0;
    dryWorld.vitals.hero.hunger = 100;
    const reference = createGame({ saved: loaded });
    must(reference, 'feast.sit', { at: TEA_FEAST_SEATS[1] });
    const first = reference.ask('banquet').result.eaten[0].id;
    for (const dish of dryWorld.banquet.dishes) dish.fulls.fill(dish.id === first ? 12 : 0);
    const direct = createGame({ saved: loaded });
    placeAtFeast(loaded);
    await ready(true);
    await tapAt(11, 11);
    await bar.waitFor();
    assert.doesNotMatch(await bar.textContent(), /口干|点菜盘挑菜/);
    assert.ok(
      await p.evaluate(() => !!window.__dao.world.scene().children.getByName('feast-tea-steam')),
    );
    const at = await p.evaluate(() => window.__dao.world.scene().at());
    must(direct, 'feast.sit', { at });
    assert.equal(direct.ask('banquet').result.eaten[0].id, first);
    assert.equal(direct.ask('body').stuffed, 0);
    await confirm();
    await until(p, () => window.__dao.game.ask('banquet').sat);
    assert.deepEqual(
      await p.evaluate(() => window.__dao.game.ask('banquet').result),
      direct.ask('banquet').result,
    );
    assert.equal(await p.evaluate(() => window.__dao.game.ask('body').stuffed), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(picksResults[0], picksResults[1]);
});
