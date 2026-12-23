import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { dine, must, newGame, stocked, STOVE, travel, wares } from '../helpers.js';

const bowl = items => ({ items, method: 'stew', at: STOVE });
const recipes = [
  [['stickyRice', 'redBean'], '糍团', '糍团'],
  [['newRice', 'pork', 'ginger'], '社饭', '新米社饭'],
  [['stickyRice'], '糯米饭', '糯米饭'],
  [['newRice'], '白粥', '新米粥'],
];
const on = day => {
  const g = newGame();
  while (g.ask('clock').day < day) must(g, 'sleep');
  return g;
};
const ready = day =>
  stocked(on(day), {
    stickyRice: 6,
    redBean: 6,
    newRice: 6,
    'newRice.fine': 2,
    pork: 6,
    ginger: 6,
    wood: 10,
  });
const cook = (g, items) => {
  const out = g.dispatch('cook', bowl(items));
  assert.equal(out.ok, true, out.reason);
  return out.facts.find(f => f.type === 'meal.cooked').data;
};

test('秋社四种应景吃食；新米粥保留白粥底名，普通米不冒充新米', () => {
  const g = ready(38);
  for (const [items, base, name] of recipes) {
    const p = g.ask('cook.preview', bowl(items));
    assert.equal(p.base, base);
    assert.equal(p.name, name);
    assert.equal(p.festival, '秋社');
    const c = cook(g, items);
    assert.equal(c.fits, true);
    assert.equal(c.name, name);
  }
  const plain = g.ask('cook.preview', bowl(['rice']));
  assert.equal(plain.name, '白粥');
  assert.equal(plain.festival, undefined);
  const fine = g.ask('cook.preview', { items: ['newRice.fine', 'egg'], method: 'fry', at: STOVE });
  assert.equal(fine.fresh, true);
  assert.equal(fine.base, '蛋炒饭');
  assert.match(fine.name, /新米蛋炒饭/);
  assert.ok(
    g.ask('cook.preview', { items: ['stickyRice', 'redBean'], method: 'roast', at: STOVE }).ok,
  );
  const saved = structuredClone(g.save());
  assert.equal(saved.version, newGame().save().version);
  assert.ok(
    g
      .ask('kitchen', STOVE)
      .dishes.every(d => !Object.hasOwn(d, 'festival') && !Object.hasOwn(d, 'fits')),
  );
  const reloaded = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  assert.deepEqual(reloaded.save(), g.save());
});

test('非秋社没有应景；前一天煮，秋社当天吃仍加 2，一桌两样只加一次', () => {
  for (const day of [37, 39]) {
    const g = ready(day);
    for (const [items] of recipes)
      assert.equal(g.ask('cook.preview', bowl(items)).festival, undefined);
    const c = cook(g, ['stickyRice', 'redBean']);
    assert.equal(c.fits, undefined);
    if (day === 39) assert.equal(dine(g, [c.ids[0]]).fits, undefined);
  }
  const g = wares(ready(37), { bowl: 2 });
  const a = cook(g, ['stickyRice', 'redBean']);
  const b = cook(g, ['newRice']);
  must(g, 'sleep');
  const result = dine(g, [a.ids[0], b.ids[0]]);
  assert.equal(result.fits, true);
  const bonuses = g.ask('ledger').filter(e => e.k === 'mood' && e.why === '秋社吃得应景');
  assert.equal(bonuses.length, 1);
  assert.equal(bonuses[0].d, 2);
});

test('赤豆只在秋冬摆上村口杂货铺，秋社当天可以买到', () => {
  const stockedAt = day =>
    on(day)
      .ask('market')
      .wares.find(row => row.item === 'redBean');
  assert.equal(stockedAt(1), undefined);
  assert.equal(stockedAt(18), undefined);
  assert.ok(stockedAt(45));
  const g = on(38);
  travel(g, 'market');
  const at = { x: 14, y: 11 },
    shop = 'market';
  must(g, 'market.visit', { shop, at });
  const entry = g.ask('market').wares.find(row => row.item === 'redBean');
  assert.ok(entry.left >= 2 && entry.left <= 4);
  must(g, 'market.buy', { shop, at, item: 'redBean' });
  assert.equal(g.ask('market').wares.find(row => row.item === 'redBean').left, entry.left - 1);
});
