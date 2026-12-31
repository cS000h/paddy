import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { KEY } from '../../src/platform/storage.js';
import { built, launch, serve, frames, until, shot } from './browser.js';
import { afternoon } from './feast-service.js';
import { checkFeastInteractions } from './feast-interactions.js';
import { checkFeastFilm } from './feast-film-browser.js';

test('桌面和手机点长桌上菜与落座；旁观、旧档、看完与跳过', checkFeastInteractions);

test(
  '席前暖场、开席举杯→逐口→见底→收尾、近夹远递、跳过一致、断网与 640×300 字幕不出画',
  checkFeastFilm,
);

const approaches = [
  [18, 10, ['ArrowLeft']],
  [17, 14, ['ArrowLeft', 'ArrowUp']],
  [12, 15, ['ArrowUp']],
  [6, 10, ['ArrowRight']],
  [12, 5, ['ArrowDown']],
];

const feet = page =>
  page.evaluate(() => {
    const { px, py } = window.__dao.world.scene().player;
    return { px, py };
  });

async function place(page, x, y) {
  await page.evaluate(
    ([x, y]) => {
      const actor = window.__dao.world.scene().player;
      actor.stop();
      actor.px = x * 16 + 8;
      actor.py = y * 16 + 13;
      actor.sync();
    },
    [x, y],
  );
}

async function checkRim(page, touch) {
  const stops = [];
  for (const [x, y, keys] of approaches) {
    await place(page, x, y);
    for (const key of keys) await page.keyboard.down(key);
    await frames(page, 150);
    for (const key of keys) await page.keyboard.up(key);
    const { px, py } = await feet(page);
    if (y >= 14)
      assert.ok(
        Math.hypot(px - (x * 16 + 8), py - (y * 16 + 13)) > 4,
        JSON.stringify({ x, y, px, py }),
      );
    stops.push([Math.round(px), Math.round(py)]);
    const across = ((px - 196) / 56) ** 2;
    const top = across + ((py - 165) / 34) ** 2;
    const skirt = across + ((py - 173) / 33) ** 2;
    assert.ok(top > 1 && !(py <= 206 && skirt < 1), JSON.stringify({ x, y, px, py }));
    if (!touch && keys.length === 2) {
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.caption')].every(node => {
          const opacity = Number(getComputedStyle(node).opacity);
          return opacity < 0.05 || opacity > 0.95;
        }),
      );
      await shot(page, '179-southeast.png');
    }
  }
  return stops;
}

async function sit(page, seat) {
  await page.evaluate(i => window.__dao.world.scene().feast.use(i), seat);
  await until(page, () => !!window.__dao.shell.get().feastPick);
  const at = await page.evaluate(() => window.__dao.world.scene().player.tile);
  const { x, y } = TEA_FEAST_SEATS[seat];
  assert.deepEqual(at, { x, y });
}

async function startFilm(page, touch = false) {
  if (touch) await page.touchscreen.tap(20, 150);
  const press = () =>
    touch ? page.locator('[data-id="do"]').tap() : page.locator('[data-do="feastConfirm"]').click();
  await press();
  if (
    await page.evaluate(() => {
      const { feastStage, feastPick } = window.__dao.shell.get();
      return !feastStage && !!feastPick;
    })
  )
    await press();
  await page.waitForFunction(() => window.__dao.shell.get().feastStage);
}

async function checkFilmInput(page, touch, viewport) {
  const active = () => page.evaluate(() => window.__dao.shell.get().feastStage);
  const clock = () => page.evaluate(() => window.__dao.world.scene().feast.stageProgress());
  const hit = touch
    ? page.touchscreen.tap.bind(page.touchscreen)
    : page.mouse.click.bind(page.mouse);
  const seated = await feet(page);
  for (const x of [0.24, 0.74, 0.79]) {
    const point = [Math.round(viewport.width * x), Math.round(viewport.height * 0.52)];
    assert.equal(
      await page.evaluate(([a, b]) => document.elementFromPoint(a, b)?.tagName, point),
      'CANVAS',
    );
    await hit(...point);
    await frames(page, 6);
    assert.deepEqual(await feet(page), seated);
    assert.equal(await active(), true);
  }
  await hit(viewport.width / 2, viewport.height / 2);
  assert.equal(await active(), true);
  await page.keyboard.press('Space');
  assert.equal(await active(), true);
  await page.keyboard.press('Enter');
  assert.equal(await active(), true);
  if (touch) await hit(viewport.width / 2, viewport.height / 2);

  const skip = page.locator('[data-do="feastSkip"]');
  const band = page.locator('.caption.band');
  await page.waitForFunction(() => {
    const node = document.querySelector('.caption.band');
    return node && Number(getComputedStyle(node).opacity) >= 0.95;
  });
  const rect = await skip.boundingBox();
  const subtitle = await band.boundingBox();
  assert.ok(rect && subtitle && rect.y + rect.height <= subtitle.y);
  assert.ok(rect.x >= 0 && rect.y >= 0 && rect.y < viewport.height / 2);
  assert.ok(rect.x + rect.width <= viewport.width);
  // 放映期间外围 HUD 仍露着：菜单能用，触屏还看得见摇杆圈
  assert.equal(await page.locator('#ui .vitals').isVisible(), true);
  if (touch) assert.equal(await page.locator('#ui .stick').isVisible(), true);

  // 菜单开着时放映暂停；Esc 先关菜单，不跳过这一场
  const menu = page.locator('[data-do="menu"]');
  if (touch) await menu.tap();
  else await menu.click();
  await page.waitForFunction(() => window.__dao.shell.get().modal?.kind === 'menu');
  assert.equal(await active(), true);
  const pausedAt = await clock();
  await page.waitForTimeout(180);
  assert.deepEqual(await clock(), pausedAt);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__dao.shell.get().modal);
  assert.equal(await active(), true);

  // 按一下只跳到当前这一段（开席段 / 席间段）的结尾
  const before = await clock();
  if (touch) await skip.tap();
  else await skip.click();
  if (before.elapsed < 2500) {
    await page.waitForFunction(
      () => window.__dao.world.scene().feast.stageProgress()?.elapsed >= 2500,
    );
    assert.equal(await active(), true, '开席按一下只跳到开席结尾');
    await shot(page, touch ? '179-phone-stage.png' : '179-desktop-stage.png');
    if (touch) await skip.tap();
    else await skip.click();
  } else assert.equal(await active(), false);
  await page.getByRole('dialog', { name: '席间小结' }).waitFor();
  assert.equal(await active(), false);
  await skip.waitFor({ state: 'hidden' });
}

test('五向走不进圆桌、八席可到、放映不锁菜单和摇杆，按钮或 Esc 按段跳过、离席照常收尾', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const server = await serve(built());
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/?debug';
  const game = afternoon(false, true);
  const saved = JSON.stringify(game.save());
  game.stop();
  const ready = p => p.waitForFunction(() => window.__dao?.world.scene()?.feast?.open());

  for (const touch of [false, true]) {
    const viewport = touch ? { width: 640, height: 300 } : { width: 1280, height: 800 };
    const p = await browser.newPage({ viewport, hasTouch: touch });
    try {
      const errors = [];
      p.on('pageerror', error => errors.push(String(error)));
      await p.addInitScript(([key, raw]) => localStorage.setItem(key, raw), [KEY, saved]);
      await p.goto(url);
      await ready(p);
      await p.evaluate(() => document.fonts.ready.then(() => true));
      const stops = await checkRim(p, touch);
      t.diagnostic((touch ? '手机' : '桌面') + '五向脚点 ' + JSON.stringify(stops));
      for (const seat of TEA_FEAST_SEATS.keys()) {
        await place(p, 17, 14);
        await sit(p, seat);
        await p.keyboard.press('Escape');
        await p.locator('.feast-bar').waitFor({ state: 'hidden' });
      }
      await sit(p, 1);
      await startFilm(p, touch);
      await checkFilmInput(p, touch, viewport);

      if (!touch) {
        await p.reload();
        await ready(p);
        await sit(p, 1);
        await startFilm(p);
        const result = p.getByRole('dialog', { name: '席间小结' });
        for (let i = 0; i < 3 && !(await result.isVisible()); i++) {
          await p.keyboard.press('Escape');
          await p.waitForTimeout(120);
        }
        await result.waitFor();
        assert.equal(await p.evaluate(() => window.__dao.shell.get().feastStage), false);
      }

      // 放映时按住方向走出座位：马上收尾，不弹出席间小结，桌边乡邻照常留在席上
      await p.reload();
      await ready(p);
      await sit(p, 1);
      await startFilm(p, touch);
      if (touch) {
        const box = await p.locator('#ui .stick').boundingBox();
        assert.ok(box);
        const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const session = await p.context().newCDPSession(p);
        const drag = (type, touchPoints) =>
          session.send('Input.dispatchTouchEvent', { type, touchPoints });
        await drag('touchStart', [finger]);
        await drag('touchMove', [{ ...finger, y: finger.y + box.height * 0.45 }]);
        await until(p, () => !window.__dao.shell.get().feastStage, 300);
        await drag('touchEnd', []);
        await session.detach();
      } else {
        await p.keyboard.down('ArrowDown');
        await until(p, () => !window.__dao.shell.get().feastStage, 300);
        await p.keyboard.up('ArrowDown');
      }
      const left = await p.evaluate(() => {
        const s = window.__dao.world.scene();
        return {
          tile: s.player.tile,
          modal: window.__dao.shell.get().modal?.kind ?? null,
          skipHidden: document.querySelector('[data-do="feastSkip"]').hidden,
          progress: s.feast.stageProgress(),
        };
      });
      assert.notDeepEqual(left.tile, { x: TEA_FEAST_SEATS[1].x, y: TEA_FEAST_SEATS[1].y });
      assert.notEqual(left.modal, 'feastResult');
      assert.equal(left.skipHidden, true);
      assert.equal(left.progress, null);
      assert.deepEqual(errors, []);
    } finally {
      await p.context().close();
    }
  }
});
