import { QUALITY } from '../../src/content/recipes.js';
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
  for (const act of ['feastLeft', 'feastEmpty', 'feastMissed']) {
    const feast = { ...ready, act };
    const ordinary = event(9, { who: 'hero', to: 'shi', knows: ['hero', 'shi', 'aman'] });
    const [headline] = selectRumors([ordinary, feast], context({ festival: true }));
    assert.equal(headline.event.act, act);
    assert.equal(headline.speaker, 'aman');
  }
  const unheard = { ...ready, act: 'feastMissed', to: null, knows: ['hero'] };
  assert.deepEqual(selectRumors([unheard], context({ festival: true })), []);
  const tasted = { ...ready, act: 'feastTasted', to: null };
  assert.deepEqual(selectRumors([tasted], context({ festival: true })), []);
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

  for (const dish of ['新米社饭', '拿手新米社饭']) {
    const fresh = makeNarrationItem({ ...feast, feast: { dish } }, 'aman', 'rumorHeadline', 'hero');
    assert.deepEqual(fresh.facts[0].parts, ['新米', '猪肉']);
    assert.deepEqual(checkNarration(fresh, '新米蒸的社饭香'), { ok: true });
    assert.equal(fresh.fallback, `桂嫂尝了你的${dish}，说好`);
  }
  for (const dish of ['新米粥', '拿手新米粥']) {
    const porridge = makeNarrationItem(
      { ...feast, feast: { dish } },
      'aman',
      'rumorHeadline',
      'hero',
    );
    assert.deepEqual(porridge.facts[0].parts, ['新米']);
    assert.deepEqual(checkNarration(porridge, '新米熬的粥香'), { ok: true });
  }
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

test('灶边校验拦单字越界，别名必须含本锅用料或做法并避开普通名', () => {
  const thought = {
    genre: 'stoveThought',
    limit: 20,
    allowed: ['姜'],
    facts: { direction: 'add', word: '姜' },
  };
  assert.equal(narrate.check(thought, '添点姜试试').ok, true);
  for (const text of ['添点盐试试', '试试烤', '做个蛋炒饭']) {
    assert.equal(narrate.check(thought, text).ok, false);
  }
  const alias = {
    genre: 'newDishName',
    limit: 6,
    allowed: ['姜', '姜汤', '炖'],
    facts: { ordinary: '姜汤', ingredients: ['姜'], method: '炖' },
  };
  assert.equal(narrate.check(alias, '暖姜盏').ok, true);
  for (const text of ['姜汤', '春暖盏', '暖姜〇', '暖姜盏。', '浓香暖姜清汤盏']) {
    assert.equal(narrate.check(alias, text).ok, false);
  }
});

test('品鉴拦截七档火候矛盾和规则外毛病', () => {
  const cases = {
    plain: [['外皮发焦', '里头还生'], ['生火稳，锅里生香']],
    good: [['外皮发焦', '里头还生'], []],
    great: [['外皮发焦', '里头还生'], []],
    over: [['里头还生'], ['焦边香']],
    burnt: [['里头还生'], ['焦边香']],
    under: [['焦黑带苦'], ['有几口夹生']],
    raw: [['焦黑带苦'], ['有几口夹生']],
  };
  for (const [quality, [rejected, accepted]] of Object.entries(cases)) {
    const item = {
      genre: 'dishCritique',
      limit: 30,
      allowed: ['番茄', '萝卜'],
      facts: { 火候: QUALITY[quality].name },
    };
    for (const text of [...rejected, '番茄不新鲜', '萝卜没削皮']) {
      assert.equal(narrate.check(item, text).reason, 'critique_conflict', text);
    }
    for (const text of accepted) assert.equal(narrate.check(item, text).ok, true, text);
    assert.equal(narrate.check({ ...item, facts: {} }, '火候平稳').reason, 'invalid_item');
  }
});

test('灶边念头必须说出规则给的食材和建议动作', () => {
  const item = {
    genre: 'stoveThought',
    limit: 20,
    allowed: ['土豆'],
    facts: { direction: 'swap', word: '土豆' },
  };
  assert.equal(narrate.check(item, '灶里火苗舔着锅底').reason, 'thought_missing_word');
  assert.equal(narrate.check(item, '土豆真香').reason, 'thought_missing_cue');
  assert.equal(narrate.check(item, '要不换成土豆试试').ok, true);
  const invalid = { ...item, facts: { ...item.facts, direction: 'unknown' } };
  assert.equal(narrate.check(invalid, '要不换成土豆试试').reason, 'invalid_item');
});

test('新菜别名拒绝普通名近似及无新米时的新品暗示', () => {
  const check = (ordinary, ingredient, text, fresh = false) =>
    narrate.check(
      {
        genre: 'newDishName',
        limit: 6,
        allowed: [ordinary, ingredient, '烤'],
        facts: { ordinary, ingredients: [ingredient], method: '烤', fresh },
      },
      text,
    );
  assert.equal(check('炭烤姜', '姜', '炭烤姜片').reason, 'dish_name');
  assert.equal(check('炭烤白菜', '白菜', '烤白菜').reason, 'dish_name');
  assert.equal(check('炭烤豆子', '豆子', '炭烤新豆子').reason, 'dish_name');
  assert.equal(check('炭烤豆子', '豆子', '新豆小盏', true).ok, true);
});

test('品鉴跳过长短用料名，并按实际档位限制夸火候的词', () => {
  const item = {
    genre: 'dishCritique',
    limit: 30,
    allowed: ['苦瓜', '白玉苦瓜', '姜', '花生'],
    facts: { 火候: QUALITY.plain.name },
  };
  for (const line of ['白玉苦瓜清爽可口', '生姜味足', '花生香浓', '正好下饭']) {
    assert.equal(narrate.check(item, line).ok, true, line);
  }
  for (const line of ['里头还生', '这手艺真拿手', '火候恰好']) {
    assert.equal(narrate.check(item, line).reason, 'critique_conflict');
  }
  for (const quality of ['great', 'good']) {
    const named = { ...item, facts: { 火候: QUALITY[quality].name } };
    assert.equal(narrate.check(named, '这手艺真拿手').ok, true);
  }
});

test('添料可以说搁，不能写成换料', () => {
  const item = {
    genre: 'stoveThought',
    limit: 20,
    allowed: ['豆子'],
    facts: { direction: 'add', word: '豆子' },
  };
  assert.equal(narrate.check(item, '要不搁把豆子进去').ok, true);
  assert.equal(narrate.check(item, '要不把豆子换成新的').reason, 'thought_wrong_direction');
});

test('别名只用本锅做法字，拒绝普通名的双向子序列', () => {
  const cases = [
    ['炭烤萝卜', '萝卜', '炭火慢煨萝卜', false],
    ['炭烤芋头', '芋头', '炭火慢烘芋', false],
    ['炭烤白菜', '白菜', '炭烤嫩白菜', false],
    ['炭烤白菜', '白菜', '烤白菜', false],
    ['炭烤姜', '姜', '炭烤姜片', false],
    ['炭烤萝卜', '萝卜', '萝卜小盏', true],
    ['炭烤萝卜', '萝卜', '烤萝卜盏', true],
  ];
  for (const [ordinary, ingredient, text, ok] of cases) {
    const item = {
      genre: 'newDishName',
      limit: 6,
      allowed: [ordinary, ingredient, '烤'],
      facts: { ordinary, ingredients: [ingredient], method: '烤', fresh: false },
    };
    assert.deepEqual(
      narrate.check(item, text),
      ok ? { ok: true } : { ok: false, reason: 'dish_name' },
      text,
    );
  }
});
