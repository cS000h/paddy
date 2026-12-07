import assert from 'node:assert/strict';
import { frames, shot, tap, until } from './browser.js';
import { greetLine } from '../../src/world/banter.js';

const pose = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const s = window.__dao.world.scene();
      s.player.stop();
      s.player.px = x * 16 + 8;
      s.player.py = y * 16 + 13;
      s.player.sync();
      s.cameras.main.centerOn(s.player.px, s.player.py);
    },
    [x, y],
  );

const readyCaption = (page, selector) =>
  page.waitForFunction(
    sel =>
      [...document.querySelectorAll(sel)].some(el => Number(getComputedStyle(el).opacity) >= 0.9),
    selector,
  );

export async function checkFeastRoad(page, device) {
  await pose(page, 15, 13);
  const pair = await page.evaluate(() => {
    const { world, game, shell } = window.__dao;
    shell.set({ toast: null });
    const s = world.scene();
    const { menu } = game.ask('banquet');
    const pot = menu.find(d => d.common);
    const other = menu.find(d => d.by === 'aman' && d.by !== pot.by);
    // 错峰作息由 #155 排定。这里在席前把两位放到同一段路上，
    // 用真的座位查询、菜单数据和角色步态测画面接线。
    s.villagers.forEach(v => v.setVisible(false));
    for (const [index, id] of [pot.by, other.by].entries()) {
      const actor = s.villagers.find(v => v.id === id);
      actor.place({ x: 11 + index, y: 14 + index });
      actor.setVisible(true);
      actor.plan = { ...actor.plan, map: 'tea' };
      actor.walk(Array.from({ length: 14 }, (_, i) => ({ x: 12 + index + i, y: 14 + index })));
    }
    return [pot, other];
  });
  const projected = pair.map(d => d.by);
  await frames(page, 8);
  const held = await page.evaluate(() => {
    const s = window.__dao.world.scene();
    return s.children.list
      .filter(v => v.visible && v.texture?.key?.startsWith('held:'))
      .map(v => v.texture.key);
  });
  assert.ok(held.includes('held:wok_held'));
  assert.equal(held.filter(key => key === 'held:plate_held' || key === 'held:bowl_held').length, 1);
  await shot(page, '158-' + device + '-carry.png');

  const replies = page.locator('.caption.head[data-who]');
  for (const who of projected)
    await page.locator('.caption.head[data-who="' + who + '"]').waitFor();
  for (const who of projected) await readyCaption(page, '.caption.head[data-who="' + who + '"]');
  assert.equal(await replies.count(), 2);
  const bubbles = await replies.evaluateAll(rows =>
    rows.map(el => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    }),
  );
  const [a, b] = bubbles;
  assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]);
  assert.ok(
    await page.evaluate(ids => {
      const s = window.__dao.world.scene();
      return s.villagers.filter(v => ids.includes(v.id)).every(v => v.moving && v.dir === 'right');
    }, projected),
  );
  await shot(page, '158-' + device + '-banter.png');

  await pose(page, 18, 13);
  const greetings = pair.map(d => greetLine(38, d.by, 'road', d).fallback);
  await page.waitForFunction(
    lines => lines.includes(window.__dao.shell.get().toast?.text),
    greetings,
  );

  await page.evaluate(() => {
    window.__dao.shell.set({ toast: null });
    return window.__dao.game.dispatch('clock.advance', { minutes: 30 });
  });
  const start = await page.evaluate(() => window.__dao.world.heroAt());
  assert.ok(start.x >= 16);
  await tap(page, 13, 14);
  await until(page, () => {
    const at = window.__dao.world.heroAt();
    return at.x === 13 && at.y === 14;
  });
  await readyCaption(page, '.caption.head[data-who]');
  assert.ok(
    await page.evaluate(() => {
      const voice = window.__dao.shell.get().toast;
      const s = window.__dao.world.scene();
      const who = s.villagers.find(v => v.id === voice?.who);
      return who && s.feast.seated(who);
    }),
  );
  assert.equal(await page.locator('.caption.head[data-who] .bubble-ico').count(), 0);
  await shot(page, '158-' + device + '-welcome.png');

  const offscreenLine = greetLine(38, 'aman', 'early').fallback;
  await page.evaluate(text => {
    const { world, shell } = window.__dao;
    const actor = world.scene().villagers.find(v => v.id === 'aman');
    actor.setVisible(false);
    shell.toast(text, false, false, 'aman');
  }, offscreenLine);
  assert.equal(await page.locator('.caption.band').textContent(), '阿满：' + offscreenLine);
}
