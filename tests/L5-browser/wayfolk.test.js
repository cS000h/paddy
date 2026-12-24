import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'vite';
import { KEY } from '../../src/platform/storage.js';
import { WAYFOLK, WAYFOLK_RULES as R, WAYFOLK_TALK } from '../../src/content/wayfolk.js';
import { newGame, settle } from '../helpers.js';
import { launch, serve, shot, until } from './browser.js';

async function start(browser, port, map, minute, weather = 'sunny') {
  const g = newGame(1);
  settle(g);
  const save = structuredClone(g.save());
  const w = save.state.world;
  w.clock.minute = minute;
  w.weather.now = weather;
  const [x, y] = weather === 'sunny' ? [15, 16] : [16, 14];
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

const match = (a, b) => a.x === b.x && a.y === b.y;

async function visit(page) {
  return page.evaluate(() => {
    const s = window.__dao.world.scene();
    const folk = () => s.children.list.filter(o => o.name === 'wayfolk' && o.visible);
    s.extras.frame(0);
    const f = folk()[0];
    const tile = ({ x, y }) => ({ x: Math.floor(x / 16), y: Math.floor(y / 16) });
    const entry = f.getData('wayfolkGate');
    const first = { phase: f.getData('wayfolkPhase'), ...tile(f) };
    let stop, stays, exit;
    for (let i = 0; i < 500 && f.scene; i++) {
      s.extras.frame(100);
      if (!f.scene) break;
      if (!stop && f.getData('wayfolkPhase') === 'stop') {
        stop = tile(f);
        const pose = f.frame.name;
        s.extras.frame(500);
        stays =
          f.getData('wayfolkPhase') === 'stop' &&
          f.frame.name === pose &&
          tile(f).x === stop.x &&
          tile(f).y === stop.y;
      }
      if (f.getData('wayfolkPhase') === 'fade') exit = tile(f);
    }
    return { entry, first, stop, stays, exit, destroyed: !f.scene };
  });
}

async function cross(page) {
  const x = await page.evaluate(() => {
    const s = window.__dao.world.scene();
    let folk;
    for (let i = 0; !folk && i < 1000; i++) {
      s.extras.frame(100);
      folk = s.children.list.find(
        o =>
          o.name === 'wayfolk' &&
          o.getData('wayfolkPhase') === 'stop' &&
          // 给溪边东侧路口留余量，免得两次检查之间已经换图。
          o.x < 20 * 16 &&
          [-20, 0, 12].every(dx => !s.blocked(o.x + dx, o.y)),
      );
    }
    if (!folk) throw Error('找不到横穿路人的可走路段');
    s.player.stop();
    s.player.px = folk.x - 20;
    s.player.py = folk.y;
    s.player.sync();
    return folk.x;
  });
  await page.keyboard.down('ArrowRight');
  try {
    await until(
      page,
      `window.__dao.world.scene().map.id === 'creek' &&
        window.__dao.world.scene().player.px > ${x}`,
      1200,
    );
  } finally {
    await page.keyboard.up('ArrowRight');
  }
}

async function churnChat(page) {
  return page.evaluate(
    names => {
      const { shell, world } = window.__dao;
      const s = world.scene();
      const saw = [];
      const off = shell.subscribe(state => {
        if (names.some(name => state.toast?.text.startsWith(name + '：')))
          saw.push(state.toast.text);
      });
      for (let i = 0; i < 450 && !saw.length; i++) {
        const f = s.children.list.find(o => o.name === 'wayfolk');
        if (f) {
          s.player.stop();
          s.player.px = f.x;
          s.player.py = f.y;
          s.player.sync();
        }
        s.extras.frame(250);
      }
      off();
      return saw;
    },
    [WAYFOLK_TALK.local, WAYFOLK_TALK.guest],
  );
}

async function closeRoad(page) {
  return page.evaluate(close => {
    const { game, world } = window.__dao;
    const s = world.scene();
    const folk = () => s.children.list.filter(o => o.name === 'wayfolk' && o.visible);
    while (game.ask('clock').minute < close) {
      const minutes = Math.min(120, close - game.ask('clock').minute);
      if (!game.dispatch('clock.advance', { minutes }).ok) throw Error('不能推进到收摊');
    }
    const before = folk().length;
    s.extras.frame(0);
    const phases = folk().map(o => o.getData('wayfolkPhase'));
    for (let i = 0; i < 250 && folk().length; i++) s.extras.frame(100);
    return { before, phases, after: folk().length };
  }, R.close);
}

async function stagePhoto(page, needsBowl = false) {
  return page.evaluate(needsBowl => {
    const s = window.__dao.world.scene();
    const folk = () => s.children.list.filter(o => o.name === 'wayfolk' && o.visible);
    const stopped = () => folk().filter(o => o.getData('wayfolkPhase') === 'stop');
    for (let i = 0; i < 800; i++) {
      s.extras.frame(100);
      if (!stopped().length) continue;
      if (needsBowl && !s.children.list.some(o => o.visible && o.texture?.key === 'held:bowl_held'))
        continue;
      return {
        count: folk().length,
        stops: stopped().map(o => ({ x: Math.floor(o.x / 16), y: Math.floor(o.y / 16) })),
      };
    }
    throw Error('没有路人在事由点停下来');
  }, needsBowl);
}

test('路人从入口进、顺路做事再走，手记禁话，雨天减员，夜间走光', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const out = '.cache/223-browser';
  await build({ logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
  const server = await serve(out);
  t.after(() => server.close());
  const port = server.address().port;
  for (const [map, hour] of [
    ['tea', 12],
    ['market', 15],
  ]) {
    const page = await start(browser, port, map, hour * 60 - 10);
    const target = await page.evaluate(() => {
      const { world, game, intents } = window.__dao;
      const s = world.scene();
      const id = 'v_1';
      const walker = () => s.extras.allWalkers().find(w => w.id === id);
      if (walker()) throw Error('换站前已在图内');
      game.dispatch('clock.advance', { minutes: 10 });
      const pos = game.ask('visitors.positions').find(p => p.id === id);
      for (let i = 0; i < 250; i++) {
        s.extras.frame(50);
        const w = walker();
        if (!w || !w.path.length || w.tile.x > 19) continue;
        if (Math.abs(w.tile.x - pos.x) < 3) throw Error('过客已经走到落脚点');
        intents.emit('tap', { x: w.px, y: w.py - 6 });
        return pos;
      }
      throw Error('没看到过客从路口走来');
    });
    await page.locator('[data-do="encounterMenu"]').first().click({ timeout: 10000 });
    assert.ok(await page.locator('[data-do="encounterPick"][data-key="listen"]').isVisible());
    await page.locator('[data-do="close"]').first().click();
    await page.evaluate(() => {
      const s = window.__dao.world.scene();
      for (let i = 0; i < 22; i++) s.extras.frame(50);
    });
    await shot(page, '236-' + map + '.png');
    const arrived = await page.evaluate(pos => {
      const s = window.__dao.world.scene();
      for (let i = 0; i < 500; i++) {
        s.extras.frame(50);
        const w = s.extras.allWalkers().find(w => w.id === pos.id);
        if (w && !w.path.length && w.tile.x === pos.x && w.tile.y === pos.y) return true;
      }
      return false;
    }, target);
    assert.ok(arrived, '关掉接话菜单以后走完余下的路');
    await page.close();
  }
  const creek = await start(browser, port, 'creek', 7 * 60);
  const photo = await stagePhoto(creek);
  assert.ok(photo.stops.some(p => WAYFOLK.creek.stops.some(stop => match(p, stop))));
  await shot(creek, '223-creek-morning.png');
  await creek.close();

  const day = await start(browser, port, 'creek', R.morningEnd + 5);
  const trip = await visit(day);
  assert.equal(trip.first.phase, 'enter');
  assert.ok(WAYFOLK.creek.gates.some(g => match(g, trip.entry)));
  assert.ok(WAYFOLK.creek.stops.some(p => match(p, trip.stop)));
  assert.ok(trip.stays && trip.destroyed);
  assert.ok(WAYFOLK.creek.gates.some(g => match(g, trip.exit)));
  assert.ok(!match(trip.entry, trip.exit));
  await cross(day);
  const journal = day.getByRole('button', { name: '手记', exact: true });
  await journal.click();
  assert.equal(await day.evaluate(() => window.__dao.shell.get().journal), true);
  assert.deepEqual(await churnChat(day), []);
  await day.getByRole('button', { name: '收起手记' }).click();
  assert.equal(await day.evaluate(() => window.__dao.shell.get().journal), false);
  assert.ok((await churnChat(day)).length > 0, '收起手记后，同一场景能听到路人');
  const closed = await closeRoad(day);
  assert.ok(closed.before > 0 && closed.phases.every(p => p === 'leave' || p === 'fade'));
  assert.equal(closed.after, 0);
  await day.close();

  const rain = await start(browser, port, 'creek', R.morningEnd + 5, 'drizzle');
  const wet = await stagePhoto(rain);
  assert.equal(wet.count, WAYFOLK.creek.count[1] * R.wetScale);
  assert.ok(wet.stops.every(p => WAYFOLK.creek.stops.some(s => s.cover && match(p, s))));
  await shot(rain, '223-creek-wet.png');
  await rain.close();

  const tea = await start(browser, port, 'tea', 12 * 60);
  await stagePhoto(tea, true);
  await shot(tea, '223-tea-noon.png');
  await tea.evaluate(() => {
    const { game, world } = window.__dao;
    window.oldFolk = world.scene().children.list.filter(o => o.name === 'wayfolk');
    game.dispatch('travel.to', { to: 'yard' });
  });
  await until(tea, () => window.__dao.world.scene().map.id === 'yard');
  assert.equal(
    await tea.evaluate(() => {
      const here = window.__dao.world.scene();
      return (
        window.oldFolk.every(o => !o.scene) && !here.children.list.some(o => o.name === 'wayfolk')
      );
    }),
    true,
  );
  await tea.close();
});
