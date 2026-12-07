import assert from 'node:assert/strict';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { FIRE } from '../../src/content/cook-fire.js';
import { bestFire, must, newGame, settle, stocked, STOVE } from '../helpers.js';
import { frames, until } from './browser.js';

export function afternoon(burnt = false, empty = false) {
  let g = newGame(burnt ? 9 : 42);
  settle(g);
  while (g.ask('clock').day < 38) must(g, 'sleep');
  g = stocked(g, { newRice: 6, pork: 6, ginger: 6, egg: 6, wood: 12 });
  const recipe = burnt
    ? { items: ['newRice', 'egg'], method: 'fry', servings: 1, at: STOVE }
    : { items: ['newRice', 'pork', 'ginger'], method: 'stew', servings: 3, at: STOVE };
  const best = bestFire(g, recipe);
  const plan = g.ask('cook.preview', recipe).plan;
  const over = best[0][0] + plan.color + 3 * plan.colorLong + FIRE.near + 100;
  const log = burnt ? [...best.filter(([, act]) => act !== 'serve'), [over, 'serve']] : best;
  must(g, 'cook', { ...recipe, log });
  const dish = g.ask('kitchen', STOVE).dishes.at(-1);
  assert.equal(dish.quality, burnt ? 'burnt' : 'great');
  if (burnt) must(g, 'dish.carry', { id: dish.id, at: STOVE });
  else if (!empty) must(g, 'pot.carry', { pot: dish.pot, at: STOVE });
  must(g, 'travel.to', { to: 'tea' });
  let minute = g.ask('clock').minute;
  while (minute < 720) {
    must(g, 'clock.advance', { minutes: Math.min(120, 720 - minute) });
    minute = g.ask('clock').minute;
  }
  return g;
}

export async function confirmFeast(page) {
  const button = page.locator('.feast-bar [data-do="feastConfirm"]');
  await button.click();
  if (
    await page.evaluate(() => {
      const { feastStage, feastPick } = window.__dao.shell.get();
      return !feastStage && !!feastPick;
    })
  )
    await button.click();
}

export async function checkFeastService({
  p,
  touch,
  g,
  emptyHanded,
  fullTable,
  ready,
  load,
  capture,
  tap,
  tapAt,
  confirm,
  result,
}) {
  await ready();
  assert.equal(await p.evaluate(() => window.__dao.world.scene().player.tile.y), 8);
  assert.equal(
    await p.evaluate(
      () =>
        window.__dao.world
          .scene()
          .children.list.filter(s => s.texture?.key?.startsWith('feast:teaBowl')).length,
    ),
    2,
  );
  assert.equal(
    await p.evaluate(
      () =>
        window.__dao.world
          .scene()
          .children.list.filter(
            s => s.texture?.key === 'feast:teaCup' || s.texture?.key === 'feast:festivalTeaCounter',
          ).length,
    ),
    0,
  );
  await capture('1-tea');
  load(emptyHanded);
  await ready();
  await p.waitForFunction(() => window.__dao.game.ask('banquet').open);
  assert.equal(
    await p.evaluate(() => {
      const s = window.__dao.world.scene();
      return s.villagers.filter(v => s.feast.seated(v)).length;
    }),
    6,
  );
  assert.equal(
    await p.evaluate(() => {
      const table = window.__dao.game.ask('banquet');
      return table.dishes.filter(d => d.common && d.left === d.portions).length;
    }),
    1,
  );
  const fullPot = await p.evaluate(
    () =>
      window.__dao.world.scene().children.list.find(s => s.texture?.key?.startsWith('feast:pot:'))
        ?.texture.key,
  );
  assert.ok(fullPot, '空手赴席也有真实公锅');
  assert.equal(await p.evaluate(() => window.__dao.game.ask('table').hands.length), 0);
  await capture('1-open-without-player-dish');
  load(fullTable.save());
  await ready();
  await tap();
  await confirm();
  await until(p, () => window.__dao.game.ask('banquet').sat);
  const count = await p.evaluate(() => {
    const scene = window.__dao.world.scene();
    const sprites = prefix => scene.children.list.filter(s => s.texture?.key?.startsWith(prefix));
    return [
      sprites('feast:pot:').length,
      sprites('feast:dish:').length,
      sprites('feast:dinerBowl').length,
      sprites('feast:teaCup').length,
      sprites('feast:festivalTeaCounter').length,
    ];
  });
  assert.deepEqual(count, [1, 8, 7, 7, 1], '满桌菜、各席饭碗与茶盏都在，壶留在茶摊');
  await capture('full-table');
  load(g.save());
  await ready();
  await tap();
  await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'), 450);
  assert.equal(await p.evaluate(() => window.__dao.game.ask('banquet').sat), false);
  await capture('2-served');
  await tap();
  await confirm();
  await until(p, () => window.__dao.game.ask('banquet').sat);
  await p.waitForFunction(() =>
    window.__dao.world.scene().children.list.some(s => s.texture?.key?.startsWith('feast:morsel:')),
  );
  await capture('3-eating');
  const smaller = await p.waitForFunction(
    full =>
      window.__dao.world
        .scene()
        .children.list.some(
          s => s.texture?.key?.startsWith('feast:pot:') && s.texture.key !== full,
        ),
    fullPot,
  );
  assert.ok(smaller, '同一口公锅按回放真实减量');
  await capture('3b-pot-depleted');
  if (touch) await p.locator('[data-do="feastSkip"]').click();
  await result.waitFor({ timeout: 45000 });
  assert.match(await result.locator('.feast-card-name b').textContent(), /社饭/);
  assert.equal(await result.locator('.feast-chip.festive').textContent(), '应景');
  const rule = await p.evaluate(() => window.__dao.game.ask('banquet'));
  const mine = rule.dishes.find(d => d.by === 'hero');
  assert.ok(rule.result.reactions.some(r => r.kind === 'praise'));
  assert.equal(await result.locator('.feast-chip.empty').count(), Number(mine.left === 0));
  assert.match(await result.locator('.feast-card-replies > p').textContent(), /都动了筷/);
  const rows = result.locator('.feast-card-replies li');
  assert.ok((await rows.count()) > 0 && (await rows.count()) <= 3);
  assert.doesNotMatch(await rows.allTextContents().then(r => r.join('')), /社饭/);
  assert.match(await result.locator('.feast-card-foot p').textContent(), /同席尝了/);
  const noScroll = () =>
    result.locator('.sheet').evaluate(el => el.scrollHeight <= el.clientHeight + 1);
  assert.ok(await noScroll(), '宴后卡单屏可见');
  await capture('4-result');
  if (touch) {
    await p.setViewportSize({ width: 640, height: 300 });
    await frames(p, 12);
    assert.ok(await noScroll(), '矮横屏也不需要滚动');
    await capture('5-tight-result');
    await p.setViewportSize({ width: 844, height: 390 });
    await frames(p, 12);
  }
  await result.getByRole('button', { name: '起身' }).click();
  await result.waitFor({ state: 'hidden' });
  const outcome = await p.evaluate(() => window.__dao.game.ask('banquet').result);
  if (!touch) {
    load(afternoon(true).save());
    await ready();
    await tap();
    await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'), 450);
    await tap();
    await confirm();
    await until(
      p,
      () => window.__dao.world.scene().villagers.some(v => v.emote?.texture?.key === 'emote:sweat'),
      1800,
    );
    assert.match(await p.evaluate(() => window.__dao.shell.get().toast?.text), /火跑快了吧/);
    await capture('5-burnt');
    await p.locator('[data-do="feastSkip"]').click();
    await result.waitFor();
    assert.match(await result.locator('.feast-card-replies li').textContent(), /火跑快了吧/);
    assert.doesNotMatch(await result.locator('.feast-card-replies').textContent(), /还想吃/);
    await capture('6-burnt-result');
    load(afternoon(false, true).save());
    await ready();
    await tap();
    await confirm();
    await until(p, () => window.__dao.game.ask('banquet').sat);
    await p.locator('[data-do="feastSkip"]').click();
    await result.waitFor();
    assert.match(await result.locator('.feast-card-dish').textContent(), /空手来坐坐/);
    assert.equal(await result.locator('.feast-chip').count(), 0);
    assert.match(await result.locator('.feast-card-foot p').textContent(), /同席尝了/);
    await capture('7-empty-result');
  }
  for (const [id, seat] of TEA_FEAST_SEATS.entries()) {
    const saved = structuredClone(g.save());
    const { x, y, dir, px, py } = seat;
    Object.assign(saved.state.world.people.hero, { x, y, dir });
    load(saved);
    await ready();
    const tapSeat = () => tapAt((px - 8) / 16, (py - 8) / 16);
    await tapSeat();
    await until(p, () => window.__dao.game.ask('banquet').dishes.some(d => d.by === 'hero'));
    assert.equal(await p.evaluate(() => window.__dao.game.ask('banquet').sat), false);
    await tapSeat();
    await confirm();
    await until(p, () => window.__dao.game.ask('banquet').sat);
    const picked = await p.evaluate(() => {
      const { game, world } = window.__dao;
      const { x, y, dir } = game.ask('hero');
      return {
        seat: game.ask('banquet').result.playerSeat,
        at: { x, y, dir },
        tile: world.scene().player.tile,
      };
    });
    assert.deepEqual(picked, { seat: id, at: { x, y, dir }, tile: { x, y } });
  }
  return outcome;
}
