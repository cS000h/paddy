import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XP } from '../../src/content/growth.js';
import { newGame, must, refused, bestFire, stocked, dine, STOVE } from '../helpers.js';
import { TABLE_LINES } from '../../src/content/table.js';
import { POT } from '../../src/content/recipes.js';
import { createGame } from '../../src/port/game.js';
import { FIRE } from '../../src/content/cook-fire.js';
const at = STOVE;
const meal = { items: ['potato', 'bean'], method: 'stew', at };
test('0.12菜谱对照：蛋炒饭、土豆炖豆子、香草烤土豆的名称与性味', () => {
  const g = newGame();
  for (const [items, method, name, buff] of [
    [['rice', 'egg'], 'fry', '蛋炒饭', 'hearty'],
    [['potato', 'bean'], 'stew', '土豆炖豆子', 'hearty'],
    [['potato', 'herb'], 'roast', '香草烤土豆', 'fresh'],
  ]) {
    const p = g.ask('cook.preview', { items, method });
    assert.equal(p.base, name);
    assert.equal(p.buff, buff);
  }
});
test('预览和实际出锅一致，吃饭恢复饱腹，菜谱留在户里', () => {
  const g = newGame();
  const p = g.ask('cook.preview', meal);
  assert.equal(p.ok, true);
  must(g, 'cook', meal);
  const k = g.ask('kitchen', at);
  assert.equal(k.dishes.length, p.servings);
  const d = k.dishes[0];
  for (const key of ['full', 'energy', 'buff', 'uses', 'name', 'water'])
    assert.equal(d[key], p[key]);
  assert.ok(k.recipes.find(r => r.name === p.base).known);
  const hunger = g.ask('body').hunger;
  dine(g, [d.id]);
  assert.ok(g.ask('body').hunger > hunger);
  const saved = JSON.parse(JSON.stringify(g.save()));
  assert.deepEqual(createGame({ saved, debug: process.env.DAO_STRICT === '1' }).save(), g.save());
});
test('预览识别首次和复做，自配菜留在菜谱册而不改原有首做奖励', () => {
  const g = stocked(newGame(), { rice: 2, egg: 2, potato: 2, ginger: 2, wood: 8 });
  const combos = [
    { items: ['rice', 'egg'], method: 'fry', at },
    { items: ['potato', 'ginger'], method: 'roast', at },
  ];
  for (const input of combos) {
    const preview = () => g.ask('cook.preview', input);
    assert.equal(preview().known, false);
    const out = g.dispatch('cook', input);
    assert.equal(out.ok, true, out.reason);
    const made = out.facts.find(f => f.type === 'meal.cooked').data;
    assert.equal(made.discovered, true);
    assert.equal(made.first, made.named, '成就和厨艺原来只认菜谱上的第一回');
    assert.equal(preview().known, true);
    const repeat = g.dispatch('cook', input);
    assert.equal(repeat.ok, true, repeat.reason);
    assert.equal(repeat.facts.find(f => f.type === 'meal.cooked').data.discovered, false);
    assert.equal(createGame({ saved: g.save() }).ask('cook.preview', input).known, true);
  }
  const custom = g.ask('cook.preview', combos[1]);
  assert.equal(custom.named, false);
  assert.ok(g.ask('kitchen', at).discoveries.some(r => r.name === custom.base && r.times === 2));
});
test('缺材料、隔空做饭、无柴与生拌鸡蛋拒绝并整笔回滚', () => {
  const g = newGame();
  for (const input of [
    { ...meal, at: { x: 20, y: 15 } },
    { ...meal, items: ['fish'] },
    { ...meal, items: ['egg'], method: 'mix' },
  ]) {
    const before = g.save();
    assert.equal(g.dispatch('cook', input).ok, false);
    assert.deepEqual(g.save(), before);
  }
  must(g, 'pack.put', { item: 'wood', n: 'all', at });
  // 将柴带到田里，家里的人之外不能隔空够到；份数不足也不能扣掉其余材料。
  assert.equal(g.dispatch('cook', { ...meal, items: ['rice', 'rice'] }).ok, false);
});
test('热菜端在手上、装不进行囊；端出门送人收到回礼', () => {
  const g = newGame();
  must(g, 'cook', meal);
  const d = g.ask('kitchen', at).dishes[0];
  const used = g.ask('pack').used;
  assert.equal(refused(g, 'dish.pack', { id: d.id, at }), TABLE_LINES.pack);
  must(g, 'dish.carry', { id: d.id, at });
  assert.equal(g.ask('pack').used, used, '端在手上不占行囊');
  must(g, 'dish.store', { id: d.id, at });
  assert.equal(g.ask('table').hands.length, 0);
  must(g, 'dish.carry', { id: d.id, at });
  // 在外头不能吃，能送人：土豆炖豆子正是石伯最爱吃的那一道，熟悉 +4，他说的是那句“炖得好”
  const out = { x: 20, y: 15 };
  assert.equal(refused(g, 'dish.eat', { id: d.id, at: out }), TABLE_LINES.outside.soup);
  const given = g
    .dispatch('gift', { to: 'shi', dish: d.id, at: out })
    .facts.find(f => f.type === 'gift.given').data;
  assert.equal(given.favorite, true);
  assert.match(given.line, /炖得好/);
  assert.equal(g.ask('table').hands.length, 0);
});

test('能随手吃的熟食（姜茶、烤栗子）照旧装进行囊、哪儿都能吃；汤水占两格，满了回滚', () => {
  const g = stocked(newGame(), { ginger: 4 });
  for (let i = 0; i < 4; i++) must(g, 'cook', { items: ['ginger'], method: 'stew', at });
  const before = g.save();
  assert.match(g.dispatch('cook', { items: ['ginger'], method: 'stew', at }).reason, /柴/);
  assert.deepEqual(g.save(), before);
  const dishes = g.ask('kitchen', at).dishes;
  assert.equal(dishes[0].base, '姜茶');
  const used = g.ask('pack').used;
  must(g, 'dish.pack', { id: dishes[0].id, at });
  assert.equal(g.ask('pack').used, used + 2);
  must(g, 'dish.pack', { id: dishes[1].id, at });
  const packed = g.save();
  assert.match(g.dispatch('dish.pack', { id: dishes[2].id, at }).reason, /行囊满/);
  assert.deepEqual(g.save(), packed);
  must(g, 'dish.eat', { id: dishes[0].id, at: { x: 20, y: 15 } });
  must(g, 'dish.eat', { id: dishes[2].id, at });
});

test('刀工与黄酒沿用0.12：匹配切法饱腹加二、火候放宽，切丝多耗体力并长厨艺', () => {
  const g = newGame();
  const base = g.ask('cook.preview', { items: ['potato'], method: 'fry' });
  const shred = g.ask('cook.preview', { items: ['potato'], method: 'fry', cut: 'shred' });
  const chunk = g.ask('cook.preview', { items: ['potato'], method: 'fry', cut: 'chunk' });
  assert.equal(shred.full, base.full + 2);
  assert.equal(shred.fire.bonus, base.fire.bonus + 3);
  assert.equal(chunk.fire.bonus, base.fire.bonus - 3);
  // 放宽落在这一锅的节拍上：下料那一段宽三截，切块窄三截
  assert.equal(shred.plan.smokeLong, base.plan.smokeLong + 3 * FIRE.widen);
  assert.equal(chunk.plan.smokeLong, base.plan.smokeLong - 3 * FIRE.widen);
  const fish = g.ask('cook.preview', { items: ['fish'], method: 'stew' });
  const wine = g.ask('cook.preview', { items: ['fish'], method: 'stew', spices: ['wine'] });
  assert.equal(wine.fire.bonus, fish.fire.bonus + 3);
  assert.ok(wine.plan.band[1] - wine.plan.band[0] > fish.plan.band[1] - fish.plan.band[0]);
  const plain = newGame();
  must(plain, 'cook', { items: ['potato'], method: 'fry', at });
  must(g, 'cook', { items: ['potato'], method: 'fry', cut: 'shred', at });
  assert.equal(g.ask('hero').energy, plain.ask('hero').energy - 1);
  const skill = game => game.ask('growth').skills.find(s => s.id === 'cook');
  assert.equal(skill(g).xp, skill(plain).xp + XP.cook.shred * XP.rate.cook);
  assert.equal(g.ask('kitchen', at).dishes[0].cut, 'shred');
  const saved = JSON.parse(JSON.stringify(g.save()));
  assert.deepEqual(createGame({ saved, debug: process.env.DAO_STRICT === '1' }).save(), g.save());
  const before = g.save();
  assert.equal(g.dispatch('cook', { ...meal, cut: '不存在' }).ok, false);
  assert.deepEqual(g.save(), before);
});

test('饱腹守恒：一锅的饱腹是下锅食材加起来再分份，多放几样不会凭空多出粮食；每份有上限', () => {
  const g = newGame();
  const one = g.ask('cook.preview', { items: ['potato'], method: 'stew' });
  const two = g.ask('cook.preview', { items: ['potato', 'bean'], method: 'stew' });
  const three = g.ask('cook.preview', { items: ['potato', 'bean', 'rice'], method: 'stew' });
  assert.deepEqual([one.servings, two.servings, three.servings], [1, 1, 2]);
  // 土豆 14、豆子、米 16：三样一锅的总饱腹不超过三样各自做的加起来
  const solo = ['bean', 'rice'].map(
    k => g.ask('cook.preview', { items: [k], method: 'stew' }).full,
  );
  // 当季多一成是整锅算的（土豆当季，三样一锅都沾光）
  assert.ok(three.full * three.servings <= Math.ceil((one.full + solo[0] + solo[1]) * 1.1));
  assert.ok(three.full <= POT.cap);
});

test('调料管滋味：照菜谱、对路的调料加分，不对路的扣分；三分的菜多管一回、心情好', () => {
  const g = newGame();
  const stars = p => p.notes.find(n => n.startsWith('滋味'));
  const plain = g.ask('cook.preview', { items: ['potato'], method: 'fry' });
  const sour = g.ask('cook.preview', {
    items: ['potato'],
    method: 'fry',
    spices: ['vinegar', 'chili'],
  });
  const wine = g.ask('cook.preview', { items: ['potato'], method: 'fry', spices: ['wine'] });
  assert.equal(sour.base, '酸辣土豆丝');
  assert.ok(sour.flavor > plain.flavor, stars(sour));
  assert.ok(wine.flavor <= plain.flavor, '黄酒炒土豆不对路');
  assert.match(stars(wine), /黄酒放得不对路/);
  assert.equal(plain.full, sour.full, '调料不加分量');
  assert.equal(sour.flavor, 3);
  assert.ok(sour.uses > plain.uses, '三分的菜增益多管一回');
});

test('吃腻了：最近几顿同一道菜吃得越多，饱腹越打折、心情越差；换着吃不亏', () => {
  const g = newGame();
  const eaten = [];
  g.on('meal.eaten', e => eaten.push(e.data.tired));
  const gains = [];
  // 一天煮一锅吃一锅（剩菜放过两天就馊了）
  for (const item of ['rice', 'rice', 'rice', 'veg.qingcai']) {
    must(g, 'cook', { items: [item], method: 'stew', at });
    const hungry = g.ask('body').hunger;
    dine(g, [g.ask('kitchen', at).dishes[0].id]);
    gains.push(g.ask('body').hunger - hungry);
    must(g, 'sleep');
  }
  assert.deepEqual(eaten, ['', '又是这个', '有点吃腻了', ''], '换一道菜就不腻');
  assert.ok(gains[0] > gains[1] && gains[1] > gains[2], gains.join(','));
});

test('cook.ready 掌火前校验：条件满足时只读返回 ok，四种不能做与 cook 拒绝理由逐字一致', () => {
  // 1. 条件都满足时返回 ok 且不改 revision
  const g0 = stocked(newGame(), { potato: 5, bean: 5, wood: 5 });
  const rev = g0.revision();
  assert.deepEqual(g0.ask('cook.ready', meal), { ok: true });
  assert.equal(g0.revision(), rev);

  // 2. 体力不足
  const gTired = stocked(newGame(), { potato: 60, bean: 60, wood: 60 });
  while (gTired.ask('cook.ready', meal).ok) {
    if (gTired.ask('kitchen', at).dishes.length > 35)
      dine(gTired, [gTired.ask('kitchen', at).dishes[0].id]);
    must(gTired, 'cook', meal);
  }
  const rTired = gTired.ask('cook.ready', meal);
  assert.equal(rTired.ok, false);
  assert.match(rTired.reason, /累/);
  assert.equal(rTired.reason, refused(gTired, 'cook', meal));

  // 3. 没有柴（耗尽初始木柴；体力不足时睡一觉继续）
  const gNoWood = stocked(newGame(), { potato: 20, bean: 20 });
  while (gNoWood.ask('cook.ready', meal).ok || gNoWood.ask('body').energy < 6) {
    if (gNoWood.ask('body').energy < 6) must(gNoWood, 'sleep');
    else must(gNoWood, 'cook', meal);
  }
  const rNoWood = gNoWood.ask('cook.ready', meal);
  assert.equal(rNoWood.ok, false);
  assert.equal(rNoWood.reason, refused(gNoWood, 'cook', meal));

  // 4. 灶台摆满
  const gFull = stocked(newGame(), { potato: 45, bean: 45, wood: 45 });
  while (gFull.ask('kitchen', at).dishes.length < 40) {
    if (!gFull.ask('cook.ready', meal).ok) must(gFull, 'sleep');
    must(gFull, 'cook', meal);
  }
  const rFull = gFull.ask('cook.ready', meal);
  assert.equal(rFull.ok, false);
  assert.match(rFull.reason, /灶台摆满/);
  assert.equal(rFull.reason, refused(gFull, 'cook', meal));

  // 5. 不在灶台边
  const gAway = stocked(newGame(), { potato: 5, bean: 5, wood: 5 });
  must(gAway, 'travel.to', { to: 'market' });
  const off = { items: ['potato', 'bean'], method: 'stew' };
  const rAway = gAway.ask('cook.ready', off);
  assert.equal(rAway.ok, false);
  assert.equal(rAway.reason, refused(gAway, 'cook', off));
});
