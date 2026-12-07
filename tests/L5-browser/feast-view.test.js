import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { feastPlates, feastTableSize } from '../../src/art/feast-table.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createGame } from '../../src/port/game.js';
import { KEY } from '../../src/platform/storage.js';
import { bestFire, must, newGame, settle, STOVE } from '../helpers.js';
import { root, launch, serve, frames, onScreen, until } from './browser.js';
import { afternoon, checkFeastService } from './feast-service.js';
import { checkFeastRoad } from './feast-road.js';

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
    const result = p.getByRole('dialog', { name: '秋社散席' });
    results.push(
      await checkFeastService({
        p,
        touch,
        g,
        emptyHanded,
        fullTable,
        ready,
        capture,
        tap,
        tapAt,
        confirm,
        result,
        load: save => {
          loaded = save;
        },
      }),
    );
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
    const emptySlots = bar.locator('.feast-slot-empty');
    const giftTag = bar.locator('.feast-bar-gift');
    assert.equal(await emptySlots.locator('img[alt="空筷位"]').count(), 2);
    assert.equal(await giftTag.isVisible(), false);
    await capture('10-initial');
    const starting = await p.evaluate(() => {
      const scene = window.__dao.world.scene();
      scene.add.image(220, 150, 'emote:dots').setName('feast-test-dots');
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
    assert.equal(await giftTag.isVisible(), true);
    assert.match(await giftTag.textContent(), /→\s*.+/);
    const arc = () =>
      p.evaluate(() =>
        window.__dao.world
          .scene()
          .children.list.filter(v => v.name === 'feast-pass')
          .map(v => [v.x, v.y]),
      );
    assert.equal((await arc()).length, 1);
    await point(available.bowl.x, available.bowl.y);
    assert.equal(await giftTag.isVisible(), false);
    assert.deepEqual(await arc(), []);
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
      const pot = list.find(v => v.texture?.key === 'feast-rim:pot');
      return {
        lifted: lifted.length,
        error: Math.hypot(
          (tail.left + tail.right) / 2 - x,
          (document.querySelector('.feast-tag.below') ? tail.top : tail.bottom) - y,
        ),
        tailWidth: document.querySelector('.feast-tag i').offsetWidth,
        inBounds:
          tag.left >= 0 && tag.right <= innerWidth && tag.top >= 0 && tag.bottom <= innerHeight,
        hudClear: tag.left >= hud.right || tag.top >= hud.bottom || tag.right <= hud.left,
        rests: list.filter(v => v.texture?.key === 'feast-resting').length,
        source: [pot.x, pot.y],
      };
    }, starting);
    assert.equal(anchors.lifted, 2);
    assert.ok(anchors.error <= 24, JSON.stringify(anchors));
    assert.ok(anchors.inBounds && anchors.hudClear, JSON.stringify(anchors));
    assert.equal(anchors.rests, 2);
    assert.equal(anchors.tailWidth, 10);
    assert.equal(await tag.locator('img.served-dish').count(), 1);
    assert.ok(await tag.locator('b').count());
    assert.equal(await bar.locator('.feast-slot img.served-dish').count(), 2);
    assert.equal(await giftTag.locator('img.served-dish').count(), 1);
    assert.equal(await dotsVisible(), 0);
    for (const [cx, cy] of [anchors.source, [available.bowl.x, available.bowl.y]]) {
      await p.waitForFunction(
        ([x, y]) => {
          const bite = window.__dao.world.scene().children.getByName('feast-pass');
          return (
            bite?.texture.key.startsWith('feast:morsel:') && Math.hypot(bite.x - x, bite.y - y) <= 3
          );
        },
        [cx, cy],
      );
    }
    assert.ok(
      await bar.evaluate(el => {
        const children = [...el.querySelectorAll('.feast-slot, .feast-bar-gift, button')];
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return (
          el.scrollWidth <= el.clientWidth &&
          left >= 0 &&
          right <= innerWidth &&
          children.every(child => {
            const r = child.getBoundingClientRect();
            return r.left >= left && r.right <= right && r.top >= top && r.bottom <= bottom;
          })
        );
      }),
      '两道菜和夹菜签在一行内，底栏不溢出',
    );
    await frames(p, 18);
    await capture('11-picked');
    if (touch) await confirm();
    else await p.keyboard.press('Space');
    await until(p, () => window.__dao.game.ask('banquet').sat);
    assert.ok((await dotsVisible()) > 0);
    assert.deepEqual(await arc(), []);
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

test('席前暖场、开席举杯→逐口→见底→收尾、近夹远递、跳过一致、断网与 640×300 字幕不出画', async t => {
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

  const g = afternoon();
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
  await dp.locator('.feast-bar [data-do="feastConfirm"]').click();
  await until(dp, () => window.__dao.game.ask('banquet').sat);

  const trace = [];
  let sawPass = false;
  let sawMorsel = false;
  let sawEmpty = false;
  let sawCloseDots = false;
  const fullStop = await (async () => {
    const deadline = Date.now() + 20000;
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
  const tableBottom = TEA_FEAST_CENTER.y + feastTableSize.height - feastTableSize.originY;
  const bounds = await mp.evaluate(tableBottom => {
    const scene = window.__dao.world.scene();
    const camera = scene.cameras.main;
    const heads = scene.villagers
      .filter(v => scene.feast.seated(v))
      .map(v => (v.py - 30 - camera.worldView.y) * camera.zoom);
    const nextHidden = getComputedStyle(document.querySelector('.next')).display === 'none';
    const toolbar = document.querySelector('.toolbar .slots').getBoundingClientRect();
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
      nextHidden,
      twoLines,
      aboveTools: !!band && band.b <= toolbar.top,
      belowTable: !!band && band.t >= (tableBottom - camera.worldView.y) * camera.zoom,
    };
  }, tableBottom);
  assert.ok(
    bounds.checks.length > 0 && bounds.checks.every(c => c.inBounds),
    JSON.stringify(bounds),
  );
  assert.equal(bounds.overlapHeadBand, false, JSON.stringify(bounds));
  assert.equal(bounds.overlapHud, false, JSON.stringify(bounds));
  assert.ok(bounds.heads.length && bounds.heads.every(y => y >= 54), JSON.stringify(bounds));
  assert.ok(
    bounds.nextHidden && bounds.twoLines && bounds.aboveTools && bounds.belowTable,
    JSON.stringify(bounds),
  );

  // 坐到 p2 旁边的 2 号位 -> 主角吃 p2 时自己 reach，之后中途跳过，盘面余量与坐姿应与完整看完一致
  await mp.waitForFunction(
    () => window.__dao.world.scene().player.sprite.texture?.key?.endsWith(':reach'),
    null,
    { timeout: 18000, polling: 'raf' },
  );
  await tapTile(mp, 13, 9, true);
  await mp.getByRole('dialog', { name: '秋社散席' }).waitFor({ timeout: 5000 });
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
});
