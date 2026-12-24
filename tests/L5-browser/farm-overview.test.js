// L5-21：左上角「地里」一行全零隐藏、有数按优先级显示、手记打开隐藏、目标全完仍保留，并留存三尺寸及次日清早便条截图。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { root, launch, serve, open, until, frames, shot } from './browser.js';
import { KEY } from '../../src/platform/storage.js';
import { GOALS } from '../../src/content/guide.js';
import { SOIL } from '../../src/content/items.js';

const outDir = path.join(root, '.cache', 'test-farm-overview');

async function loadSave(page, url, save) {
  await page.goto(new URL('fixture', url).href);
  await page.evaluate(([k, data]) => localStorage.setItem(k, JSON.stringify(data)), [KEY, save]);
  await page.goto(url);
  await until(page, () => window.__dao?.world.scene()?.map?.id === 'yard');
  const close = page.locator('[data-do="close"]');
  if (await close.isVisible()) await close.click();
  await frames(page, 10);
}

test('左上角地里一行显隐、全目标完成后保留及三端布局与清早便条截图', async t => {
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
  const url = `http://127.0.0.1:${port}/?debug`;
  try {
    // 1. 桌面 1280×800：开局未锄地时无「地里」一行
    const held = await open(browser, port, { viewport: { width: 1280, height: 800 } });
    const p = held.page;
    await p.route('**/fixture', route =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }),
    );
    assert.equal(
      await p.locator('[data-id="next"] [data-field]').count(),
      0,
      '未锄地不应显示地里一行',
    );

    // 锄一格未种的干空地（water=0），再浇润：没种菜时不显示「地里」一行
    await p.evaluate(() => {
      const { game } = window.__dao;
      const at = { x: 6, y: 18, dir: 'down' };
      game.dispatch('farm.till', { x: 6, y: 19, at });
    });
    await frames(p, 5);
    assert.equal(
      await p.locator('[data-id="next"] [data-field]').count(),
      0,
      '锄过没种的空地不显示地里一行',
    );
    await p.evaluate(() => {
      const { game } = window.__dao;
      const at = { x: 6, y: 18, dir: 'down' };
      game.dispatch('farm.water', { x: 6, y: 19, at });
    });
    await frames(p, 5);
    assert.equal(
      await p.locator('[data-id="next"] [data-field]').count(),
      0,
      '地里全润且全零时不显示',
    );

    // 造出 能收 1 · 积水 1 · 该浇 1 · 干 1（并覆盖到次日清早便条的场景）
    const saveWithFields = await p.evaluate(soakMax => {
      const saved = structuredClone(window.__dao.game.save());
      const plots = saved.state.world.land.yard.plots;
      const base = {
        wet: true,
        crop: 'qingcai',
        age: 0,
        water: 18,
        drained: false,
        fert: 6,
        weeds: false,
        bugs: false,
        fed: 0,
        last: null,
      };
      plots['6,19'] = { ...base, age: 3 }; // ripe
      plots['7,19'] = { ...base, age: 1, water: 12 }; // thirsty (12 - 6 < 8)
      plots['8,19'] = { ...base, age: 1, water: 2 }; // dry
      plots['9,19'] = { ...base, age: 1, water: soakMax }; // soggy
      saved.state.world.weather.history = ['sunny'];
      saved.state.world.weather.tomorrow = 'fog'; // 明天雾天水不掉，方便看积水+该浇便条
      return saved;
    }, SOIL.waterMax);
    await loadSave(p, url, saveWithFields);

    const fieldText = await p.locator('[data-id="next"] [data-field]').textContent();
    assert.equal(fieldText, '能收 1 · 积水 1 · 该浇 1 · 干 1');
    await shot(p, '68-desktop.png');

    // 打开手记时，左上角整块「下一步」（含「地里」）一起隐藏
    await p.locator('[data-do="journal"]').first().click();
    assert.equal(await p.locator('[data-id="next"]').isHidden(), true);
    await p.locator('[aria-label="收起手记"]').click();
    assert.equal(await p.locator('[data-id="next"]').isHidden(), false);

    // 全部手记目标做完后，只剩「地里」这一行，不再整块消失
    const saveAllDone = structuredClone(saveWithFields);
    for (const g of GOALS) saveAllDone.state.world.guide.done[g.id] = 1;
    await loadSave(p, url, saveAllDone);
    assert.equal(await p.locator('[data-id="next"]').isHidden(), false);
    assert.equal(await p.locator('[data-id="next"] [data-step]').count(), 0);
    assert.equal(
      await p.locator('[data-id="next"] [data-field]').textContent(),
      '能收 1 · 积水 1 · 该浇 1 · 干 1',
    );

    // 2. 睡一觉看第二天清早便条（含「院里院外」地里提醒）并截图
    await p.evaluate(() => window.__dao.shell.set({ modal: { kind: 'sleep' } }));
    await p.locator('button[data-do="sleep"]').click();
    await until(p, () => window.__dao.shell.get().modal?.kind === 'notes');
    await p.waitForTimeout(300);
    const notesText = await p.locator('.sheet').textContent();
    assert.match(notesText, /院里院外/);
    assert.match(notesText, /该浇了/);
    assert.match(notesText, /泡着没长/);
    await shot(p, '68-dawn-note.png');
    await p.locator('[data-do="close"]').click();

    // 3. 横屏手机 844×390（compact）和矮屏 740×340（compact + tight）检查并截图
    const checkViewport = async (width, height, name) => {
      const ctx = await browser.newContext({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
      });
      const page = await ctx.newPage();
      await page.route('**/fixture', route =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }),
      );
      await loadSave(page, url, saveWithFields);
      const box = await page.evaluate(() => {
        const next = document.querySelector('[data-id="next"]');
        const step = next.querySelector('[data-step]')?.getBoundingClientRect();
        const field = next.querySelector('[data-field]')?.getBoundingClientRect();
        return {
          hidden: next.hidden,
          stepBottom: step?.bottom,
          fieldTop: field?.top,
          nextBottom: next.getBoundingClientRect().bottom,
          appClass: document.getElementById('app').className,
        };
      });
      assert.equal(box.hidden, false);
      assert.ok(box.fieldTop >= box.stepBottom - 2, '地里一行不能挡住下一步');
      assert.ok(box.nextBottom <= height, '左上角指示卡不能超出屏幕');
      await shot(page, name);
      await ctx.close();
    };

    await checkViewport(844, 390, '68-phone-landscape.png');
    await checkViewport(740, 340, '68-phone-tight.png');

    // 4. 640×300：点开纸签，做法说明看得见，不出屏幕、不压右上角
    const low = await open(browser, port, {
      viewport: { width: 640, height: 300 },
      isMobile: true,
      hasTouch: true,
    });
    const next = low.page.locator('[data-id="next"]');
    // 说明可能正自动展开着：先收成一行，再自己点开
    await next.evaluate(el => el.classList.remove('open'));
    assert.equal(await next.locator('small').isVisible(), false);
    const shut = await next.boundingBox();
    await next.tap();
    assert.equal(await next.locator('small').isVisible(), true, '矮屏点开要看得到做法');
    assert.match(await next.locator('small').innerText(), /菜地[\s\S]*点右下的\s*做/);
    const box = await next.boundingBox();
    const right = await low.page.locator('#ui .vitals').boundingBox();
    assert.ok(box.height > shut.height);
    assert.ok(box.x >= 0 && box.y >= 0 && box.y + box.height <= 300, JSON.stringify(box));
    assert.ok(box.x + box.width <= right.x, '纸签不压右上角那排');
    await shot(low.page, 'hang-tag-640x300.png');
    assert.deepEqual(low.errors, []);
    assert.deepEqual(held.errors, []);
  } finally {
    await server.close();
    await browser.close();
  }
});
