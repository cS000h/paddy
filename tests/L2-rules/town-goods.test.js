// L2-42 县城新货（G-42，数照 A-12 第四节）：托阿满捎菜种、头道香油；种出来的菜、新菜谱
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, plotAt, stored, FIELD, bestFire, STOVE } from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { ERRANDS } from '../../src/content/town.js';
import { ITEMS, CROPS } from '../../src/content/items.js';
import { RECIPES } from '../../src/content/recipes.js';

function tweak(g, fn) {
  const saved = JSON.parse(JSON.stringify(g.save()));
  fn(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}
function toAman(g) {
  const p = g.ask('residents').find(v => v.id === 'aman');
  assert.ok(p.visible, '阿满在村里');
  if (p.map !== g.ask('hero').map) must(g, 'travel.to', { to: p.map });
  return { x: p.x, y: p.y };
}
const sleepTo = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
};

test('菜种只在当季托捎：一包四份，回村那天清早放进家里；香油一瓶六回；一包只占一个名额，可以一捎再捎', () => {
  const g = tweak(newGame(), w => (w.households.home.coins = 1000));
  sleepTo(g, 2);
  const at = toAman(g);
  const offer = g.ask('town').offer.map(o => o.id);
  assert.ok(offer.includes('seed.eggplant') && offer.includes('oil.sesame'));
  assert.ok(!offer.includes('seed.peaShoot'), '开春不捎冬天的豆苗种');
  assert.match(refused(g, 'town.ask', { item: 'seed.peaShoot', at }), /时节/);
  const coins = g.ask('home').coins;
  must(g, 'town.ask', { item: 'seed.eggplant', at });
  const e = ERRANDS['seed.eggplant'];
  assert.equal(g.ask('home').coins, coins - e.price - e.fee);
  assert.ok(e.price + e.fee >= 21 && e.price + e.fee <= 26, '整包 21–26 文');
  must(g, 'town.ask', { item: 'oil.sesame', at });
  sleepTo(g, 4);
  assert.equal(stored(g, 'seedEggplant'), 4);
  assert.equal(stored(g, 'sesameOil'), 6);
  // 到了还能再捎
  const again = toAman(g);
  must(g, 'town.ask', { item: 'seed.eggplant', at: again });
});

test('四样县城菜：单季、单收，地力足也只收一份；卖价茄子苦瓜蜜薯 6 文、豆苗 5 文；种子和香油卖不了', () => {
  for (const [id, sell, days] of [
    ['eggplant', 6, 5],
    ['bitterGourd', 6, 5],
    ['sweetPotato', 6, 6],
    ['peaShoot', 5, 5],
  ]) {
    const c = CROPS[id];
    assert.equal(c.seasons.length, 1, id);
    assert.ok(!c.regrow && c.capped && c.yield === 1, id);
    assert.equal(c.days, days, id);
    assert.equal(ITEMS[id].sell, sell, id);
    assert.equal(ITEMS[id].buy, 0, id + ' 铺子里不卖');
    assert.equal(ITEMS[c.seed].sell, 0, c.seed);
    assert.equal(ITEMS[c.seed].buy, 0, c.seed);
  }
  assert.equal(ITEMS.sesameOil.sell, 0);
  assert.equal(ITEMS.sesameOil.buy, 0);
  // 春天在肥地上种一格茄子：长成收一份
  let g = tweak(newGame(), w => (w.packs.hero.items.seedEggplant = 4));
  must(g, 'farm.till', FIELD);
  g = tweak(g, w => (w.land.yard.plots[`${FIELD.x},${FIELD.y}`].fert = 10));
  must(g, 'farm.sow', { ...FIELD, seed: 'seedEggplant' });
  for (let day = 0; day < 10 && !plotAt(g, FIELD.x, FIELD.y).ripe; day++) {
    const p = g.ask('farm.detail', FIELD.x, FIELD.y);
    if (p.water > 26 && !p.drained) must(g, 'farm.care', { ...FIELD, kind: 'drain' });
    if (p.water < 14) must(g, 'farm.water', FIELD);
    must(g, 'sleep');
  }
  assert.ok(plotAt(g, FIELD.x, FIELD.y).ripe, '茄子长成了');
  const out = g.dispatch('farm.harvest', FIELD);
  assert.ok(out.ok, out.reason);
  assert.equal(out.facts.find(f => f.type === 'crop.harvested').data.n, 1, '地力足也只收一份');
  assert.equal(plotAt(g, FIELD.x, FIELD.y).crop, null, '收一回就完');
});

test('新菜谱照名字认；茄子菜不放香油也做得出；香油一锅只耗一回', () => {
  const names = RECIPES.map(r => r[0]);
  for (const n of [
    '酱烧紫长茄',
    '苦瓜炒鸡蛋',
    '炭火烤蜜薯',
    '清炒豌豆苗',
    '豆苗鲜鱼汤',
    '麻油拌黄瓜',
  ])
    assert.ok(names.includes(n), n);
  const g = tweak(newGame(), w => {
    Object.assign(w.people.hero, { map: 'yard', ...STOVE });
    w.packs.hero.cap = 12;
    w.packs.hero.items = {
      cucumber: 4,
      vinegar: 3,
      sesameOil: 6,
      eggplant: 2,
      bitterGourd: 2,
      soy: 3,
      wood: 4,
    };
  });
  const at = STOVE;
  const meal = { items: ['cucumber'], spices: ['vinegar', 'sesameOil'], method: 'mix' };
  assert.equal(g.ask('cook.preview', meal).name, '麻油拌黄瓜');
  must(g, 'cook', { ...meal, at });
  const oil = () => g.ask('pack').items.find(i => i.id === 'sesameOil')?.n || 0;
  assert.equal(oil(), 5);
  const two = { items: ['cucumber', 'bitterGourd'], spices: ['sesameOil'], method: 'mix' };
  must(g, 'cook', { ...two, at });
  assert.equal(oil(), 4, '一锅耗一回');
  const fry = { items: ['eggplant'], spices: ['soy'], method: 'fry' };
  assert.equal(g.ask('cook.preview', fry).name, '酱烧紫长茄');
  must(g, 'cook', { ...fry, log: bestFire(g, fry), at });
});
