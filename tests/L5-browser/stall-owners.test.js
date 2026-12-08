// L5-19：集市摊主站在摊棚南侧（y=19）面朝北、理货走动、不与云姑重复、可点击转身打开摊位、19:00 后隐藏。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { root, launch, serve, open, until, tap, frames } from './browser.js';
import { STALLS } from '../../src/content/stalls.js';

const outDir = path.join(root, '.cache', 'test-stall-owners');
const shotPath = path.join(root, '.cache', 'stall-owners-market.png');

test('集市开着摊位显示摊主并可交互，19:00 后收摊隐藏', async t => {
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
    const held = await open(browser, port, { viewport: { width: 960, height: 540 } });
    const p = held.page;

    // 睡到第 5 天集日，推进到上午，再前往村口杂货铺集市
    await p.evaluate(() => {
      const { game } = window.__dao;
      const must = (cmd, input = {}) => {
        const out = game.dispatch(cmd, input);
        if (!out.ok) throw new Error(`${cmd}: ${out.reason}`);
      };
      while (game.ask('clock').day < 5) {
        if (game.ask('hero').map !== 'cottage') must('travel.to', { to: 'cottage' });
        must('sleep');
      }
      must('clock.advance', { minutes: 120 });
      must('travel.to', { to: 'market' });
    });
    await until(p, () => window.__dao.world.scene().map.id === 'market');
    await frames(p, 15);

    // 把主角站到集市中心路北（14, 15）方便镜头同时看到三座摊棚和摊主
    await p.evaluate(() => {
      const s = window.__dao.world.scene();
      s.player.px = 14 * 16 + 8;
      s.player.py = 15 * 16 + 13;
      s.player.face('down');
      s.player.sync();
    });
    await frames(p, 15);

    // 核对今日摊位与摊主：非居民摊位各自站在 y=19 面朝上，茶摊不生成重复假人
    const state = await p.evaluate(() => {
      const { game } = window.__dao;
      const s = window.__dao.world.scene();
      const stalls = game.ask('stalls');
      const owners = [0, 1, 2]
        .map(spot => {
          const e = s.extras.stallOwners.bySpot(spot);
          if (!e) return null;
          return {
            spot,
            stallId: e.stallId,
            x: e.walker.tile.x,
            y: e.walker.tile.y,
            sx: e.sx,
            sy: e.sy,
            dir: e.walker.dir,
            depth: e.walker.sprite.depth,
            visible: e.walker.sprite.visible,
          };
        })
        .filter(Boolean);
      const stallDepths = s.scenery
        .filter(o => o.kind === 'stall')
        .map(o => ({ x: o.x, y: o.y, depth: o.sprite.depth }));
      const yun = s.villagers.find(v => v.id === 'yun');
      return {
        stalls,
        owners,
        stallDepths,
        yun: yun ? { visible: yun.sprite.visible, x: yun.tile.x, y: yun.tile.y } : null,
      };
    });

    const expected = state.stalls.filter(id => id && !STALLS[id].resident);
    assert.equal(state.owners.length, expected.length, '应只为非居民摊位生成摊主');
    for (const o of state.owners) {
      assert.equal(o.y, o.sy + 1, '摊主应站在摊棚南侧 y = s.y + 1');
      assert.ok(Math.abs(o.x - o.sx) <= 1, '摊主应在摊位南侧 3 格内');
      assert.notEqual(o.dir, 'down', '摊主未交互时不应背对摊棚（down）');
      assert.ok(['up', 'left', 'right'].includes(o.dir));
      assert.equal(o.visible, true);
      const stallSprite = state.stallDepths.find(d => d.x === o.sx && d.y === o.sy);
      assert.ok(o.depth > stallSprite.depth, '摊主深度应大于摊棚以处在前景层');
    }

    // 验证左右张望后会自动转回面朝摊棚（up）
    const glancedBack = await p.evaluate(spot => {
      const e = window.__dao.world.scene().extras.stallOwners.bySpot(spot);
      e.walker.stop();
      e.walker.setPose(null);
      e.walker.face('left');
      e.phase = 'glance';
      e.timer = 0.2;
      return e.walker.dir;
    }, state.owners[0].spot);
    assert.equal(glancedBack, 'left');
    await frames(p, 30);
    const returnedDir = await p.evaluate(
      spot => window.__dao.world.scene().extras.stallOwners.bySpot(spot).walker.dir,
      state.owners[0].spot,
    );
    assert.equal(returnedDir, 'up', '张望结束后应转回面朝摊棚（up）');
    if (state.stalls.includes('tea')) {
      assert.ok(state.yun?.visible, '山货茶摊开着时应由云姑本人站摊旁');
      assert.equal(
        state.owners.some(o => o.stallId === 'tea'),
        false,
        '山货茶摊不应重复画假人',
      );
    }

    // 留存一张集市摊主实机截图方便核对站位和朝向（等转场残影与旧提示消退）
    await p.waitForFunction(() => !document.querySelector('.doorway-frame'));
    await p.evaluate(() => window.__dao.shell.set({ toast: null }));
    await frames(p, 5);
    await mkdir(path.dirname(shotPath), { recursive: true });
    await p.screenshot({ path: shotPath });

    // 连续推进多段帧，确认摊主会有动作（挪步/理货/张望）而非永久站桩
    const snap = () =>
      p.evaluate(() =>
        [0, 1, 2]
          .map(spot => window.__dao.world.scene().extras.stallOwners.bySpot(spot))
          .filter(Boolean)
          .map(e => ({
            spot: e.spot,
            x: e.walker.tile.x,
            dir: e.walker.dir,
            pose: e.walker.pose,
            phase: e.phase,
          })),
      );
    const activeBefore = await snap();
    let sawAction = false;
    for (let k = 0; k < 15 && !sawAction; k++) {
      await frames(p, 20);
      const now = await snap();
      sawAction = now.some((a, i) => {
        const b = activeBefore[i];
        return a.x !== b.x || a.dir !== b.dir || a.pose !== b.pose || a.phase !== 'idle';
      });
    }
    assert.ok(sawAction, '摊主应在摊位旁理货、张望或挪步，而不是一直站桩');

    // 点击第一个非居民摊主：摊主转身面向玩家，打开对应摊位买卖弹窗
    const target = state.owners[0];
    const currentPos = await p.evaluate(spot => {
      const e = window.__dao.world.scene().extras.stallOwners.bySpot(spot);
      return { x: e.walker.tile.x, y: e.walker.tile.y };
    }, target.spot);
    await tap(p, currentPos.x, currentPos.y);
    await until(p, () => window.__dao.shell.get().modal?.kind === 'market');
    const modal = await p.evaluate(() => {
      const s = window.__dao.world.scene();
      const e = s.extras.stallOwners.bySpot(
        window.__dao.game.ask('stalls').indexOf(window.__dao.shell.get().modal?.shop?.slice(6)),
      );
      const dx = s.player.tile.x - e.walker.tile.x;
      const dy = s.player.tile.y - e.walker.tile.y;
      const expectedDir =
        Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
      return {
        modal: window.__dao.shell.get().modal,
        ownerDir: e?.walker.dir,
        expectedDir,
        toast: window.__dao.shell.get().toast?.text || '',
      };
    });
    assert.equal(modal.modal.shop, 'stall.' + target.stallId);
    assert.equal(modal.ownerDir, modal.expectedDir, '玩家走近交互时摊主应转身面向玩家');
    assert.match(modal.toast, new RegExp(STALLS[target.stallId].owner));
    await p.locator('[data-do="close"]').click();

    // 推进到 19:00（minute >= 1140）后，摊主与赶集人一同隐藏
    await p.evaluate(() => {
      const { game } = window.__dao;
      while (game.ask('clock').minute < 1140) {
        game.dispatch('clock.advance', { minutes: Math.min(120, 1140 - game.ask('clock').minute) });
      }
    });
    await frames(p, 10);
    const hidden = await p.evaluate(() => {
      const s = window.__dao.world.scene();
      return {
        minute: window.__dao.game.ask('clock').minute,
        visibleCount: [0, 1, 2].filter(spot => s.extras.stallOwners.bySpot(spot)).length,
        walkers: s.extras.allWalkers().length,
      };
    });
    assert.ok(hidden.minute >= 1140);
    assert.equal(hidden.visibleCount, 0, '19:00 后摊主应隐藏');
    assert.deepEqual(held.errors, []);
  } finally {
    await server.close();
    await browser.close();
  }
});
