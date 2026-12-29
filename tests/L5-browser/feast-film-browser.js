import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { feastPlates, feastTableSize } from '../../src/art/feast-table.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { KEY } from '../../src/platform/storage.js';
import { root, launch, serve, frames, onScreen, until } from './browser.js';
import { afternoon } from './feast-service.js';
import { checkFeastRoad } from './feast-road.js';

export async function checkFeastFilm(t) {
  const b = await launch();
  if (!b) return t.skip('本机没有可用的 Chrome');
  t.after(() => b.close());
  const out = '.cache/145-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/?debug';

  const onePortion = afternoon(false, true);
  // 备一盘只有 1 份且是小乔对面（p2）的菜，保证必被吃到见底且能触发邻座递菜
  const baseSave = structuredClone(onePortion.save());
  const oppDish = baseSave.state.world.banquet.dishes[3]; // plates[2] 对面
  oppDish.portions = 1;
  oppDish.left = 1;
  oppDish.fulls = [10];

  const setupPage = async (touch, viewport, save, seatIdx) => {
    const ctx = await b.newContext({ viewport, hasTouch: touch });
    t.after(() => ctx.close());
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const copy = structuredClone(save);
    const chair = TEA_FEAST_SEATS[seatIdx];
    Object.assign(copy.state.world.people.hero, { x: chair.x, y: chair.y, dir: chair.dir });
    await p.route('**/feast-fixture', route =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>秋社放映</title>' }),
    );
    await p.goto(new URL('/feast-fixture', url).href);
    await p.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [KEY, copy]);
    await p.goto(url);
    await p.waitForFunction(() => window.__dao?.world.scene()?.map?.id === 'tea');
    const notice = p.locator('[data-kind="notes"] [data-do="close"]');
    if (await notice.isVisible()) await notice.click();
    await frames(p, 12);
    return { ctx, p, errors };
  };

  const before = structuredClone(baseSave);
  before.state.world.clock.minute = 11 * 60 + 30;
  for (const touch of [false, true]) {
    const viewport = touch ? { width: 640, height: 300 } : { width: 1280, height: 800 };
    const { p, ctx, errors } = await setupPage(touch, viewport, before, 1);
    await checkFeastRoad(p, touch ? 'phone' : 'desktop');
    assert.deepEqual(errors, []);
    await ctx.close();
  }

  // 1) 桌面完整观看：1 号位（背对镜头）挑对面盘（p2）-> 邻座递菜，选盘期无暖场记号，断网，顺序举杯→逐口→见底→收尾
  const {
    ctx: dCtx,
    p: dp,
    errors: dErr,
  } = await setupPage(false, { width: 1280, height: 800 }, baseSave, 1);
  await dCtx.setOffline(true);
  const tapTile = async (p, tx, ty, touch) => {
    const pt = await onScreen(p, tx, ty);
    if (touch) await p.touchscreen.tap(pt.x, pt.y);
    else await p.mouse.click(pt.x, pt.y);
  };
  await tapTile(dp, TEA_FEAST_SEATS[1].x, TEA_FEAST_SEATS[1].y, false);
  await dp.locator('.feast-bar').waitFor();
  await frames(dp, 12);
  // 选盘期间无暖场记号（emote:note）
  await frames(dp, 6);
  const pickerNotes = await dp.evaluate(
    () =>
      window.__dao.world
        .scene()
        .children.list.filter(c => c.texture?.key === 'emote:note' && c.visible).length,
  );
  assert.equal(pickerNotes, 0, '选盘期间不应出现暖场 note 记号');
  // 选中对面 p2（banquet.dishes[3]）
  const oppPt = await onScreen(
    dp,
    (TEA_FEAST_CENTER.x + feastPlates[2][0] - 8) / 16,
    (TEA_FEAST_CENTER.y + feastPlates[2][1] - 8) / 16,
  );
  await dp.mouse.click(oppPt.x, oppPt.y);
  assert.equal(await dp.locator('.feast-bar .feast-slot img.served-dish').count(), 1);
  const confirm = dp.locator('.feast-bar [data-do="feastConfirm"]');
  await confirm.click();
  if (
    await dp.evaluate(() => {
      const { feastStage, feastPick } = window.__dao.shell.get();
      return !feastStage && !!feastPick;
    })
  )
    await confirm.click();
  await until(dp, () => window.__dao.game.ask('banquet').sat);

  const trace = [];
  let sawPass = false;
  let sawMorsel = false;
  let sawEmpty = false;
  let sawCloseDots = false;
  const fullStop = await (async () => {
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      const snap = await dp.evaluate(() => {
        const s = window.__dao.world.scene();
        const modal = document.querySelector('[data-kind="feastResult"]');
        const band = document.querySelector('.caption.band')?.textContent || '';
        const head = document.querySelector('.caption.head')?.textContent || '';
        const heroPose = s.player.sprite.texture?.key || '';
        const vPoses = s.villagers
          .filter(v => s.feast.seated(v))
          .map(v => v.sprite.texture?.key || '');
        const morsels = s.children.list.filter(c =>
          c.texture?.key?.startsWith('feast:morsel:'),
        ).length;
        const dots = s.children.list.filter(
          c => c.texture?.key === 'emote:dots' && c.visible,
        ).length;
        const dishes = s.children.list
          .filter(c => /^feast:(pot|dish):/.test(c.texture?.key || ''))
          .map(c => c.texture.key)
          .sort();
        return { modal: !!modal, band, head, heroPose, vPoses, morsels, dots, dishes };
      });
      assert.ok(!snap.head.includes('动静'), '放映期间不应冒出事件线索气泡');
      if (snap.heroPose.endsWith(':raise') && !trace.includes('raise')) trace.push('raise');
      if (snap.morsels > 0) {
        sawMorsel = true;
        if (!trace.includes('bite')) trace.push('bite');
      }
      if (snap.vPoses.some(k => k.endsWith(':pass'))) sawPass = true;
      if (snap.band.includes('最先见了底')) {
        sawEmpty = true;
        if (!trace.includes('empty')) trace.push('empty');
      }
      if (snap.dots >= 4 && trace.includes('bite') && !snap.modal) {
        sawCloseDots = true;
        if (!trace.includes('close')) trace.push('close');
      }
      if (snap.modal) return snap;
      await frames(dp, 3);
    }
    throw new Error('等待完整放映超时');
  })();
  assert.ok(trace.indexOf('raise') >= 0 && trace.indexOf('bite') > trace.indexOf('raise'), trace);
  if (sawEmpty) assert.ok(trace.indexOf('empty') > trace.indexOf('bite'), trace);
  assert.ok(sawMorsel, '应看到菜入口动画');
  assert.ok(sawPass, '坐 1 号位吃对面菜应触发邻座 pass 递菜');
  assert.ok(sawCloseDots, '收尾应冒一圈 dots');
  assert.deepEqual(dErr, []);
  await dCtx.close();

  // 2) 640×300 手机横屏：断网放映中跳过 -> 桌面剩菜和全席姿势与完整看完一致，且字幕不出 640×300 画面
  const {
    ctx: mCtx,
    p: mp,
    errors: mErr,
  } = await setupPage(
    true,
    { width: 640, height: 300 },
    baseSave,
    2, // 坐到 p2 旁边的 2 号位 -> 自己夹菜（reach）
  );
  await mCtx.setOffline(true);
  await tapTile(mp, (TEA_FEAST_SEATS[2].px - 8) / 16, (TEA_FEAST_SEATS[2].py - 8) / 16, true);
  await mp.locator('.feast-bar').waitFor();
  await frames(mp, 12);
  assert.equal(
    await mp.evaluate(() => window.__dao.world.scene().player.tile.x),
    TEA_FEAST_SEATS[2].x,
  );
  const oppPt2 = await onScreen(
    mp,
    (TEA_FEAST_CENTER.x + feastPlates[2][0] - 8) / 16,
    (TEA_FEAST_CENTER.y + feastPlates[2][1] - 8) / 16,
  );
  await mp.touchscreen.tap(oppPt2.x, oppPt2.y);
  assert.equal(await mp.locator('.feast-bar .feast-slot img.served-dish').count(), 1);
  await mp.locator('[data-id="do"]').tap();
  await until(mp, () => window.__dao.game.ask('banquet').sat);

  // 检查 640×300 下举杯阶段的字幕/气泡全部在画面内且互相不压住
  await frames(mp, 4);
  const tableEdge = TEA_FEAST_CENTER.y + feastTableSize.ry;
  const bounds = await mp.evaluate(tableEdge => {
    const scene = window.__dao.world.scene();
    const camera = scene.cameras.main;
    const heads = scene.villagers
      .filter(v => scene.feast.seated(v))
      .map(v => (v.py - 30 - camera.worldView.y) * camera.zoom);
    const hidden = ['.next', '.toolbar', '.do'].every(
      selector => getComputedStyle(document.querySelector(selector)).display === 'none',
    );
    const shown = ['.vitals', '.stick'].every(selector => {
      const node = document.querySelector(selector);
      return node && !node.hidden && getComputedStyle(node).display !== 'none';
    });
    const hud = document.querySelector('#ui > .left')?.getBoundingClientRect();
    const checks = [...document.querySelectorAll('.caption.head, .caption.band')].map(el => {
      const r = el.getBoundingClientRect();
      return {
        cls: el.className,
        inBounds: r.left >= 0 && r.right <= 640 && r.top >= 0 && r.bottom <= 300,
        rect: { l: r.left, r: r.right, t: r.top, b: r.bottom },
      };
    });
    const head = checks.find(c => c.cls.includes('head'))?.rect;
    const band = checks.find(c => c.cls.includes('band'))?.rect;
    const overlapHeadBand =
      head && band && head.l < band.r && head.r > band.l && head.t < band.b && head.b > band.t;
    const overlapHud =
      head &&
      hud &&
      head.l < hud.right &&
      head.r > hud.left &&
      head.t < hud.bottom &&
      head.b > hud.top;
    const bandNode = document.querySelector('.caption.band');
    const font = getComputedStyle(bandNode);
    const twoLines = bandNode.clientHeight <= 2 * parseFloat(font.lineHeight) + 7;
    return {
      checks,
      overlapHeadBand: !!overlapHeadBand,
      overlapHud: !!overlapHud,
      heads,
      hidden,
      shown,
      zoom: camera.zoom,
      twoLines,
      belowTable: !!band && band.t >= (tableEdge - camera.worldView.y) * camera.zoom,
    };
  }, tableEdge);
  assert.ok(
    bounds.checks.length > 0 && bounds.checks.every(c => c.inBounds),
    JSON.stringify(bounds),
  );
  assert.equal(bounds.overlapHeadBand, false, JSON.stringify(bounds));
  assert.equal(bounds.overlapHud, false, JSON.stringify(bounds));
  assert.ok(bounds.heads.length && bounds.heads.every(y => y >= 9), JSON.stringify(bounds));
  assert.ok(
    bounds.hidden && bounds.shown && bounds.twoLines && bounds.belowTable,
    JSON.stringify(bounds),
  );

  assert.ok(Number.isInteger(bounds.zoom) && bounds.zoom >= 2);

  // 坐到 p2 旁边的 2 号位 -> 主角吃 p2 时自己 reach，之后中途跳过，盘面余量与坐姿应与完整看完一致
  await mp.waitForFunction(
    () => window.__dao.world.scene().player.sprite.texture?.key?.endsWith(':reach'),
    null,
    { timeout: 40000, polling: 'raf' },
  );
  await mp.locator('[data-do="feastSkip"]').tap();
  await mp.getByRole('dialog', { name: '席间小结' }).waitFor({ timeout: 5000 });
  const skipStop = await mp.evaluate(() => {
    const s = window.__dao.world.scene();
    return {
      heroPose: s.player.sprite.texture?.key || '',
      vPoses: s.villagers.filter(v => s.feast.seated(v)).map(v => v.sprite.texture?.key || ''),
      dishes: s.children.list
        .filter(c => /^feast:(pot|dish):/.test(c.texture?.key || ''))
        .map(c => c.texture.key)
        .sort(),
    };
  });
  assert.deepEqual(skipStop.dishes, fullStop.dishes);
  assert.ok(skipStop.heroPose.endsWith(':rest'));
  assert.ok(skipStop.vPoses.every(k => k.endsWith(':rest')));
  assert.deepEqual(mErr, []);
  await mCtx.close();
}
