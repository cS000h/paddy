// L2-41 集日货郎摊抽签、套小瓦罐（G-41，数照 A-12 第三节）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { newGame, must, refused, stocked, carried, stored } from '../helpers.js';
import { LOT, TOSS, tossAt } from '../../src/content/fair-lots.js';
import { ITEMS } from '../../src/content/items.js';

const play = (g, type, input, fact) => {
  const out = g.dispatch(type, input);
  assert.ok(out.ok, out.reason);
  return out.facts.find(f => f.type === fact).data;
};

/** 睡到货郎摊在集日摆出来，站到摊子跟前；返回 {g, at}。 */
function peddlerFair() {
  let g = newGame();
  for (let n = 0; n < 120; n++) {
    must(g, 'sleep');
    const spot = g.ask('stalls').indexOf('peddler');
    if (g.ask('clock').day % 5 === 0 && spot >= 0) {
      g = stocked(g, {});
      must(g, 'travel.to', { to: 'market' });
      return { g, at: { x: [8, 14, 20][spot], y: 17 } };
    }
  }
  throw new Error('货郎一直没在集日出摊');
}

/** 改一改存档接着玩（今天还没玩过、抽过几回、得过哪几件、种子）。 */
function redo(g, { draws = 0, got = [], seed, coins }) {
  const s = structuredClone(g.save());
  const w = s.state.world;
  w.fairPlay = { day: 0, done: [], toss: null };
  w.fairPrize = { draws, got };
  if (seed !== undefined) w.meta.seed = seed;
  if (coins !== undefined) w.households.home.coins = coins;
  return createGame({ saved: s, debug: process.env.DAO_STRICT === '1' });
}

test('抽签：货郎出摊的集日、人在摊前，三文一支，一天一回；上签给摆件，中签一颗糖，下签一把炒豆', () => {
  const { g, at } = peddlerFair();
  assert.match(refused(g, 'fair.lot', { at: { x: 2, y: 13 } }), /跟前/);
  const coins = g.ask('home').coins;
  const f = play(g, 'fair.lot', { at }, 'fair.drew');
  assert.equal(g.ask('home').coins, coins - LOT.cost);
  const want = f.tier === 'top' ? LOT.pieces : [LOT.prize[f.tier]];
  assert.ok(want.includes(f.item), f.tier + ' 给了 ' + f.item);
  assert.ok(carried(g, f.item) >= 1);
  assert.ok(LOT.slips[f.tier].some(([slip]) => slip === f.slip));
  assert.match(f.line, new RegExp(f.slip));
  assert.equal(refused(g, 'fair.lot', { at }), LOT.lines.done);
  assert.equal(g.ask('home').coins, coins - LOT.cost, '再点不扣钱');
  // 钱不够不让抽，也不记成抽过
  const poor = redo(g, { coins: LOT.cost - 1 });
  assert.ok(refused(poor, 'fair.lot', { at }));
  assert.equal(poor.ask('fair.game', 'lot').reason, '');
  // 钱刚好够
  const just = redo(g, { coins: LOT.cost });
  play(just, 'fair.lot', { at }, 'fair.drew');
  assert.equal(just.ask('home').coins, 0);
});

test('抽签的几率照 20/35/45；一件摆件都没有时第五回保准上签；两件都有了上签只给炒豆，摆件不卖钱', () => {
  const { g, at } = peddlerFair();
  const tally = { top: 0, mid: 0, low: 0 };
  for (let seed = 1; seed <= 400; seed++) {
    const t = redo(g, { seed: (seed * 2654435761) >>> 0 });
    tally[play(t, 'fair.lot', { at }, 'fair.drew').tier]++;
  }
  assert.ok(Math.abs(tally.top / 400 - LOT.tiers.top) < 0.06, JSON.stringify(tally));
  assert.ok(Math.abs(tally.low / 400 - LOT.tiers.low) < 0.07, JSON.stringify(tally));
  for (let seed = 1; seed <= 30; seed++) {
    const sure = play(redo(g, { draws: LOT.sure - 1, seed }), 'fair.lot', { at }, 'fair.drew');
    assert.equal(sure.tier, 'top');
    assert.ok(LOT.pieces.includes(sure.item));
    // 有了一件就不保了，也不会再给同一件
    const one = redo(g, { draws: 20, got: ['jadeBell'], seed });
    const f = play(one, 'fair.lot', { at }, 'fair.drew');
    assert.notEqual(f.item, 'jadeBell');
    const both = redo(g, { draws: 20, got: [...LOT.pieces], seed });
    assert.ok(!LOT.pieces.includes(play(both, 'fair.lot', { at }, 'fair.drew').item));
  }
  for (const id of [...LOT.pieces, 'celadonVase', 'clayCarp', 'friedBean']) {
    assert.equal(ITEMS[id].sell, 0, id + ' 不该能卖');
    assert.equal(ITEMS[id].buy, 0, id + ' 不该能买');
  }
});

test('套圈：力道落进哪段就套中哪个，挨着边算擦边；五文一轮三个圈，只兑最好的一档', () => {
  assert.deepEqual(tossAt(30), { target: 'jarA', how: 'hit' });
  assert.deepEqual(tossAt(50), { target: 'jarC', how: 'hit' });
  assert.deepEqual(tossAt(75), { target: 'vase', how: 'graze' });
  assert.deepEqual(tossAt(28), { target: 'jarA', how: 'graze' });
  assert.deepEqual(tossAt(60), { target: null, how: 'miss' });
  assert.deepEqual(tossAt(0), { target: null, how: 'miss' });
  const { g, at } = peddlerFair();
  assert.match(refused(g, 'fair.toss', { power: 101, at }), /力道/);
  const coins = g.ask('home').coins;
  const round = (t, powers) =>
    powers.map(power => play(t, 'fair.toss', { power, at }, 'fair.tossed'));
  // 三个都中：远处的摆件先兑，一轮只得一样
  const a = round(redo(g, {}), [40, 70, 80]);
  assert.deepEqual(
    a.map(f => [f.ring, f.left, f.done]),
    [
      [1, 2, false],
      [2, 1, false],
      [3, 0, true],
    ],
  );
  assert.equal(a[2].item, 'celadonVase');
  // 花瓶有了：锦鲤
  assert.equal(round(redo(g, { got: ['celadonVase'] }), [70, 80, 40])[2].item, 'clayCarp');
  // 两件都有了：近处的零嘴（能卖的米糕在前）
  const both = ['celadonVase', 'clayCarp'];
  assert.equal(round(redo(g, { got: both }), [70, 47, 33])[2].item, 'cake');
  assert.equal(round(redo(g, { got: both }), [70, 80, 75])[2].item, 'friedBean');
  // 一个没套中：一把炒豆
  const miss = round(redo(g, {}), [0, 60, 100]);
  assert.equal(miss[2].item, 'friedBean');
  assert.deepEqual(
    miss.map(f => f.how),
    ['miss', 'miss', 'miss'],
  );
  // 只付一回钱；扔完再扔不让
  const t = redo(g, {});
  const before = t.ask('home').coins;
  round(t, [40, 40, 40]);
  assert.equal(t.ask('home').coins, before - TOSS.cost);
  assert.equal(carried(t, 'cake') + stored(t, 'cake') >= 1, true);
  assert.equal(refused(t, 'fair.toss', { power: 40, at }), TOSS.lines.done);
  assert.equal(t.ask('home').coins, before - TOSS.cost);
  assert.ok(coins >= 0);
});

test('套圈扔到一半关了小窗、读档，接着扔，不再收钱；钱不够开不了轮', () => {
  const { g, at } = peddlerFair();
  const t = redo(g, {});
  const coins = t.ask('home').coins;
  play(t, 'fair.toss', { power: 70, at }, 'fair.tossed');
  const q = t.ask('fair.game', 'toss');
  assert.equal(q.rings, 2);
  assert.ok(q.going);
  const back = createGame({
    saved: JSON.parse(JSON.stringify(t.save())),
    debug: process.env.DAO_STRICT === '1',
  });
  play(back, 'fair.toss', { power: 0, at }, 'fair.tossed');
  const last = play(back, 'fair.toss', { power: 0, at }, 'fair.tossed');
  assert.ok(last.done);
  assert.equal(last.item, 'celadonVase');
  assert.equal(back.ask('home').coins, coins - TOSS.cost);
  assert.equal(back.ask('fair.game', 'toss').reason, TOSS.lines.done);
  // 钱不够：不开轮
  const poor = redo(g, { coins: TOSS.cost - 1 });
  assert.ok(refused(poor, 'fair.toss', { power: 40, at }));
  assert.equal(poor.ask('fair.game', 'toss').rings, TOSS.rings);
  assert.ok(!poor.ask('fair.game', 'toss').going);
});

test('不是集日、货郎没出摊玩不了；行囊满了奖品捎回家', () => {
  const g = newGame();
  assert.match(g.ask('fair.game', 'lot').reason, /集日/);
  assert.match(g.ask('fair.game', 'toss').reason, /集日/);
  const { g: f, at } = peddlerFair();
  // 塞满行囊
  const s = structuredClone(f.save());
  const pack = s.state.world.packs.hero;
  const fill = Object.keys(ITEMS).filter(
    id => ITEMS[id].kind === 'material' && ITEMS[id].size === 1 && ITEMS[id].carry,
  );
  pack.items = Object.fromEntries(fill.slice(0, pack.cap).map(id => [id, 1]));
  pack.dishes = [];
  s.state.world.fairPlay = { day: 0, done: [], toss: null };
  const full = createGame({ saved: s, debug: process.env.DAO_STRICT === '1' });
  assert.ok(full.ask('pack').room < 1);
  const d = play(full, 'fair.lot', { at }, 'fair.drew');
  assert.match(d.line, /捎回家/);
  assert.ok(stored(full, d.item) >= 1);
});
