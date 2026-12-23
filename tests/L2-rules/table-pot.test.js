// L2 规则：连锅端（A-12 第二节）。灶上一锅剩的几份连锅端起只占一个手位，摆上桌照份数占桌位，
// 坐下照份数盛进碗盘；和一份一份端上桌同坐一次，吃下去的一模一样；锅随时能端回灶台。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, stocked, travel, wares, STOVE, TABLE } from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { TABLE_LINES } from '../../src/content/table.js';

const at = STOVE;
const pot = { items: ['rice', 'pork', 'egg'], method: 'fry' };
const reload = g =>
  createGame({
    saved: JSON.parse(JSON.stringify(g.save())),
    debug: process.env.DAO_STRICT === '1',
  });

/** 做一锅拨四份的炒菜，碗架上浅盘够四只。 */
function fourPlates() {
  const g = wares(stocked(newGame(), { rice: 4, pork: 2, egg: 2, wood: 4 }), { plate: 2 });
  must(g, 'cook', { ...pot, servings: 4, at });
  return g;
}
const potId = g => g.ask('kitchen', at).dishes[0].pot;

test('连锅端和一份一份端上桌同坐一次，吃下去的一模一样', () => {
  const g = fourPlates();
  const whole = reload(g);
  const apart = reload(g);
  // 整锅：端一回、放一回
  must(whole, 'pot.carry', { pot: potId(whole), at });
  assert.equal(whole.ask('table').hands.length, 4);
  travel(whole, 'cottage');
  must(whole, 'dish.set', { at: TABLE });
  // 一份一份：没托盘，跑四趟
  for (const d of apart.ask('kitchen', at).dishes) {
    must(apart, 'dish.carry', { id: d.id, at });
    travel(apart, 'cottage');
    must(apart, 'dish.set', { at: TABLE });
    travel(apart, 'yard');
  }
  travel(apart, 'cottage');
  const meal = g => {
    const out = g.dispatch('table.eat', { at: TABLE });
    assert.ok(out.ok, out.reason);
    const data = out.facts.find(f => f.type === 'meal.eaten').data;
    return { data, body: g.ask('body'), ware: g.ask('table').ware };
  };
  const a = meal(whole);
  const b = meal(apart);
  assert.deepEqual(a.data, b.data);
  assert.equal(a.body.hunger, b.body.hunger);
  assert.equal(a.body.mood, b.body.mood);
  assert.deepEqual(a.body.buff, b.body.buff);
  assert.deepEqual(a.ware.dirty, b.ware.dirty, '吃完一样是四只脏盘');
});

test('连锅只占一个手位、不占碗；桌上照份数占位；碗盘不够坐不下来吃，什么都不扣', () => {
  const g = fourPlates();
  // 先送掉一份的样子：从灶上端走一份放回不算，这里直接只剩三份
  const first = g.ask('kitchen', at).dishes[0];
  must(g, 'dish.carry', { id: first.id, at });
  assert.equal(
    refused(g, 'pot.carry', { pot: potId(g), at }),
    TABLE_LINES.hands,
    '手上已经端着一样',
  );
  must(g, 'dish.store', { id: first.id, at });
  must(g, 'pot.carry', { pot: potId(g), at });
  assert.equal(g.ask('table').ware.clean.plate, 4, '锅里的还没盛，碗架上的盘子一只没动');
  // 碗架上只剩一只干净盘子：摆得上桌，坐不下来吃
  const short = (() => {
    const saved = JSON.parse(JSON.stringify(g.save()));
    saved.state.world.wares.home.dirty.plate = 3;
    saved.state.world.tables.home = [];
    return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  })();
  travel(short, 'cottage');
  assert.equal(refused(short, 'dish.set', { at: TABLE }), TABLE_LINES.potFull, '脏盘占着三个桌位');
  // 换个碗盘够、桌上空的：摆上去，再端回来是整锅
  travel(g, 'cottage');
  must(g, 'dish.set', { at: TABLE });
  assert.equal(g.ask('table').dishes.length, 4);
  must(g, 'dish.lift', { id: g.ask('table').dishes[0].id, at: TABLE });
  assert.equal(g.ask('table').dishes.length, 0);
  assert.equal(g.ask('table').hands.length, 4);
  must(g, 'dish.set', { at: TABLE });
  const tight = (() => {
    const saved = JSON.parse(JSON.stringify(g.save()));
    saved.state.world.wares.home.own.plate = 3;
    return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  })();
  const hunger = tight.ask('body').hunger;
  assert.equal(refused(tight, 'table.eat', { at: TABLE }), TABLE_LINES.potWare.plate);
  assert.equal(tight.ask('table').dishes.length, 4, '没吃，桌上的一份没少');
  assert.equal(tight.ask('body').hunger, hunger);
});

test('端着的锅总能放回灶台：灶台挤满了也放得回，放回去就不算连锅了', () => {
  const g = fourPlates();
  must(g, 'pot.carry', { pot: potId(g), at });
  const saved = JSON.parse(JSON.stringify(g.save()));
  const k = saved.state.world.kitchens.home;
  const filler = saved.state.world.hands.hero[0];
  k.dishes = Array.from({ length: 40 }, (_, i) => ({
    ...filler,
    id: 9000 + i,
    pot: undefined,
    whole: undefined,
  })).map(({ whole, pot, ...d }) => d);
  const full = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  const id = full.ask('table').hands[0].id;
  must(full, 'dish.store', { id, at });
  assert.equal(full.ask('table').hands.length, 0);
  assert.ok(
    full
      .ask('kitchen', at)
      .dishes.filter(d => d.pot)
      .every(d => !d.whole),
  );
});
