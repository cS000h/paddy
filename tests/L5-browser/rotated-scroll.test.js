import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';
import { KEY } from '../../src/platform/storage.js';
import { newGame, settle } from '../helpers.js';
import { launch, open, tap, until } from './browser.js';

const portrait = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

async function openStove(page) {
  await tap(page, 10, 8);
  await until(page, () => window.__dao.shell.get().modal?.kind === 'kitchen');
  const sheet = page.locator('[data-kind="kitchen"] .sheet');
  assert.match(await sheet.locator('h2').textContent(), /^家里的灶台/);
  return sheet;
}

const sendTouch = (cdp, type, point) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });

async function move(cdp, start, dx, dy, steps) {
  await sendTouch(cdp, 'touchStart', start);
  for (let step = 1; step <= steps; step++) {
    await sendTouch(cdp, 'touchMove', {
      x: start.x + (dx * step) / steps,
      y: start.y + (dy * step) / steps,
    });
  }
}

async function swipe(cdp, start, dx, dy, steps) {
  await move(cdp, start, dx, dy, steps);
  await sendTouch(cdp, 'touchEnd');
}

const center = async locator => {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height / 2 };
};

const rotated = () => window.__dao.platform.viewport.size().rotated;

async function withSavedGame(browser, port) {
  const game = newGame(1);
  settle(game, { origin: 'flood-boat' });
  const page = await browser.newPage(portrait);
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => message.type() === 'error' && errors.push(message.text()));
  await page.addInitScript(
    ([key, save]) => localStorage.setItem(key, save),
    [KEY, JSON.stringify(game.save())],
  );
  await page.goto(`http://127.0.0.1:${port}/?debug`);
  await page.waitForFunction(() => window.__dao?.world.scene()?.player);
  return { page, errors };
}

async function longPanel(panel) {
  await panel.evaluate(el => {
    // 让面板总有下方内容可翻，不依赖开局食材和手记条目的多少。
    const content = document.createElement('div');
    content.style.height = '900px';
    el.append(content);
  });
}

async function inertiaByRefreshRate(page) {
  return page.evaluate(async () => {
    const { rotatedScroll } = await import('/src/platform/rotated-scroll.js');
    const scroller = document.createElement('div');
    scroller.style.cssText = 'height: 100px; overflow-y: auto';
    const content = document.createElement('div');
    content.style.height = '3000px';
    scroller.append(content);
    document.body.append(scroller);

    const request = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    const callbacks = new Map();
    let id = 0;
    window.requestAnimationFrame = callback => {
      callbacks.set(++id, callback);
      return id;
    };
    window.cancelAnimationFrame = id => callbacks.delete(id);
    const pointer = (type, x, timeStamp) => {
      const event = new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
      });
      Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      content.dispatchEvent(event);
    };
    try {
      rotatedScroll(scroller, {
        size: () => ({ rotated: true }),
        toLocalDelta: (dx, dy) => ({ x: dy, y: -dx }),
        onChange() {},
      });
      return [60, 90, 120].map(hz => {
        scroller.scrollTop = 0;
        pointer('pointerdown', 0, 0);
        pointer('pointermove', 10, 100);
        pointer('pointerup', 10, 100);
        const before = scroller.scrollTop;
        for (let frame = 0; frame <= (hz * 3) / 10; frame++) {
          const pending = [...callbacks.values()];
          callbacks.clear();
          for (const callback of pending) callback(100 + (1000 * frame) / hz);
        }
        return scroller.scrollTop - before;
      });
    } finally {
      window.requestAnimationFrame = request;
      window.cancelAnimationFrame = cancel;
      scroller.remove();
    }
  });
}

async function delayedReleaseClick(button) {
  return button.evaluate(async el => {
    const pointer = (type, clientX) => {
      el.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX,
        }),
      );
    };
    pointer('pointerdown', 0);
    pointer('pointermove', 12);
    pointer('pointerup', 12);
    // 真机可能在松手后的另一轮任务里才送来点击。
    await new Promise(resolve => setTimeout(resolve, 40));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    el.dispatchEvent(click);
    return click.defaultPrevented;
  });
}

test('竖持触控能翻灶台，划动收手不误按，点按和遛鱼照常', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  await server.listen();
  const browser = await launch();
  try {
    assert.ok(browser, '需要本机 Chrome 执行真实触控测试');
    const port = server.httpServer.address().port;
    const { page, errors } = await withSavedGame(browser, port);
    assert.equal(await page.evaluate(rotated), true);
    await t.test('60、90、120Hz 的三百毫秒惯性距离接近', async () => {
      const [standard, ...high] = await inertiaByRefreshRate(page);
      assert.ok(standard > 15, '低速惯性应累积亚像素位移');
      for (const offset of high) {
        assert.ok(Math.abs(offset - standard) <= 2, `惯性距离：${standard} / ${offset}`);
      }
    });
    const cdp = await page.context().newCDPSession(page);
    const sheet = await openStove(page);
    await longPanel(sheet);
    const scrollTop = () => sheet.evaluate(el => el.scrollTop);
    const start = await center(sheet);
    const before = await scrollTop();
    // 惯性按松手前一百毫秒里的真实速度算：没有显卡的机器画世界一帧就超过它，翻动时先不画。
    const drawing = on =>
      page.evaluate(go => {
        const { loop } = window.__dao.world.scene().game;
        go ? loop.wake() : loop.sleep();
      }, on);
    await drawing(false);
    await move(cdp, { x: start.x - 60, y: start.y }, 120, 0, 8);
    const dragged = await scrollTop();
    await sendTouch(cdp, 'touchEnd');
    assert.ok(dragged > before, '物理向右划应翻到画面下方的灶台内容');
    await page.waitForFunction(
      offset => document.querySelector('.sheet').scrollTop > offset,
      dragged,
      { timeout: 1500 },
    );
    await sendTouch(cdp, 'touchStart', start);
    const stopped = await scrollTop();
    await page.evaluate(
      () =>
        new Promise(resolve => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
    assert.equal(await scrollTop(), stopped, '再次按下应打断惯性');
    await sendTouch(cdp, 'touchCancel');
    await drawing(true);

    const recipes = sheet.locator('[data-do="recipes"]');
    // 起点和终点都在菜谱键内，验证 Chrome 送来的 click 被捕获并阻止。
    await sheet.evaluate(el => (el.scrollTop = 0));
    await recipes.evaluate(el => {
      const record = [];
      el.closest('#app').ownerDocument.addEventListener('click', event => record.push(event), {
        capture: true,
      });
      el.releaseClicks = record;
    });
    const button = await center(recipes);
    await swipe(cdp, { x: button.x - 5, y: button.y }, 12, 0, 1);
    assert.deepEqual(
      await recipes.evaluate(el => el.releaseClicks.map(event => event.defaultPrevented)),
      [true],
    );
    assert.equal(await page.evaluate(() => window.__dao.shell.get().modal?.kind), 'kitchen');
    assert.equal(await delayedReleaseClick(recipes), true, '定时器之后送出的点击仍应被拦截');
    await recipes.tap();
    await page.locator('[data-kind="recipes"]').waitFor();
    await page.locator('[data-do="backKitchen"]').tap();
    await page.locator('[data-kind="kitchen"] [data-do="close"]').tap();

    await page.locator('.menu-btn[data-do="journal"]').tap();
    const journal = page.locator('.journal > section');
    await longPanel(journal);
    const note = await center(journal);
    await swipe(cdp, { x: note.x - 40, y: note.y }, 80, 0, 5);
    assert.ok(await journal.evaluate(el => el.scrollTop > 0), '旋转后的手记也能翻页');
    await page.locator('.journal header [data-do="journal"]').tap();

    await tap(page, 38, 20);
    await until(page, () => window.__dao.shell.get().modal?.kind === 'fishing');
    await page.locator('[data-do="fishCast"].main').tap();
    await page.evaluate(() => {
      const { shell } = window.__dao;
      const modal = shell.get().modal;
      const bite = modal.events.find(event => event.kind === 'bite');
      if (!bite) throw new Error('这一竿没有咬口');
      // 在咬口里按真实提竿按钮，省去等待真实时钟和浏览器调度的误差。
      shell.set({ modal: { ...modal, started: performance.now() - bite.at - 50 } });
      document.querySelector('[data-do="fishHook"]').click();
    });
    const hold = await center(page.locator('button[data-fish-hold]'));
    await sendTouch(cdp, 'touchStart', hold);
    await page.waitForFunction(
      () => parseFloat(document.querySelector('[data-fish-line]').style.width) > 0,
    );
    await sendTouch(cdp, 'touchEnd');
    assert.ok(await page.locator('[data-fish-state]').isVisible());
    assert.deepEqual(errors, []);

    for (const options of [
      { ...portrait, viewport: { width: 844, height: 390 } },
      { viewport: { width: 1280, height: 720 } },
    ]) {
      const { page: straight, errors: straightErrors } = await open(browser, port, options);
      assert.equal(await straight.evaluate(rotated), false);
      const straightSheet = await openStove(straight);
      assert.equal(await straightSheet.evaluate(el => getComputedStyle(el).touchAction), 'pan-y');
      const recipes = straightSheet.locator('[data-do="recipes"]');
      await (options.hasTouch ? recipes.tap() : recipes.click());
      await straight.locator('[data-kind="recipes"]').waitFor();
      assert.deepEqual(straightErrors, []);
      await straight.context().close();
    }
  } finally {
    await browser?.close();
    await server.close();
  }
});
