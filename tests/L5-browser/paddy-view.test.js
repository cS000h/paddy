import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { FIRST_SHEET } from '../../src/shell/settle.js';
import { KEY } from '../../src/platform/storage.js';
import { walkable, MAPS } from '../../src/content/maps/index.js';
import { root, launch, serve, frames, until, onScreen, performed } from './browser.js';
import { must } from '../helpers.js';

test('水田阶段与割痕真实入画；桌面与手机横屏从割到舂，旧档站桶臼不会卡', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const outDir = '.cache/103-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, outDir));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/?debug';
  const dir = path.join(root, '.cache', '103-shots');
  await mkdir(dir, { recursive: true });

  const dates = [
    [5, '01-spring', 'fallow'],
    [17, '02-seedling', 'seedling'],
    [22, '03-tiller', 'tillering'],
    [26, '04-drying', 'drying'],
    [30, '05-heading', 'heading'],
    [34, '06-filling', 'filling'],
    [37, '07-ripe', 'ripe'],
    [45, '09-winter', 'fallow'],
  ];
  const snapshots = new Map();
  const game = createGame({ seed: 42 });
  must(game, 'origin.settle', FIRST_SHEET);
  while (game.ask('clock').day <= 45) {
    const day = game.ask('clock').day;
    if (day === 38 || dates.some(d => d[0] === day)) {
      const saved = structuredClone(game.save());
      Object.assign(saved.state.world.people.hero, { x: 29, y: 18, dir: 'down' });
      // 各阶段同一光线比较水色；秋社从凉爽的清早操作，保留从割到舂所需的体力。
      if (day === 38) {
        Object.assign(saved.state.world.weather, { now: 'cloudy', today: 'cloudy', jitter: 2 });
      } else {
        saved.state.world.clock.minute = 720;
      }
      snapshots.set(day, saved);
    }
    must(game, 'sleep');
  }

  async function openAt(save, touch = false) {
    const ctx = await browser.newContext({
      viewport: touch ? { width: 844, height: 390 } : { width: 1200, height: 750 },
      hasTouch: touch,
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await p.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
      key: KEY,
      data: save,
    });
    await p.goto(url);
    await p.waitForFunction(() => window.__dao?.world.scene()?.player);
    await frames(p, 30);
    return { p, ctx, errors };
  }
  const capture = async (p, id) => {
    const stage = id !== '10-phone-harvest';
    if (stage) {
      await p.evaluate(() => {
        const cam = window.__dao.world.scene().cameras.main;
        cam.stopFollow();
        cam.centerOn(29.5 * 16, 21.5 * 16);
      });
      await frames(p, 3);
    }
    await p.screenshot({ path: path.join(dir, id + '.png'), animations: 'disabled' });
    if (stage) {
      await p.evaluate(() => {
        const scene = window.__dao.world.scene();
        scene.cameras.main.startFollow(scene.player.sprite, true, 1, 1, 0, 10);
      });
      await frames(p, 3);
    }
  };
  for (const [day, name, stage] of dates) {
    const { p, ctx, errors } = await openAt(snapshots.get(day));
    try {
      assert.equal(await p.evaluate(() => window.__dao.game.ask('paddy').stage), stage);
      const layers = await p.evaluate(() =>
        window.__dao.world
          .scene()
          .children.list.filter(x => x.texture?.key?.startsWith('paddy:ground'))
          .map(x => x.texture.key),
      );
      assert.equal(layers.length, 77);
      await capture(p, name);
      if (day === 37) {
        await p.keyboard.press('e');
        await until(p, () => !window.__dao.world.scene().busy);
        assert.ok(
          await p.evaluate(() => window.__dao.game.ask('paddy').strips[2].cutBy === 'hero'),
        );
        const pt = await onScreen(p, 32, 22);
        await p.mouse.click(pt.x, pt.y);
        await until(p, () => !!window.__dao.game.ask('paddy').strips[3].cutBy);
        await until(p, () => !window.__dao.world.scene().busy);
        await capture(p, '08-two-cut');
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  for (const touch of [false, true]) {
    const { p, ctx, errors } = await openAt(snapshots.get(38), touch);
    try {
      const click = async (x, y) => {
        const pt = await onScreen(p, x, y);
        if (touch) await p.touchscreen.tap(pt.x, pt.y);
        else await p.mouse.click(pt.x, pt.y);
      };
      await click(29, 22);
      await until(p, () => !!window.__dao.game.ask('paddy').strips[2].cutBy);
      await until(p, () => !window.__dao.world.scene().busy);
      await click(24, 21);
      await until(p, () => !!window.__dao.game.ask('paddy').strips[0].cutBy);
      await until(p, () => !window.__dao.world.scene().busy);
      await click(23, 13);
      await until(p, () => window.__dao.game.ask('pack').items.some(i => i.id === 'grain'));
      await performed(p);
      await click(23, 13);
      await until(p, () => window.__dao.game.ask('pack').items.some(i => i.id === 'stickyGrain'));
      await performed(p);
      await click(23, 14);
      await until(p, () => window.__dao.shell.get().modal?.kind === 'paddyMill');
      await p.locator('[data-do="paddyPound"][data-item="grain"]').click();
      await until(p, () =>
        window.__dao.game.ask('pack').items.some(i => i.id.startsWith('newRice')),
      );
      await performed(p);
      if (touch) await capture(p, '10-phone-harvest');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  // 两端都点场景中的同一个锚点，不直接调用水口命令。
  for (const touch of [false, true]) {
    const saved = structuredClone(snapshots.get(30));
    Object.assign(saved.state.world.people.hero, { x: 28, y: 26, dir: 'right' });
    const { p, ctx, errors } = await openAt(saved, touch);
    const device = touch ? 'phone' : 'desktop';
    const openGate = async () => {
      const pt = await onScreen(p, 29, 26);
      if (touch) await p.touchscreen.tap(pt.x, pt.y);
      else await p.mouse.click(pt.x, pt.y);
      await p.locator('[data-do="paddyGate"][data-to="in"]').waitFor();
    };
    try {
      const currents = () =>
        p.evaluate(() => {
          const s = window.__dao.world.scene();
          return ['paddy-current', 'paddy-gate-current'].map(name =>
            s.children.getByName(name).commandBuffer.slice(),
          );
        });
      for (const to of ['in', 'out', 'shut']) {
        await openGate();
        const button = p.locator('[data-do="paddyGate"][data-to="' + to + '"]');
        if (touch) await button.tap();
        else await button.click();
        await until(p, () => !window.__dao.shell.get().modal);
        assert.equal(await p.evaluate(() => window.__dao.game.ask('paddy').gate), to);
        assert.equal(
          await p.evaluate(() => {
            const gate = window.__dao.world.scene().scenery.find(s => s.kind === 'paddyGate');
            return gate.sprite.texture.key.includes('paddyGate') ? gate.look : 'missing';
          }),
          to === 'shut' ? null : to,
        );
        await frames(p, 16);
        const [flow, throat] = await currents();
        assert.ok(flow.length);
        assert.equal(throat.length > 0, to !== 'shut');
        // 手动走帧会从真实时钟重新起算，两次采样可能落在同一水纹帧。
        await p.waitForFunction(
          previous => {
            const scene = window.__dao.world.scene();
            const current = scene.children.getByName('paddy-current').commandBuffer;
            return JSON.stringify(current) !== previous;
          },
          JSON.stringify(flow),
          { timeout: 3000 },
        );
        await p.evaluate(() => document.fonts.ready.then(() => true));
        await p.screenshot({
          path: path.join(dir, 'gate-' + device + '-' + to + '.png'),
          animations: 'disabled',
        });
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  for (const y of [13, 14]) {
    const old = structuredClone(snapshots.get(38));
    Object.assign(old.state.world.people.hero, { x: 23, y });
    const { p, ctx, errors } = await openAt(old);
    try {
      const start = await p.evaluate(() => window.__dao.world.heroAt());
      assert.ok(walkable(MAPS.yard, start.x, start.y));
      const move = Object.entries({
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
      }).find(([, [x, y]]) => walkable(MAPS.yard, start.x + x, start.y + y))[0];
      await p.keyboard.down(move);
      await frames(p, 32);
      await p.keyboard.up(move);
      const end = await p.evaluate(() => window.__dao.world.heroAt());
      assert.notDeepEqual([end.x, end.y], [start.x, start.y]);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});
