// L2 规则：饭桌添家什（G-36 后半）。货郎摊加买碗盘、托盘，有托盘一次端三样、一起放上桌；
// 阿满从县城捎粉青釉碗盘套；馊了的菜家里养着鸡就留一份剩饭，喂鸡顶一把米。一律通过端口发命令。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, stocked, travel, wares, near, STOVE, TABLE } from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { TABLE_LINES, WARE_SHOP, SCRAPS } from '../../src/content/table.js';

const tweak = (game, change) => {
  const saved = JSON.parse(JSON.stringify(game.save()));
  change(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
};

/** 一直睡到货郎摊摆出来，站到摊前；返回 {g, at}。 */
function atPeddler(coins = 200) {
  let g = newGame();
  for (let n = 0; n < 40; n++) {
    must(g, 'sleep');
    const spot = g.ask('stalls').indexOf('peddler');
    if (spot >= 0) {
      g = tweak(g, w => (w.households.home.coins += coins));
      must(g, 'travel.to', { to: 'market' });
      return { g, at: { x: [8, 14, 20][spot], y: 17 } };
    }
  }
  throw new Error('货郎摊一直没摆出来');
}

test('货郎摊：人在摊前才买得到，托盘只买一个，碗盘买到碗架搁不下为止', () => {
  const { g, at } = atPeddler();
  assert.match(refused(g, 'ware.buy', { kind: 'tray', at: { x: 2, y: 13 } }), /货郎摊跟前/);
  assert.equal(refused(g, 'ware.buy', { kind: 'pot', at }), '货郎摊上没有这一样');
  const coins = g.ask('home').coins;
  const out = g.dispatch('ware.buy', { kind: 'tray', at });
  assert.equal(out.facts.find(f => f.type === 'ware.bought').data.line, TABLE_LINES.bought.tray);
  assert.equal(g.ask('home').coins, coins - WARE_SHOP.prices.tray);
  assert.equal(g.ask('table').ware.tray, true);
  assert.equal(refused(g, 'ware.buy', { kind: 'tray', at }), TABLE_LINES.hadTray);
  // 开局三只，买到八只
  for (let i = 3; i < WARE_SHOP.most; i++)
    must(g, 'ware.buy', { kind: i % 2 ? 'bowl' : 'plate', at });
  const own = g.ask('table').ware.own;
  assert.equal(own.bowl + own.plate, WARE_SHOP.most);
  assert.equal(refused(g, 'ware.buy', { kind: 'bowl', at }), TABLE_LINES.enough);
  assert.ok(
    g.ask('ware.shop', at).every(r => r.reason),
    '都买不了了，各写一句为什么',
  );
});

test('有托盘一次端三样，进屋一起放上桌；没托盘一次一样', () => {
  const g0 = stocked(newGame(), { rice: 4, egg: 4, 'veg.qingcai': 4 });
  const g = tweak(wares(g0, { plate: 2 }), w => (w.wares.home.tray = true));
  for (const items of [['rice'], ['egg'], ['veg.qingcai'], ['rice', 'egg']])
    must(g, 'cook', { items, method: 'fry', at: STOVE });
  const ids = g.ask('kitchen', STOVE).dishes.map(d => d.id);
  for (const id of ids.slice(0, 3)) must(g, 'dish.carry', { id, at: STOVE });
  assert.equal(refused(g, 'dish.carry', { id: ids[3], at: STOVE }), TABLE_LINES.tray);
  assert.equal(g.ask('table').most, 3);
  travel(g, 'cottage');
  const set = g.dispatch('dish.set', { at: TABLE }).facts.find(f => f.type === 'dish.set').data;
  assert.equal(set.ids.length, 3);
  assert.equal(g.ask('table').dishes.length, 3);
  assert.equal(g.ask('table').hands.length, 0);
  // 没托盘的照旧一次一样
  const plain = stocked(newGame(), { egg: 2 });
  must(plain, 'cook', { items: ['egg'], method: 'fry', at: STOVE });
  must(plain, 'cook', { items: ['rice'], method: 'fry', at: STOVE });
  const [a, b] = plain.ask('kitchen', STOVE).dishes.map(d => d.id);
  must(plain, 'dish.carry', { id: a, at: STOVE });
  assert.equal(refused(plain, 'dish.carry', { id: b, at: STOVE }), TABLE_LINES.hands);
});

test('碗盘套先占四只名额：家里已有五只就托不了', () => {
  const g = tweak(wares(newGame(), { bowl: 2 }), w => {
    w.households.home.coins += 200;
    w.clock.day = 2;
  });
  const aman = g.ask('residents').find(v => v.id === 'aman');
  const moved = tweak(g, w =>
    Object.assign(w.people.hero, { map: aman.map, x: aman.x, y: aman.y }),
  );
  assert.equal(
    refused(moved, 'town.ask', { item: 'ware.celadon', at: { x: aman.x, y: aman.y } }),
    TABLE_LINES.noRoom,
  );
});

test('阿满捎粉青釉碗盘套：添两碗两盘，只捎一回', () => {
  const g = tweak(newGame(), w => {
    w.households.home.coins += 200;
    w.clock.day = 2; // 第 3 日进城，前一天托他
  });
  const aman = g.ask('residents').find(v => v.id === 'aman');
  const moved = tweak(g, w =>
    Object.assign(w.people.hero, { map: aman.map, x: aman.x, y: aman.y }),
  );
  const at = { x: aman.x, y: aman.y };
  const offer = moved.ask('town').offer.find(o => o.id === 'ware.celadon');
  assert.equal(offer.name, '粉青釉碗盘套');
  must(moved, 'town.ask', { item: 'ware.celadon', at });
  assert.match(refused(moved, 'town.ask', { item: 'ware.celadon', at }), /已经/);
  const before = moved.ask('table').ware.own;
  for (let i = 0; i < 3; i++) must(moved, 'sleep');
  const after = moved.ask('table').ware;
  assert.equal(after.set, 2);
  assert.deepEqual(after.own, { bowl: before.bowl + 2, plate: before.plate + 2 });
  assert.ok(moved.ask('town').offer.find(o => o.id === 'ware.celadon').had);
});

test('剩饭喂鸡：菜馊了倒掉，家里养着鸡就留一份剩饭（最多攒两份）；有米豆先喂米豆，没粮才喂剩饭', () => {
  const g0 = tweak(newGame(), w => Object.assign(w.homesteads.home, { coop: true, hens: 2 }));
  const g = stocked(g0, { egg: 4 });
  must(g, 'cook', { items: ['egg'], method: 'fry', at: STOVE });
  for (let i = 0; i < 2; i++) must(g, 'sleep');
  const scraps = game => game.ask('home').items.find(i => i.id === SCRAPS.item)?.n || 0;
  assert.equal(scraps(g), 1, '灶上的菜馊了，留下一份剩饭');
  // 家里有米：先喂米，剩饭留着
  must(g, 'homestead', { id: 'feedHens', at: near('yard', 'coop') });
  assert.equal(scraps(g), 1);
  assert.match(refused(g, 'homestead', { id: 'feedHens', at: near('yard', 'coop') }), /喂过/);
  // 没粮了：喂剩饭，一天还是只喂一回
  const hungry = tweak(g, w => {
    w.clock.day += 1;
    for (const box of [w.households.home.items, w.packs.hero.items])
      for (const k of ['rice', 'bean']) delete box[k];
  });
  must(hungry, 'homestead', { id: 'feedHens', at: near('yard', 'coop') });
  assert.equal(scraps(hungry), 0);
  assert.equal(hungry.save().state.world.homesteads.home.slop, hungry.ask('clock').day);
  // 攒满两份，再馊的就倒掉
  const full = stocked(
    tweak(g, w => (w.households.home.items.scraps = SCRAPS.most)),
    { egg: 2 },
  );
  must(full, 'cook', { items: ['egg'], method: 'fry', at: STOVE });
  for (let i = 0; i < 2; i++) must(full, 'sleep');
  assert.equal(scraps(full), SCRAPS.most);
  // 没养鸡的人家，馊菜直接倒掉
  const none = stocked(newGame(), { egg: 2 });
  must(none, 'cook', { items: ['egg'], method: 'fry', at: STOVE });
  for (let i = 0; i < 2; i++) must(none, 'sleep');
  assert.equal(scraps(none), 0);
});
