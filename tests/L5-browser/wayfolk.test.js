import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'vite';
import { KEY } from '../../src/platform/storage.js';
import { WAYFOLK, WAYFOLK_RULES as R, WAYFOLK_TALK } from '../../src/content/wayfolk.js';
import { newGame, settle } from '../helpers.js';
import { frames, launch, serve, shot, until } from './browser.js';

async function start(browser, port, map, weather = 'sunny', minute = R.morningEnd + 5) {
  const g = newGame(1);
  settle(g);
  const save = structuredClone(g.save());
  const w = save.state.world;
  w.clock.minute = minute;
  w.weather.now = weather;
  const [x, y] = weather === 'sunny' ? [13, 15] : [15, 17];
  Object.assign(w.people.hero, { map, x, y, dir: 'up' });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [KEY, save],
  );
  await page.goto('http://127.0.0.1:' + port + '/?debug');
  await page.waitForFunction(() => window.__dao?.world.scene()?.player);
  await page.evaluate(() => window.__dao.shell.set({ modal: null, toast: null }));
  return page;
}

const sprites = page =>
  page.evaluate(() =>
    window.__dao.world
      .scene()
      .children.list.filter(x => x.name === 'wayfolk' && x.visible)
      .map(s => ({ x: s.x, y: s.y })),
  );

async function advance(page, target) {
  await page.evaluate(minute => {
    const { game, shell } = window.__dao;
    while (game.ask('clock').minute < minute) {
      const minutes = Math.min(120, minute - game.ask('clock').minute);
      const out = game.dispatch('clock.advance', { minutes });
      if (!out.ok) throw Error(out.reason);
    }
    shell.set({ modal: null, toast: null });
  }, target);
  await frames(page, 5);
}

async function cross(page) {
  const x = await page.evaluate(() => {
    const s = window.__dao.world.scene();
    const folk = s.children.list.find(
      o => o.name === 'wayfolk' && o.visible && [-20, 0, 12].every(dx => !s.blocked(o.x + dx, o.y)),
    );
    if (!folk) throw Error('找不到横穿路人的可走路段');
    s.player.stop();
    s.player.px = folk.x - 20;
    s.player.py = folk.y;
    s.player.sync();
    return folk.x;
  });
  await page.keyboard.down('ArrowRight');
  try {
    await until(page, () => {
      const s = window.__dao.world.scene();
      return s.player.dir === 'right' && s.player.moving;
    });
    await frames(page, 30);
    assert.ok(await page.evaluate(mark => window.__dao.world.scene().player.px > mark, x));
  } finally {
    await page.keyboard.up('ArrowRight');
  }
}

async function churnChat(page) {
  return page.evaluate(
    ({ secs, names, close }) => {
      const { shell, world, game } = window.__dao;
      const s = world.scene();
      const folk = s.children.list.find(o => o.name === 'wayfolk' && o.visible);
      const samePlace = () => {
        s.player.stop();
        s.player.px = folk.x;
        s.player.py = folk.y;
        s.player.sync();
      };
      const saw = [];
      const off = shell.subscribe(state => {
        if (names.some(name => state.toast?.text.startsWith(name + '：')))
          saw.push(state.toast.text);
      });
      for (let i = 0; i < 3 && game.ask('clock').minute < close; i++) {
        samePlace();
        s.extras.frame(secs * 1000);
      }
      off();
      return saw;
    },
    { secs: R.every[1] + 1, names: Object.values(WAYFOLK_TALK).map(t => t.name), close: R.close },
  );
}

async function transition(page, minute) {
  return page.evaluate(
    ({ minute, fade }) => {
      const { game, world } = window.__dao;
      const s = world.scene();
      const alphas = () => s.children.list.filter(x => x.name === 'wayfolk').map(x => x.alpha);
      const before = alphas();
      const out = game.dispatch('clock.advance', { minutes: minute - game.ask('clock').minute });
      if (!out.ok) throw Error(out.reason);
      s.extras.frame(0);
      const start = alphas();
      s.extras.frame(fade / 2);
      const midway = alphas();
      s.extras.frame(fade / 2 + 1);
      return { before, start, midway, after: alphas() };
    },
    { minute, fade: R.fade },
  );
}

const journalOpen = page => page.evaluate(() => window.__dao.shell.get().journal);

test('溪边路人会走、不挡路，手记中不说话，夜里和院里看不见', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const out = '.cache/223-browser';
  await build({ logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
  const server = await serve(out);
  t.after(() => server.close());
  const port = server.address().port;
  const creek = await start(browser, port, 'creek', 'sunny', R.morningEnd - 5);
  await frames(creek, 35);
  const arrival = await transition(creek, R.morningEnd);
  const added = WAYFOLK.creek.count[1] - WAYFOLK.creek.count[0];
  assert.deepEqual(arrival.start.slice(-added), Array(added).fill(0));
  assert.deepEqual(arrival.midway.slice(-added), Array(added).fill(0.5));
  assert.deepEqual(arrival.after, Array(WAYFOLK.creek.count[1]).fill(1));
  const initial = await sprites(creek);
  assert.equal(initial.length, WAYFOLK.creek.count[1]);
  await shot(creek, '223-creek-day.png');
  await cross(creek);
  await frames(creek, Math.ceil(60 * (R.linger[1] + 1)));
  assert.notDeepEqual(await sprites(creek), initial, '白天路人动过');
  const journal = creek.getByRole('button', { name: '手记', exact: true });
  assert.equal(await journalOpen(creek), false);
  await journal.click();
  assert.equal(await journalOpen(creek), true);
  assert.ok(await creek.locator('[data-id="journal"]').isVisible());
  assert.deepEqual(await churnChat(creek), []);
  await creek.getByRole('button', { name: '收起手记' }).click();
  assert.equal(await journalOpen(creek), false);
  assert.ok((await churnChat(creek)).length > 0, '同地点收起手记后可听到闲话');

  await advance(creek, R.close - 5);
  await frames(creek, 35);
  const departure = await transition(creek, R.close);
  assert.equal(departure.start.length, WAYFOLK.creek.count[2]);
  assert.ok(departure.start.every(alpha => alpha === 1));
  assert.ok(departure.midway.every(alpha => alpha === 0.5));
  assert.deepEqual(departure.after, []);
  await advance(creek, R.close + 60);
  await frames(creek, 120);
  await shot(creek, '223-creek-night.png');
  await creek.close();

  const rain = await start(browser, port, 'creek', 'drizzle');
  await frames(rain, 45);
  assert.equal((await sprites(rain)).length, WAYFOLK.creek.count[1] * R.wetScale);
  await shot(rain, '223-creek-wet.png');
  await rain.close();

  const tea = await start(browser, port, 'tea');
  await frames(tea, 5);
  assert.equal((await sprites(tea)).length, WAYFOLK.tea.count[1]);
  await shot(tea, '223-tea-day.png');
  await tea.evaluate(() => {
    const { game, world } = window.__dao;
    window.oldFolk = world.scene().children.list.filter(o => o.name === 'wayfolk');
    game.dispatch('travel.to', { to: 'yard' });
  });
  await until(tea, () => window.__dao.world.scene().map.id === 'yard');
  assert.deepEqual(await sprites(tea), []);
  assert.equal(await tea.evaluate(() => window.oldFolk.every(o => !o.scene)), true);
  await tea.close();
});
