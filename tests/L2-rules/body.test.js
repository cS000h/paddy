// L2 规则：身体（饥、渴、心情）、吃喝、随身行囊。一律通过端口发命令。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  must,
  refused,
  growOne,
  carried,
  stored,
  wait,
  FIELD,
  HOME,
  WELL,
  stocked,
  VAT,
  travel,
  BENCH,
  furnished,
} from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { NAP_LINES } from '../../src/content/body.js';

const eaten = out => out.facts.find(f => f.type === 'meal.eaten').data;
const drunk = out => out.facts.find(f => f.type === 'water.drunk').data;
const whys = g => g.ask('ledger').map(e => e.why);
const cost = (g, action) => g.ask('action.cost', action);

test('开局不饿不渴；时间过去，肚子慢慢空、口慢慢干，日子安稳心情慢慢好', () => {
  const g = newGame();
  const b = g.ask('body');
  assert.deepEqual([b.hunger, b.thirst, b.mood, b.stuffed, b.buff], [60, 80, 62, 0, null]);
  assert.deepEqual([b.hungerWord, b.thirstWord, b.moodWord], ['不饿', '不渴', '平静']);
  wait(g, 180); // 06:00 → 09:00，一个时辰
  const later = g.ask('body');
  assert.deepEqual([later.hunger, later.thirst, later.mood], [55, 76, 64]);
  wait(g, 900); // → 24:00
  const night = g.ask('body');
  assert.deepEqual([night.hunger, night.thirst, night.mood], [30, 59, 74], '天黑以后口干得慢一半');
  must(g, 'sleep');
  const dawn = g.ask('body');
  assert.deepEqual([dawn.hunger, dawn.thirst, dawn.mood], [25, 53, 72], '一夜又饿又渴，熬夜心情差');
});

test('吃零嘴：管饱、回体力、心情好一点，甜的口干，还带一份增益', () => {
  const g = newGame();
  must(g, 'farm.till', FIELD);
  const out = g.dispatch('eat', { item: 'cake' });
  assert.deepEqual(
    out.facts.map(f => f.type),
    ['meal.eaten', 'guide.done'],
  );
  assert.equal(eaten(out).line, '你吃了米糕。软糯微甜。');
  const b = g.ask('body');
  assert.deepEqual([b.hunger, b.thirst, b.mood], [74, 77, 64]);
  assert.deepEqual(
    [b.buff.type, b.buff.name, b.buff.left, b.buff.text],
    ['treat', '解馋', 2, '接下来2次心情变差时，只差一半'],
  );
  assert.equal(g.ask('hero').energy, 100, '锄地花的 4 点体力补回来了');
  assert.equal(carried(g, 'cake'), 1);
  assert.deepEqual(
    g
      .ask('ledger')
      .slice(-6)
      .map(e => e.text),
    ['米糕 −1', '饱腹 +14', '体力 +4', '心情 +2', '水分 −3', '解馋 ×2'],
    '每一样变化都记进了流水',
  );
});

test('不是什么都能直接吃；能生吃的只顶七成饱；在外头只吃得到身上带的', () => {
  const g = newGame();
  assert.equal(refused(g, 'eat', { item: 'seed.qingcai' }), '这个不能直接吃');
  assert.equal(refused(g, 'eat', { item: 'rice', at: HOME }), '这个不能直接吃');
  assert.match(refused(g, 'eat', { item: 'herb', at: FIELD.at }), /身上没带香草/);
  must(g, 'eat', { item: 'herb', at: HOME }); // 人在院里，家里存的也够得着
  assert.equal(g.ask('body').hunger, 62);
  assert.equal(stored(g, 'herb'), 0);
  assert.match(refused(g, 'eat', { item: 'herb', at: HOME }), /香草不够了/);
});

test('解馋：接下来几回心情变差时只差一半，用一回少一回', () => {
  const g = newGame();
  must(g, 'eat', { item: 'cake' });
  wait(g, 990); // 熬到 22:30
  const before = g.ask('body').mood;
  must(g, 'sleep');
  const b = g.ask('body');
  assert.equal(b.mood, before - 1, '熬夜本来要掉 2 点');
  assert.equal(b.buff.left, 1);
  assert.ok(whys(g).includes('熬夜，早上没精神（解了馋，没那么烦）'));
});

test('饿着干活更费体力、心情往下掉，空着肚子睡歇不回来；吃了就好', () => {
  const g = newGame();
  assert.deepEqual(cost(g, 'hoe'), { value: 4, parts: [], label: '锄地' });
  wait(g, 1080);
  must(g, 'sleep'); // 睡晚了：体力只回到 80
  wait(g, 216); // 第二天 09:36，饱腹掉到 19
  assert.equal(g.ask('body').hunger, 19);
  assert.deepEqual(cost(g, 'hoe').parts, [{ id: 'vitals.hungry', label: '饿得没劲', delta: 2 }]);
  assert.equal(cost(g, 'hoe').value, 6);
  assert.equal(cost(g, 'seed').value, 2, '轻活每样难处最多加 1 点');
  must(g, 'farm.till', FIELD);
  assert.equal(g.ask('hero').energy, 80 - 6);
  assert.ok(whys(g).includes('锄地（饿得没劲+2）'), '流水里写明多花在哪儿');
  const mood = g.ask('body').mood;
  wait(g, 144); // 过了正午这个时辰
  assert.equal(g.ask('body').mood, mood - 1);
  assert.ok(whys(g).includes('饿得心慌'));
  must(g, 'sleep');
  assert.equal(g.ask('hero').energy, 80, '空着肚子睡的，少歇回 20');
  assert.ok(whys(g).includes('睡了一觉（空着肚子睡的）'));
  assert.equal(
    g.ask('notes', g.ask('clock').day).some(n => n.title === '醒来'),
    true,
  );
  must(g, 'eat', { item: 'cake' });
  must(g, 'eat', { item: 'cake' });
  assert.equal(g.ask('body').hunger, 10 + 28);
  assert.deepEqual(cost(g, 'hoe').parts, [{ id: 'weather.wet', label: '雨天路滑', delta: 2 }]);
});

test('渴了干活也更费体力，渴得厉害心情往下掉；喝了水就好', () => {
  const g = newGame();
  wait(g, 1080);
  must(g, 'sleep');
  wait(g, 1080);
  must(g, 'sleep'); // 第三天清早：两天没喝水
  assert.equal(g.ask('body').thirst, 26);
  assert.ok(cost(g, 'hoe').parts.some(p => p.id === 'thirst' && p.label === '口渴'));
  wait(g, 720); // 到傍晚，水分掉到 12 以下
  assert.ok(g.ask('body').thirst < 12);
  assert.ok(cost(g, 'hoe').parts.some(p => p.id === 'thirst.bad' && p.delta === 2));
  assert.ok(whys(g).includes('渴得心烦'));
  must(g, 'drink', WELL);
  assert.ok(!cost(g, 'hoe').parts.some(p => p.id.startsWith('thirst')));
});

test('水井、水缸、溪边都能喝，喝饱了就喝不下；水田的水不能喝', () => {
  const g = newGame();
  const out = g.dispatch('drink', WELL);
  assert.deepEqual(
    out.facts.map(f => f.type),
    ['water.drunk', 'guide.done'],
  );
  assert.equal(drunk(out).source, 'well');
  assert.match(drunk(out).line, /辘轳/);
  assert.equal(g.ask('body').thirst, 100);
  assert.equal(refused(g, 'drink', WELL), '不渴，喝不下了');
  assert.equal(g.ask('drink.why', WELL.x, WELL.y, WELL.at), '不渴，喝不下了');
  wait(g, 360);
  assert.equal(g.ask('body').thirst, 92);
  assert.equal(refused(g, 'drink', { x: 18, y: 18, at: { x: 12, y: 18 } }), '够不着，走近一点');
  assert.equal(
    refused(g, 'drink', { x: 24, y: 22, at: { x: 23, y: 22, dir: 'right' } }),
    '这儿的水不能喝',
  );
  const creek = g.dispatch('drink', { x: 38, y: 14, at: { x: 37, y: 14, dir: 'right' } });
  assert.equal(drunk(creek).source, 'creek');
  wait(g, 360);
  const vat = g.dispatch('drink', { x: VAT.x, y: VAT.y - 1, at: VAT });
  assert.equal(drunk(vat).source, 'vat');
});

test('竹筒水壶：在水边喝水时顺手灌满，带在身上随时喝三口', () => {
  let g = newGame();
  assert.equal(refused(g, 'sip'), '身上没带竹筒水壶');
  assert.equal(g.ask('pack').flask, null);
  g = stocked(g, { flask: 1 });
  must(g, 'pack.put', { item: 'flask', at: HOME });
  must(g, 'sleep');
  assert.equal(carried(g, 'flask'), 1);
  assert.deepEqual(g.ask('pack').flask, { left: 0, max: 3 });
  assert.equal(refused(g, 'sip'), '水壶空了，到井边、溪边灌满');
  assert.match(drunk(g.dispatch('drink', WELL)).line, /顺手把竹筒水壶也灌满了/);
  assert.equal(refused(g, 'sip'), '不渴，喝不下了');
  wait(g, 360);
  const before = g.ask('body').thirst;
  assert.equal(drunk(g.dispatch('sip')).source, 'flask');
  assert.equal(g.ask('body').thirst, Math.min(100, before + 25));
  assert.deepEqual(g.ask('pack').flask, { left: 2, max: 3 });
  assert.match(drunk(g.dispatch('drink', WELL)).line, /灌满了/, '不渴也可以只灌水壶');
  assert.equal(g.ask('pack').flask.left, 3);
});

test('行囊：一格放一样，一共 6 格；在自家院里才能和橱柜倒腾东西', () => {
  const g = newGame();
  const p = g.ask('pack');
  assert.deepEqual([p.cap, p.used, p.room, p.atHome], [6, 2, 4, true]);
  assert.deepEqual(must(g, 'pack.put', { item: 'rice', n: 2, at: HOME }), ['pack.changed']);
  assert.deepEqual([carried(g, 'rice'), stored(g, 'rice')], [2, 1]);
  must(g, 'pack.take', { item: 'rice', n: 'all' });
  assert.deepEqual([carried(g, 'rice'), stored(g, 'rice')], [0, 3]);
  assert.equal(
    refused(g, 'pack.put', { item: 'rice', at: FIELD.at }),
    '回到自家院里或小屋才能收拾行囊',
  );
  assert.equal(g.ask('pack', FIELD.at).atHome, false);
  for (const item of ['rice', 'egg', 'potato', 'herb']) must(g, 'pack.put', { item, at: HOME });
  assert.equal(g.ask('pack').room, 0);
  assert.equal(refused(g, 'pack.put', { item: 'bean' }), '行囊满了，先放下一样再装');
  must(g, 'pack.put', { item: 'rice', n: 'all' }); // 已经有的东西还能接着放
  assert.equal(carried(g, 'rice'), 3);
  assert.equal(refused(g, 'pack.put', { item: 'tofu' }), '豆腐不够了');
  assert.equal(refused(g, 'pack.take', { item: 'bean' }), '身上没带豆子');
});

test('行囊一格一格摆出来：顺序是放进去的先后，底栏照这个画', () => {
  const g = newGame();
  must(g, 'pack.put', { item: 'rice', n: 2, at: HOME });
  must(g, 'pack.put', { item: 'egg', at: HOME });
  const slots = g.ask('pack').slots;
  assert.deepEqual(
    slots.map(s => [s.key, s.slot, s.n]),
    [
      ['seeds', 'seeds', 12],
      ['cake', 'item', 2],
      ['rice', 'item', 2],
      ['egg', 'item', 1],
    ],
  );
  assert.equal(slots.find(s => s.key === 'cake').eat.full > 0, true, '能直接吃的带着吃法');
  must(g, 'pack.take', { item: 'cake', n: 'all', at: HOME });
  assert.deepEqual(
    g.ask('pack').slots.map(s => s.key),
    ['seeds', 'rice', 'egg'],
  );
});

test('用东西先用身上的，不够的从家里补；够得着的东西列成一张单子', () => {
  const g = newGame();
  must(g, 'pack.put', { item: 'veg.qingcai', n: 1, at: HOME });
  const veg = g.ask('goods').find(i => i.id === 'veg.qingcai');
  assert.deepEqual([veg.n, veg.carried, veg.gift, veg.eat], [2, 1, true, null]);
  assert.equal(
    g.ask('goods', FIELD.at).find(i => i.id === 'veg.qingcai').n,
    1,
    '出了院子只算身上的',
  );
  assert.equal(
    g.ask('goods', FIELD.at).some(i => i.id === 'rice'),
    false,
  );
  assert.equal(g.ask('goods').find(i => i.id === 'seed.qingcai').gift, false);
});

test('行囊满了收不了菜，有提示；回家放下一样就好了', () => {
  const g = newGame();
  for (const item of ['rice', 'egg', 'potato', 'herb']) must(g, 'pack.put', { item, at: HOME });
  growOne(g);
  assert.equal(refused(g, 'farm.harvest', FIELD), '行囊满了，先回家放一放');
  assert.equal(g.ask('farm.why', 'hand', FIELD.x, FIELD.y, FIELD.at), '行囊满了，先回家放一放');
  must(g, 'pack.take', { item: 'herb', at: HOME });
  must(g, 'farm.harvest', FIELD);
  assert.equal(carried(g, 'veg.qingcai'), 1);
});

test('菜种放在家里，到了菜地也能直接用', () => {
  const g = newGame();
  must(g, 'pack.take', { item: 'seed.qingcai', n: 'all', at: HOME });
  must(g, 'farm.till', FIELD);
  const seed = g.ask('farm.seeds', FIELD.at).find(row => row.seed === 'seed.qingcai');
  assert.deepEqual([seed.where, seed.canSow, seed.n], ['home', true, 12]);
  must(g, 'farm.sow', FIELD);
  assert.deepEqual([carried(g, 'seed.qingcai'), stored(g, 'seed.qingcai')], [0, 11]);
});

test('吃得太饱会撑：干重活更费劲，过一个时辰消一点', () => {
  const g = stocked(newGame(), { cake: 3 });
  must(g, 'pack.put', { item: 'cake', n: 3, at: HOME });
  must(g, 'sleep');
  assert.equal(carried(g, 'cake'), 5);
  for (let i = 0; i < 4; i++) must(g, 'eat', { item: 'cake' });
  assert.deepEqual([g.ask('body').hunger, g.ask('body').stuffedWord], [100, '有点撑']);
  assert.deepEqual(
    cost(g, 'hoe').parts.find(p => p.id === 'stuffed'),
    { id: 'stuffed', label: '吃撑了', delta: 1 },
  );
  must(g, 'eat', { item: 'cake' });
  assert.equal(g.ask('body').stuffed, 2);
  assert.equal(cost(g, 'hoe').parts.find(p => p.id === 'stuffed').delta, 2);
  wait(g, 180);
  assert.equal(g.ask('body').stuffed, 1);
  assert.ok(whys(g).includes('消了点食'));
});

test('天黑以后早早睡下，醒来心情好；自家人之外的人没有这些数', () => {
  const g = newGame();
  wait(g, 840); // 20:00
  const mood = g.ask('body').mood;
  must(g, 'sleep');
  assert.equal(g.ask('body').mood, mood + 2);
  assert.equal(g.ask('hero').energy, 100);
  assert.deepEqual(Object.keys(g.save().state.world.vitals), ['hero']);
  assert.deepEqual(Object.keys(g.save().state.world.packs), ['hero']);
});

test('白天上床歇晌：屋里、十一点到四点、一天一回；歇一个钟头或躺到傍晚，回体力不过天', () => {
  // 存档里把力气改成 40，好看出回了多少
  const tired = () => {
    const saved = JSON.parse(JSON.stringify(newGame().save()));
    const w = saved.state.world;
    w.people[w.player.controls].energy = 40;
    return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  };
  const bed = { x: 3, y: 7, dir: 'up' };
  const g = tired();
  assert.equal(refused(g, 'nap', { mode: 'hour', at: HOME }), NAP_LINES.where);
  travel(g, 'cottage');
  assert.equal(refused(g, 'nap', { mode: 'hour', at: bed }), NAP_LINES.early);
  assert.equal(g.ask('nap').why, NAP_LINES.where, '还站在屋门口');
  must(g, 'person.place', bed);
  assert.equal(g.ask('nap').why, NAP_LINES.early);
  wait(g, 11 * 60 - g.ask('clock').minute);
  const ask = g.ask('nap');
  assert.deepEqual([ask.ok, ask.why, ask.hour.until, ask.hour.energy], [true, null, 12 * 60, 18]);
  assert.deepEqual([ask.dusk.until, ask.dusk.energy], [17 * 60, 24]);
  assert.equal(refused(g, 'nap', { mode: 'hour', at: { x: 9, y: 9, dir: 'up' } }), NAP_LINES.where);
  const day = g.ask('clock').day;
  const mood = g.ask('body').mood;
  const out = g.dispatch('nap', { mode: 'hour', at: bed });
  assert.equal(out.ok, true);
  const taken = out.facts.find(f => f.type === 'nap.taken').data;
  assert.deepEqual([taken.minutes, taken.energy, taken.line], [60, 18, NAP_LINES.hour]);
  assert.equal(g.ask('clock').day, day, '不过天');
  assert.equal(g.ask('clock').minute, 12 * 60);
  assert.equal(g.ask('hero').energy, 58);
  assert.ok(g.ask('body').mood >= mood, '心情不降');
  assert.equal(refused(g, 'nap', { mode: 'dusk', at: bed }), NAP_LINES.again);
  must(g, 'sleep', { at: bed });
  wait(g, 11 * 60 - g.ask('clock').minute);
  assert.equal(g.ask('nap').ok, true, '第二天又能歇一回');

  // 躺到傍晚：从三点躺到五点，按躺了多久回力气，封顶 24
  const h = tired();
  travel(h, 'cottage');
  wait(h, 15 * 60 - h.ask('clock').minute);
  const dusk = h.dispatch('nap', { mode: 'dusk', at: bed }).facts.find(f => f.type === 'nap.taken');
  assert.deepEqual([dusk.data.minutes, dusk.data.energy], [120, 24]);
  assert.equal(h.ask('clock').minute, 17 * 60);
  assert.equal(refused(h, 'nap', { mode: 'hour', at: bed }), NAP_LINES.late);
  assert.equal(refused(h, 'nap', { mode: 'long', at: bed }), '歇多久没说清');
});

test('有约的那天，坐下歇、躺下歇晌会误了午前的茶就不让歇；半夜不让在长凳上一直坐着回体力', () => {
  const g = furnished(newGame());
  must(g, 'talk', { to: 'shi' });
  must(g, 'invite', { to: 'shi' });
  must(g, 'sleep');
  // 清早七点坐三个钟头到十点，还赶得上；十点再坐就到一点了。先锄一格地花点力气，好坐下歇
  must(g, 'farm.till', FIELD);
  wait(g, 60);
  must(g, 'homestead', { id: 'rest', at: BENCH });
  const meet = '茶摊那杯茶还等着你呢，回来再歇吧。';
  must(g, 'farm.till', { ...FIELD, x: FIELD.x + 1, at: { ...FIELD.at, x: FIELD.x + 1 } });
  assert.equal(refused(g, 'homestead', { id: 'rest', at: BENCH }), meet);
  travel(g, 'cottage');
  wait(g, 11 * 60 - g.ask('clock').minute);
  const bed = { x: 3, y: 7, dir: 'up' };
  assert.equal(refused(g, 'nap', { mode: 'hour', at: bed }), meet);
  assert.equal(refused(g, 'nap', { mode: 'dusk', at: bed }), meet);
  must(g, 'person.place', bed);
  assert.equal(g.ask('nap').why, meet);

  // 半夜：十一点坐下只坐得了一个钟头，按一个钟头折算；十二点以后不让坐
  const saved = JSON.parse(JSON.stringify(furnished(newGame()).save()));
  const w = saved.state.world;
  w.people[w.player.controls].energy = 20;
  const h = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  wait(h, 23 * 60 - h.ask('clock').minute);
  const before = h.ask('hero').energy;
  must(h, 'homestead', { id: 'rest', at: BENCH });
  assert.equal(h.ask('clock').minute, 24 * 60);
  assert.equal(h.ask('hero').energy - before, 5, '16 × 60 / 180 ≈ 5');
  assert.equal(
    refused(h, 'homestead', { id: 'rest', at: BENCH }),
    '夜深了，别在外头坐着，回屋睡吧。',
  );
});
