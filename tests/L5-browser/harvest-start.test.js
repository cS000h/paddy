import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { frames, launch, onScreen, root, serve, shot, until } from './browser.js';
import { afternoon, confirmFeast } from './feast-service.js';
import { must, newGame } from '../helpers.js';
import { BANQUET_COMMON } from '../../src/content/banquet.js';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { QIUSHE_PLAN } from '../../src/content/qiushe-day.js';
import { KEY } from '../../src/platform/storage.js';
import { PLAYLOG_KEY } from '../../src/platform/playlog.js';
import { harvestRoute } from '../harvest-route.js';
import { PADDY } from '../../src/content/paddy.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { HARVEST_STEPS } from '../../src/content/harvest-steps.js';

async function harvestBrowser(t, out) {
  const browser = await launch();
  if (!browser) {
    t.skip('本机没有可用的 Chrome');
    return {};
  }
  t.after(() => browser.close());
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', out],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, out));
  t.after(() => server.close());
  return { browser, url: 'http://127.0.0.1:' + server.address().port + '/?debug' };
}

async function placeAndAct(page, at) {
  return page.evaluate(({ x, y, dir }) => {
    const scene = window.__dao.world.scene();
    const player = scene.player;
    player.stop();
    player.px = x * 16 + 8;
    player.py = y * 16 + 13;
    player.face(dir);
    player.sync();
    scene.cameras.main.centerOn(player.px, player.py);
    return scene.act();
  }, at);
}

async function halfReaped(page, strip) {
  return page.evaluate(
    ({ left, right, north, south }) => {
      const scene = window.__dao.world.scene();
      if (innerHeight <= 300) scene.cameras.main.setFollowOffset(0, -23);
      let now = performance.now();
      for (let i = 0; i < 30; i++) scene.game.step((now += 1000 / 60), 1000 / 60);
      scene.time.paused = true;
      const cells = scene.children.list.filter(
        ({ x, y, texture }) =>
          x >= left * 16 &&
          x <= right * 16 &&
          y >= north * 16 &&
          y <= south * 16 &&
          texture?.key?.startsWith('paddy:crop:'),
      );
      return {
        ripe: cells.filter(s => s.texture.key.startsWith('paddy:crop:ripe:')).length,
        stubble: cells.filter(s => s.texture.key.startsWith('paddy:crop:stubble:')).length,
      };
    },
    { ...strip, north: PADDY.north, south: PADDY.south },
  );
}

test('秋社入口桌面与矮横屏可见，普通档不被覆盖；两端直达后完整走到次日', async t => {
  const { browser, url } = await harvestBrowser(t, '.cache/112-browser');
  if (!browser) return;
  for (const touch of [false, true]) {
    const context = await browser.newContext({
      viewport: touch ? { width: 640, height: 300 } : { width: 1280, height: 750 },
      hasTouch: touch,
      acceptDownloads: true,
    });
    try {
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror', err => errors.push(String(err)));
      p.on('console', message => message.type() === 'error' && errors.push(message.text()));
      await p.goto(url);
      await p.waitForFunction(() => window.__dao?.world.scene()?.player);
      const origin = p.locator('[data-kind="origin"]');
      const normal = p.locator('[data-do="originSettle"]');
      const autumn = p.locator('[data-do="originHarvest"]');
      await origin.waitFor();
      await p.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          document
            .getAnimations()
            .filter(a => a.effect?.getTiming().iterations !== Infinity)
            .map(a => a.finished.catch(() => {})),
        );
      });
      const bounds = await Promise.all([normal.boundingBox(), autumn.boundingBox()]);
      const view = p.viewportSize();
      for (const b of bounds) {
        assert.ok(
          b && b.x >= 0 && b.y >= 0 && b.x + b.width <= view.width && b.y + b.height <= view.height,
        );
      }
      const [a, b] = bounds;
      assert.ok(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
      );
      assert.equal(await p.locator('.settle-body').evaluate(el => el.scrollTop), 0);
      if (touch) assert.ok(await p.locator('#app.narrow.compact.tight').count());
      await p.screenshot({
        path: path.join(root, '.cache', touch ? '112-phone.png' : '112-desktop.png'),
        animations: 'disabled',
      });
      // 先真正落脚，保存普通档；再从进度页开另一份落脚单。
      await normal.click();
      await p.locator('[data-do="close"]').click();
      await p.waitForFunction(key => !!localStorage.getItem(key), KEY);
      const old = await p.evaluate(key => localStorage.getItem(key), KEY);
      await p.locator('[data-do="journal"]:visible').first().click();
      await p.locator('[data-do="saves"]:visible').first().click();
      await p.locator('[data-do="openHarvest"]').click();
      const start = performance.now();
      await autumn.click();
      const morning = p.locator('[data-kind="notes"]');
      await morning.getByText('今天可以做的').waitFor();
      assert.match(await morning.textContent(), /第\s*38\s*日/);
      assert.equal(await p.evaluate(() => location.hash), '#qiushe');
      const version = await p.evaluate(() => window.__dao.game.save().version);
      assert.equal(version, SAVE_VERSION);
      const metrics = await p.evaluate(key => JSON.parse(localStorage.getItem(key)), PLAYLOG_KEY);
      assert.ok(
        metrics.events.some(e => e.what === 'start' && e.startMode === 'qiushe' && e.day === 38),
      );
      assert.ok(!metrics.events.some(e => e.what === 'day' && e.day > 1 && e.day < 38));
      assert.equal(
        JSON.parse(await p.evaluate(key => localStorage.getItem(key), KEY)).state.world.clock.day,
        JSON.parse(old).state.world.clock.day,
      );
      const originalAfterSwitch = await p.evaluate(key => localStorage.getItem(key), KEY);
      await morning.locator('[data-do="close"]').click();
      const device = touch ? 'phone' : 'desktop';
      const step = id =>
        p.locator('[data-step="harvest.' + id + '"]').waitFor({ state: 'attached' });
      await step('reap');
      assert.doesNotMatch(await p.locator('[data-step="harvest.reap"]').textContent(), /锄/);
      await p.waitForFunction(
        () => getComputedStyle(document.querySelector('#ui > .left')).opacity === '1',
      );
      await shot(p, '154-' + device + '-start.png');
      const refused = await placeAndAct(p, {
        x: PADDY.mortar.x + 1,
        y: PADDY.mortar.y,
        dir: 'left',
      });
      assert.equal(refused?.ok, false);
      const captions = p.locator('.captions');
      await captions.getByText(HARVEST_STEPS.reap.text, { exact: true }).waitFor();
      await shot(p, '154-' + device + '-mortar.png');
      await captions
        .getByText(HARVEST_STEPS.reap.text, { exact: true })
        .waitFor({ state: 'hidden' });
      const note = await harvestRoute({
        step,
        reap: async ({ at }, strip) => {
          const out = await placeAndAct(p, at);
          assert.equal(out?.ok, true);
          const { ripe, stubble } = await halfReaped(p, strip);
          assert.ok(stubble > 0 && stubble < ripe, JSON.stringify({ ripe, stubble }));
          await shot(p, '154-' + device + '-reaping.png');
          await p.evaluate(() => {
            window.__dao.world.scene().time.paused = false;
          });
          await p.waitForFunction(() => !window.__dao.world.scene().busy);
          await step('thresh');
          await p.waitForFunction(() =>
            Array.from(document.querySelectorAll('.caption.band')).some(
              el =>
                el.textContent.startsWith('割完一垄') &&
                Number(getComputedStyle(el).opacity) >= 0.95,
            ),
          );
          await shot(p, '154-' + device + '-sheaf.png');
        },
        ask: (name, ...args) =>
          p.evaluate(([name, args]) => window.__dao.game.ask(name, ...args), [name, args]),
        dispatch: (type, input) =>
          p.evaluate(([type, input]) => window.__dao.game.dispatch(type, input), [type, input]),
      });
      const seconds = Math.round((performance.now() - start) / 100) / 10;
      t.diagnostic(
        (touch ? '手机横屏' : '桌面') +
          '点击入口、自动化端口复跑到第39日：' +
          seconds +
          '秒；' +
          note,
      );
      await p.locator('[data-do="journal"]:visible').first().click();
      await p.locator('[data-do="saves"]:visible').first().click();
      const download = p.waitForEvent('download');
      await p.locator('[data-do="exportSave"]').click();
      assert.equal((await download).suggestedFilename(), '稻-秋社-第39日-进度.json');
      assert.equal(await p.evaluate(key => localStorage.getItem(key), KEY), originalAfterSwitch);
      await p.locator('[data-do="openSpring"]').click();
      await p.waitForFunction(() => window.__dao?.game.ask('clock').day === 1 && !location.hash);
      assert.ok(await p.evaluate(key => !!localStorage.getItem(key + '.qiushe'), KEY));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('秋社放映保留座位，散席后老周和云姑离场，石伯仍坐在桌边', async t => {
  const { browser, url } = await harvestBrowser(t, '.cache/155-departure-browser');
  if (!browser) return;

  const game = afternoon(false, true);
  const chair = TEA_FEAST_SEATS[1];
  must(game, 'person.place', { x: chair.x, y: chair.y, dir: chair.dir });
  must(game, 'clock.advance', { minutes: 14 * 60 - game.ask('clock').minute });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(
    ([key, save]) => localStorage.setItem(key, save),
    [KEY + '.qiushe', JSON.stringify(game.save())],
  );
  await page.goto(url + '#qiushe');
  await page.waitForFunction(() => window.__dao?.world.scene()?.map?.id === 'tea');
  await frames(page, 12);
  const point = await onScreen(page, chair.x, chair.y);
  await page.mouse.click(point.x, point.y);
  await confirmFeast(page);
  const actors = () =>
    page.evaluate(() => {
      const { game, shell, world } = window.__dao;
      const scene = world.scene();
      return {
        playing: shell.get().feastStage,
        minute: game.ask('clock').minute,
        seated: scene.villagers.filter(v => scene.feast.seated(v)).map(v => v.id),
        present: scene.villagers.filter(v => v.present).map(v => v.id),
        atTea: game
          .ask('residents')
          .filter(p => p.map === 'tea' && p.visible)
          .map(p => p.id),
      };
    });
  const advance = async minute => {
    const value = await page.evaluate(until => {
      const game = window.__dao.game;
      const minutes = until - game.ask('clock').minute;
      return game.dispatch('clock.advance', { minutes });
    }, minute);
    assert.equal(value.ok, true, value.detail || value.reason);
  };

  // 把走时推过离席点，验证放映中的座位会保持到收尾。
  await advance(15 * 60);
  const filming = await actors();
  assert.equal(filming.playing, true);
  for (const id of QIUSHE_PLAN.workers) {
    assert.ok(!filming.atTea.includes(id), id);
    assert.ok(filming.seated.includes(id), id);
  }
  await until(page, () => window.__dao.shell.get().modal?.kind === 'feastResult', 2400);
  await page.locator('[data-kind="feastResult"] [data-do="close"]').click();
  await advance(16 * 60);
  await frames(page, 20);
  const dusk = await actors();
  assert.equal(dusk.minute, 16 * 60);
  for (const id of QIUSHE_PLAN.workers) {
    assert.ok(!dusk.seated.includes(id), id);
    assert.ok(!dusk.present.includes(id), id);
  }
  for (const id of BANQUET_COMMON.qiushe.cooks) {
    assert.ok(dusk.seated.includes(id), id);
    assert.ok(dusk.present.includes(id), id);
  }
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await shot(page, '155-1600.png');
  assert.deepEqual(errors, []);
});

test('秋社空档可恢复、坏档保留，竖持转屏能看全翻页箭头', async t => {
  const { browser, url } = await harvestBrowser(t, '.cache/172-browser');
  if (!browser) return;
  const slot = KEY + '.qiushe';
  const origin = '[data-kind="origin"]';
  const autumn = '[data-do="originHarvest"]';
  const spring = '[data-do="openSpring"]';
  const slotValue = p => p.evaluate(key => localStorage.getItem(key), slot);
  const seedSlot = (p, raw) =>
    p.addInitScript(
      ([key, value]) => {
        if (!sessionStorage.getItem('172-fixture')) {
          localStorage.setItem(key, value);
          sessionStorage.setItem('172-fixture', '1');
        }
      },
      [slot, raw],
    );

  await t.test('未落脚离开页面，不产生秋社空档', async t => {
    const p = await browser.newPage();
    t.after(() => p.context().close());
    await p.goto(url + '#qiushe');
    await p.locator(origin).waitFor();
    await p.goto('about:blank');
    await p.goto(url);
    await p.locator(origin).waitFor();
    assert.equal(await slotValue(p), null);
  });
  for (const inside of [false, true]) {
    await t.test((inside ? '秋社槽内' : '从普通落脚单') + '点一次即可恢复', async t => {
      const p = await browser.newPage({ viewport: { width: 1280, height: 750 } });
      t.after(() => p.context().close());
      const fixture = newGame(1);
      const empty = JSON.stringify(fixture.save());
      fixture.stop();
      await seedSlot(p, empty);
      await p.goto(inside ? url + '#qiushe' : url);
      await p.locator(origin).waitFor();
      await p.locator(autumn).click();
      await p.waitForFunction(() => window.__dao?.game.ask('almanac').today?.id === 'qiushe');
      await p.locator('[data-kind="notes"]').waitFor();
      assert.equal(new URL(p.url()).hash, '#qiushe');
      assert.notEqual(await slotValue(p), empty);
      if (inside) {
        await p.evaluate(() => document.fonts.ready.then(() => true));
        await p.screenshot({
          path: path.join(root, '.cache/172-recovered.png'),
          animations: 'disabled',
        });
      }
    });
  }

  await t.test('来回尝试开局也不会覆盖坏的秋社档', async t => {
    const p = await browser.newPage();
    const bad = '{"v":1}';
    t.after(() => p.context().close());
    await seedSlot(p, bad);
    await p.goto(url + '#qiushe');
    const saves = p.locator('[data-kind="saves"]');
    await saves.getByText(/已停止自动覆盖/).waitFor();
    assert.equal(await p.locator(autumn).count(), 0);
    await saves.locator(spring).click();
    await p.locator(origin).waitFor();
    assert.equal(await slotValue(p), bad);
    await p.locator(autumn).click();
    await saves.getByText(/已停止自动覆盖/).waitFor();
    assert.equal(await slotValue(p), bad);
    await saves.locator(spring).click();
    await p.locator('[data-do="originSettle"]').click();
    await p.waitForFunction(() => !!window.__dao?.game.ask('growth').origin);
    assert.equal(await slotValue(p), bad);
  });

  for (const [width, height] of [
    [390, 760],
    [360, 640],
  ]) {
    const size = width + 'x' + height;
    await t.test(size + ' 竖持落脚单', async t => {
      const p = await browser.newPage({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
      });
      t.after(() => p.context().close());
      await p.goto(url);
      const body = p.locator('#app.rotated.compact .settle-body');
      await body.waitFor();
      const outer = await body.boundingBox();
      assert.ok(outer);
      const arrows = await body.locator('.settle-arrow').all();
      assert.equal(arrows.length, 8);
      if (width === 390) {
        for (const arrow of arrows) {
          const inner = await arrow.boundingBox();
          assert.ok(inner && inner.x >= outer.x && inner.y >= outer.y);
          assert.ok(inner.x + inner.width <= outer.x + outer.width + 0.5);
          assert.ok(inner.y + inner.height <= outer.y + outer.height + 0.5);
        }
      }
      await p.evaluate(() => document.fonts.ready.then(() => true));
      await shot(p, '172-settle-' + size + '.png');
    });
  }
});
