import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { KEY } from '../../src/platform/storage.js';
import { bestFire, must, newGame, settle, stocked, STOVE } from '../helpers.js';
import { root, launch, serve, frames, shot, tap, until } from './browser.js';

const GUEST = 'passer.gourmet';

function eve() {
  let game = newGame(42);
  settle(game);
  while (game.ask('clock').day < 37) must(game, 'sleep');
  game = stocked(game, { newRice: 3, pork: 3, ginger: 3, wood: 3 });
  const saved = structuredClone(game.save());
  // 固定秋社前夜的预报和种子，让清早抽到老食客和采药人；tests/L2-rules/passers.test.js 也核对这份准备。过客抽签规则改动后要重新找种子。
  saved.state.world.weather.tomorrow = 'cloudy';
  saved.state.world.meta.seed = 1100098424;
  game = createGame({ saved, debug: true });
  must(game, 'sleep');
  assert.deepEqual(
    game.save().state.world.passers.today.map(p => p.id),
    ['gourmet', 'herbseller'],
  );
  const recipe = { items: ['newRice', 'pork', 'ginger'], method: 'stew', servings: 1, at: STOVE };
  return { saved, recipe: { ...recipe, log: bestFire(game, recipe) } };
}

const heading = () => {
  const s = window.__dao.world.scene();
  const guest = s.extras.allWalkers().find(v => v.id === 'passer.gourmet');
  return guest && { moving: guest.moving, tile: guest.tile };
};

const visibleCaption = (p, selector) =>
  p.waitForFunction(sel => {
    const node = document.querySelector(sel);
    return !!node && Number(getComputedStyle(node).opacity) >= 0.9;
  }, selector);

async function travel(page, to) {
  const out = await page.evaluate(to => window.__dao.game.dispatch('travel.to', { to }), to);
  assert.ok(out.ok, out.reason);
  await until(page, `window.__dao.world.scene().map.id === "${to}"`);
}

async function checkFeastPasser(browser, port, touch) {
  const device = touch ? 'phone' : 'desktop';
  const viewport = touch ? { width: 640, height: 300 } : { width: 1280, height: 800 };
  const context = await browser.newContext({ viewport, hasTouch: touch });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  try {
    const { saved, recipe } = eve();
    await page.addInitScript(
      ([key, data]) => {
        if (!sessionStorage.getItem('fixture')) localStorage.setItem(key, JSON.stringify(data));
        sessionStorage.setItem('fixture', '1');
      },
      [KEY, saved],
    );
    await page.goto('http://127.0.0.1:' + port + '/?debug');
    await page.waitForFunction(() => window.__dao?.world.scene()?.player);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const prepared = await page.evaluate(recipe => {
      const { game, shell } = window.__dao;
      const run = (cmd, data) => {
        const out = game.dispatch(cmd, data);
        if (!out.ok) throw new Error(cmd + ': ' + out.reason);
      };
      run('sleep');
      shell.set({ modal: null });
      run('cook', recipe);
      const plate = game.ask('kitchen', recipe.at).dishes.at(-1);
      run('dish.carry', { id: plate.id, at: recipe.at });
      while (game.ask('clock').minute < 710)
        run('clock.advance', { minutes: Math.min(120, 710 - game.ask('clock').minute) });
      return game.ask('clock').day;
    }, recipe);
    assert.equal(prepared, 38);
    await page.locator('.award').waitFor({ state: 'detached' });
    await travel(page, 'tea');
    await page.evaluate(() => {
      const { world, game, shell } = window.__dao;
      shell.set({ toast: null });
      const spoken = [];
      window.passerSpeech = spoken;
      shell.subscribe(({ toast }) => {
        if (!toast?.who || spoken.some(t => t.id === toast.id)) return;
        const actor = world
          .scene()
          .extras.allWalkers()
          .find(v => v.id === toast.who);
        spoken.push({ ...toast, mark: actor?.emote?.texture.key });
      });
      const s = world.scene();
      s.cameras.main.stopFollow();
      s.cameras.main.centerOn(245, 247);
      game.dispatch('clock.advance', { minutes: 10 });
    });
    await frames(page, 30);
    const visitor = await page.evaluate(heading);
    assert.ok(visitor?.moving && visitor.tile.y > 14);
    await shot(page, '159-' + device + '-arrive.png');

    const caption = '.caption.head[data-who="' + GUEST + '"]';
    await until(page, () => {
      const s = window.__dao.world.scene();
      const guest = s.extras.allWalkers().find(v => v.id === 'passer.gourmet');
      return guest?.tile.x === 16 && guest.tile.y === 14 && !guest.path.length;
    });
    await frames(page, 5);
    const spoken = await page.evaluate(() => window.passerSpeech);
    assert.ok(
      spoken.some(t => t.who === GUEST && /秋社/.test(t.text)),
      JSON.stringify(spoken),
    );

    // 换地图后，等候中的过客直接留在原处，同行程不重演进场。
    await travel(page, 'yard');
    await travel(page, 'tea');
    const returned = await page.evaluate(() => {
      const s = window.__dao.world.scene();
      const guest = s.extras.allWalkers().find(v => v.id === 'passer.gourmet');
      return { tile: guest?.tile, moving: guest?.moving };
    });
    assert.deepEqual(returned, { tile: { x: 16, y: 14 }, moving: false });

    await tap(page, 16, 14);
    const modal = page.locator('[data-kind="visitor"]');
    await until(page, () => window.__dao.shell.get().modal?.id === 'passer.gourmet');
    await modal.locator('[data-do="encounterMenu"]').first().click();
    await modal.locator('[data-do="encounterPick"][data-key="0.0"]').click();
    await page.evaluate(() => window.__dao.shell.set({ toast: null }));
    await page.evaluate(id => {
      const s = window.__dao.world.scene();
      const guest = s.extras.allWalkers().find(v => v.id === id);
      s.cameras.main.stopFollow();
      s.cameras.main.centerOn(guest.px, guest.py - 12);
    }, GUEST);
    await page.waitForFunction(id => !!window.__dao.world.headOnScreen(id), GUEST);
    await modal.locator('[data-do="encounterPick"][data-key="1.0"]').click();
    assert.ok(
      await page.evaluate(
        id => window.__dao.game.ask('passers').find(v => v.id === id)?.done,
        GUEST,
      ),
    );
    await modal.locator('[data-do="close"]').last().click();
    await frames(page, 4);
    await visibleCaption(page, caption).catch(async error => {
      const detail = await page.evaluate(
        id => ({
          head: window.__dao.world.headOnScreen(id),
          modal: window.__dao.shell.get().modal?.kind,
          spoken: window.passerSpeech,
          captions: [...document.querySelectorAll('.caption')].map(n => n.textContent),
        }),
        GUEST,
      );
      throw new Error(device + ' ' + JSON.stringify(detail), { cause: error });
    });
    assert.match(await page.locator(caption).textContent(), /谢/);
    const thanks = await page.evaluate(
      id => window.passerSpeech.find(t => t.who === id && t.text.includes('谢')),
      GUEST,
    );
    assert.equal(thanks?.mark, 'emote:heart');
    await shot(page, '159-' + device + '-thanks.png');

    // 暂时将这位说话人移出取景范围，确认同一个查询 id 能在底栏补上姓名。
    await page.evaluate(() => {
      const s = window.__dao.world.scene();
      s.cameras.main.stopFollow();
      s.cameras.main.setZoom(5).centerOn(42, 42);
    });
    await page
      .locator('.caption.band')
      .filter({ hasText: /^老食客：.*谢/ })
      .waitFor();
    await page.evaluate(() => {
      const s = window.__dao.world.scene();
      s.fit();
      s.cameras.main.stopFollow();
      s.cameras.main.centerOn(285, 150);
    });
    await until(page, () => {
      const s = window.__dao.world.scene();
      const guest = s.extras.allWalkers().find(v => v.id === 'passer.gourmet');
      return (
        guest?.sprite.texture.key.startsWith('feast:passer:') &&
        !window.__dao.game
          .ask('banquet')
          .seats.some(seat => seat.x === guest.tile.x && seat.y === guest.tile.y)
      );
    });
    await page.waitForFunction(() =>
      window.__dao.world
        .scene()
        .extras.allWalkers()
        .some(v => v.id === 'passer.gourmet' && v.sprite.texture.key.endsWith(':bite')),
    );
    await shot(page, '159-' + device + '-eat.png');

    await until(page, () => {
      const s = window.__dao.world.scene();
      const guest = s.extras.allWalkers().find(v => v.id === 'passer.gourmet');
      return guest?.emote?.texture.key === 'emote:flower' && guest.tile.y <= 7;
    });
    await shot(page, '159-' + device + '-watch.png');
    await until(page, () => {
      const s = window.__dao.world.scene();
      return !s.extras.allWalkers().some(v => v.id === 'passer.gourmet');
    });
    const gone = await page.evaluate(id => {
      const s = window.__dao.world.scene();
      const person = window.__dao.game.ask('passers').find(v => v.id === id);
      return {
        done: person?.done,
        target: s.extras.visitorAt(16, 14)?.id ?? null,
        pixel: s.extras.visitorNearPixel(16 * 16 + 8, 14 * 16 + 9)?.id ?? null,
      };
    }, GUEST);
    assert.deepEqual(gone, { done: true, target: null, pixel: null });
    await tap(page, 16, 14);
    await until(page, () => {
      const at = window.__dao.world.heroAt();
      return at.x === 16 && at.y === 14 && !window.__dao.shell.get().modal;
    });
    if (!touch) {
      await page.evaluate(key => {
        localStorage.setItem(key, JSON.stringify(window.__dao.game.save()));
      }, KEY);
      await page.reload();
      await until(page, () => {
        const s = window.__dao?.world.scene();
        if (!s?.extras || !s.feast.open()) return false;
        const guests = s.extras.allWalkers();
        const other = guests.find(v => v.id === 'passer.herbseller');
        return (
          !guests.some(v => v.id === 'passer.gourmet') &&
          other?.tile.x === 12 &&
          other.tile.y === 15 &&
          !other.moving
        );
      });
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

test('秋社过客循香走来、接碗道谢、坐下吃完并离场，离场后原处可走', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const out = '.cache/159-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  for (const touch of [false, true]) await checkFeastPasser(browser, server.address().port, touch);
});
