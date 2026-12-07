import assert from 'node:assert/strict';
import test from 'node:test';
import {
  narrationRequests,
  makeNarrationItem,
  scoreNarration,
  selectRumors,
  selectChronicle,
  narrationEvalRow,
} from '../../src/sim/narration.js';
import { checkNarration, narrate } from '../../src/sim/voice-check.js';
import { previewMeal } from '../../src/sim/cuisine.js';
import { exportNarrationRequests } from '../../tools/village-sim.mjs';

const context = (changes = {}) => ({
  player: 'hero',
  day: 8,
  seed: 23,
  familiar: { shi: 3, gui: 1 },
  told: {},
  ...changes,
});
const event = (id, changes = {}) => ({
  id,
  day: 7,
  act: 'treat',
  who: 'gui',
  map: 'tea',
  place: 'tea',
  knows: ['shi', 'gui', 'aman'],
  ...changes,
});

test('秋社只按见闻说菜，长菜名整个省去，保留人物和真实反应', () => {
  const ready = event(8, {
    act: 'feastDish',
    who: 'hero',
    to: 'gui',
    knows: ['hero', 'gui', 'aman'],
    feast: { dish: '拿手新米社饭', favorite: 'shi' },
  });
  const line = (changes, genre = 'rumorHeadline', speaker = 'aman') => {
    const item = makeNarrationItem({ ...ready, ...changes }, speaker, genre, 'hero');
    assert.deepEqual(narrate.check(item, item.fallback), { ok: true });
    return item.fallback;
  };
  assert.equal(line({}), '桂嫂尝了你的拿手新米社饭，说好');
  assert.equal(line({}, 'chronicleLine', 'hero'), '我带的拿手新米社饭，桂嫂尝了说好');
  assert.equal(line({ act: 'feastTasted' }), '桂嫂尝了你的拿手新米社饭');
  assert.doesNotMatch(line({ act: 'feastTasted' }, 'chronicleLine', 'hero'), /好|夸/);
  assert.equal(line({ feast: { dish: '桂花栗子红枣南瓜糯米煮成的饭' } }), '桂嫂尝了你带的菜，说好');
  assert.equal(line({}, 'rumorEcho'), '桂嫂尝了你带的菜，说好');
  assert.match(line({ act: 'feastLeft' }), /还剩/);
  assert.match(line({ act: 'feastEmpty' }, 'chronicleLine', 'hero'), /^我空手/);
  assert.equal(line({ act: 'feastMissed' }, 'chronicleLine', 'hero'), '我没去秋社');
  assert.deepEqual(
    selectRumors(
      [negative('feastLeft'), negative('feastEmpty'), negative('feastMissed')],
      context({ festival: true }),
    ),
    [],
  );
  function negative(act) {
    return { ...ready, act };
  }
});

test('只挑昨天的事，略过闲聊，四天内同人同事不重说', () => {
  assert.equal(scoreNarration(event(1, { act: 'chat' }), context()), null);
  assert.equal(scoreNarration(event(1, { day: 6 }), context()), null);
  assert.equal(scoreNarration(event(1), context({ told: { 'treat:gui': 4 } })), null);
  assert.equal(scoreNarration(event(1), context({ told: { 'treat:gui': 3 } })).first, false);
  assert.equal(
    scoreNarration(event(1), context({ festival: true })).score -
      scoreNarration(event(1), context()).score,
    25,
  );
});

test('主角优先，其次是熟人和头一回，同日同人同事只占一条', () => {
  const facts = [
    event(1, { who: 'zhou', act: 'repay', knows: ['zhou', 'aman'] }),
    event(2, { who: 'hero', act: 'withdraw', knows: ['hero', 'aman'] }),
    event(3, { who: 'shi', act: 'repay' }),
    event(4, { who: 'shi', act: 'repay' }),
    event(5, { who: 'hero', act: 'reap', knows: ['hero', 'aman'] }),
    event(6, { who: 'shi', act: 'aroma' }),
  ];
  const ctx = context({ told: { 'repay:shi': 1 } });
  const pairs = selectRumors(facts, ctx);
  assert.equal(pairs[0].mine, true);
  assert.equal(pairs[1].event.id, 6);
  assert.deepEqual(selectRumors(facts.toReversed(), ctx), pairs);
  assert.equal(selectRumors(facts.slice(2, 4), ctx).length, 1);
});

test('只让知情的人说，选在场旁人，找不到再给当事的听者', () => {
  const fact = event(1, { to: 'aman' });
  const secret = event(2, { secret: true, knows: ['gui'] });
  assert.equal(selectRumors([fact, secret], context())[0].speaker, 'shi');
  assert.equal(selectRumors([{ ...fact, knows: ['gui', 'aman'] }], context())[0].speaker, 'aman');
  assert.deepEqual(selectRumors([{ ...fact, knows: ['gui'] }], context()), []);
  assert.equal(makeNarrationItem(fact, 'zhou', 'rumorHeadline', 'hero'), null);
  assert.equal(makeNarrationItem(secret, 'gui', 'rumorHeadline', 'hero'), null);
  assert.equal(selectChronicle([fact, secret], context()), null);
  const seen = { ...secret, knows: ['hero', 'gui'] };
  assert.equal(selectChronicle([fact, seen], context()), seen);
  assert.equal(narrationRequests([fact, seen], context()).items[1].speaker, 'hero');
});

test('请求许可名单来自选中的事实，对照导出保留秘密但不改正常请求', () => {
  const fact = event(1, { to: 'aman', thing: '青菜蛋炒饭' });
  const secret = event(2, { who: 'yun', secret: true, knows: ['yun'], thing: '蛋花汤' });
  const {
    items: [item],
    told,
  } = narrationRequests([fact, secret], context());
  assert.deepEqual(Object.keys(item), [
    'key',
    'genre',
    'speaker',
    'facts',
    'limit',
    'allowed',
    'fallback',
  ]);
  assert.deepEqual(item.allowed, ['桂嫂', '阿满', '樟树茶摊', '青菜蛋炒饭', '惊蛰']);
  assert.deepEqual(told, ['treat:gui']);
  assert.deepEqual(narrate.check(item, item.fallback), { ok: true });
  const row = narrationEvalRow(item, [fact, secret], 'hero', 23);
  assert.deepEqual(row.knownFacts, item.facts);
  assert.equal(row.allFacts.length, 2);
  assert.deepEqual(row.forbiddenEntities, ['云姑', '蛋花汤']);
});

test('二次校验拦下长句、格式违规和不在许可里的实体', () => {
  const item = makeNarrationItem(event(1, { thing: '青菜蛋炒饭' }), 'shi', 'rumorHeadline', 'hero');
  assert.deepEqual(narrate.check(item, '桂嫂做了青菜蛋炒饭。'), { ok: true });
  assert.deepEqual(narrate.check(item, '桂嫂碰见小乔家人。'), {
    ok: false,
    reason: 'entity',
    entity: '小乔',
  });
  assert.equal(narrate.check(item, '桂嫂炒了蛋炒饭。').reason, 'entity');
  assert.equal(narrate.check(item, '禾'.repeat(13)).reason, 'clause_too_long');
  assert.equal(narrate.check(item, '禾'.repeat(25)).reason, 'too_long');
  assert.equal(narrate.check(item, '村里解锁了。').reason, 'banned_word');
  for (const line of [
    '桂嫂吃了3碗',
    '桂嫂说abc',
    '桂嫂说🍚',
    '桂嫂说🇨🇳',
    '桂嫂说（好）',
    '桂嫂\n来了',
  ])
    assert.equal(narrate.check(item, line).reason, 'characters');
});

test('村志工具离线导出的批量文件可按种子复现', () => {
  const args = { seeds: 1, days: 8, from: 1 };
  const rows = exportNarrationRequests(args);
  assert.ok(rows.length);
  assert.deepEqual(exportNarrationRequests(args), rows);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.ok(rows.every(row => row.knownFacts.length === 1 && row.allFacts.length >= 1));
});

test('二次校验检查物品、节令和节气，单字通名不误判', () => {
  const item = makeNarrationItem(event(1), 'shi', 'rumorHeadline', 'hero');
  for (const [entity, line] of [
    ['鲫鱼', '吃了鲫鱼'],
    ['秋社', '秋社来吃席'],
    ['小满', '小满前后下雨'],
  ]) {
    assert.deepEqual(narrate.check(item, line), { ok: false, reason: 'entity', entity });
    assert.deepEqual(narrate.check({ ...item, allowed: [...item.allowed, entity] }, line), {
      ok: true,
    });
  }
  assert.deepEqual(narrate.check(item, '碗里有米'), { ok: true });
});

test('秋社菜话允许见闻里的节令、节气和配料，规则兜底沿用原句', () => {
  const feast = event(8, {
    day: 38,
    act: 'feastDish',
    who: 'hero',
    to: 'gui',
    feast: { dish: '社饭' },
    knows: ['hero', 'gui', 'aman'],
  });
  const plain = makeNarrationItem(feast, 'aman', 'rumorHeadline', 'hero');
  assert.deepEqual(plain.facts[0].parts, ['猪肉']);
  assert.equal(narrate.check(plain, '新米蒸的社饭香').entity, '新米');

  const item = makeNarrationItem({ ...feast, thing: 'newRice' }, 'aman', 'rumorHeadline', 'hero');
  assert.deepEqual(item.facts[0].parts, ['新米', '猪肉']);
  assert.equal(item.facts[0].festival, '秋社');
  assert.equal(item.facts[0].term, '秋分');
  for (const line of ['秋社长桌上社饭见了底', '新米蒸的社饭香', '秋分前后正好吃席'])
    assert.deepEqual(narrate.check(item, line), { ok: true });
  assert.equal(item.fallback, '桂嫂尝了你的社饭，说好');

  const fresh = makeNarrationItem(
    { ...feast, feast: { dish: '新米社饭' } },
    'aman',
    'rumorHeadline',
    'hero',
  );
  assert.deepEqual(fresh.facts[0].parts, ['新米', '猪肉']);
  assert.deepEqual(checkNarration(fresh, '新米蒸的社饭香'), { ok: true });
  assert.equal(fresh.fallback, '桂嫂尝了你的新米社饭，说好');
});

test('下厨时，新米菜保留原菜名与新米粥的特例', () => {
  const w = { clock: { day: 38 }, meta: { seed: 42 } };
  const compute = { run: (_name, _context, initial) => initial };
  for (const [items, base, name] of [
    [['newRice', 'pork', 'ginger'], '社饭', '新米社饭'],
    [['newRice'], '白粥', '新米粥'],
  ]) {
    const meal = previewMeal(w, { items }, compute, 'hero');
    assert.equal(meal.base, base);
    assert.equal(meal.name, name);
  }
});
