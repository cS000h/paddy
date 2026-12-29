import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  must,
  refused,
  settle,
  stocked,
  FIELD,
  wait,
  nearLevel,
  WOOD,
  STOVE,
  BENCH,
  furnished,
} from '../helpers.js';
import { ORIGINS } from '../../src/content/settle.js';
import { ON_MAP } from '../../src/content/people.js';
import { TEMPERS } from '../../src/content/traits.js';
import { createGame } from '../../src/port/game.js';
const skill = (g, id) => g.ask('growth').skills.find(s => s.id === id);
const traits = g =>
  g
    .ask('growth')
    .traits.filter(t => t.owned)
    .map(t => t.id);
test('十三户分别落脚：人情、钱物、出身和两种性子一次记足，天生不抽', () => {
  for (const [origin, page] of Object.entries(ORIGINS)) {
    const g = newGame();
    const family = page.families[0].temper;
    const own = Object.keys(TEMPERS).find(id => TEMPERS[id].pair !== TEMPERS[family].pair);
    const sheet = { origin, family, own };
    const items = () => Object.fromEntries(g.ask('home').items.map(i => [i.id, i.n]));
    const expected = items();
    for (const [id, n] of Object.entries(page.items)) expected[id] = (expected[id] ?? 0) + n;
    const out = g.dispatch('origin.settle', sheet);
    assert.ok(out.ok, origin);
    const fact = out.facts.find(f => f.type === 'origin.settled').data;
    const ties = page.ties.map(t => t.who);
    if (origin === 'old-friends') assert.deepEqual(ties, ['aman', 'qiao']);
    assert.deepEqual(fact.ties, ties);
    assert.equal(fact.line, page.first);
    assert.equal(fact.friend, ties[0]);
    for (const id of ON_MAP) {
      const old = g.ask('opinion', id).parts.filter(p => p.id === 'why.oldtie');
      assert.deepEqual(
        old.map(row => row.delta),
        ties.includes(id) ? [12] : [],
        origin,
      );
    }
    const me = g.ask('persona');
    assert.deepEqual(
      me.tempers.map(t => t.id),
      [family, own],
    );
    assert.deepEqual([me.line.id, me.line.lv], [page.lineOfOrigin, 1]);
    assert.deepEqual(me.innate, []);
    assert.equal(g.ask('home').coins, page.coins);
    assert.deepEqual(items(), expected, origin);
    assert.deepEqual(g.ask('growth').origin, sheet);
    const saved = g.save();
    assert.match(refused(g, 'origin.settle', sheet), /已经落过脚/);
    assert.deepEqual(g.save(), saved);
  }
});

test('拒绝同对、别家性子、空项、私自换旧识旧物；落脚仍有相应特质', () => {
  const g = newGame();
  const sheet = { origin: 'resting-scholar', family: 'shy', own: 'calm' };
  const before = g.save();
  for (const own of ['shy', 'gregarious'])
    assert.match(refused(g, 'origin.settle', { ...sheet, own }), /同一对/);
  for (const bad of [
    { family: 'diligent' },
    { own: null },
    { own: ['calm'] },
    { family: ['shy'] },
    { origin: ['resting-scholar'] },
    { own: 'constructor' },
    { origin: 'constructor' },
    { friend: 'yun' },
    { keepsake: 'hoe' },
  ])
    refused(g, 'origin.settle', { ...sheet, ...bad });
  assert.deepEqual(g.save(), before);
  settle(g, sheet);
  assert.deepEqual(traits(g).sort(), ['curious', 'slowwarm', 'solitary']);
});
test('农事逐级省力，清晨做六次得早起；拒绝的动作不加经验；一天里干多了长进打折', () => {
  let g = newGame();
  for (let x = 6; x < 12; x++) must(g, 'farm.till', { x, y: 19, at: { x, y: 18 } });
  // 锄一格照基准体力给 4：头 12 点照给（3 格），后 3 格的 12 点只给两成，全天合计 14
  assert.equal(skill(g, 'farm').xp, 14);
  assert.ok(traits(g).includes('earlybird'));
  g = nearLevel(g, 'farm', 2);
  must(g, 'farm.till', { x: 13, y: 19, at: { x: 13, y: 18 } });
  assert.equal(skill(g, 'farm').level, 2);
  const q = g.ask('action.cost', 'hoe');
  assert.ok(q.parts.some(p => p.id === 'skill.farm'));
  assert.ok(q.parts.some(p => p.id === 'trait.earlybird'));
  const xp = skill(g, 'farm').xp;
  assert.equal(g.dispatch('farm.till', FIELD).ok, false);
  assert.equal(skill(g, 'farm').xp, xp);
  const before = g.ask('hero').energy;
  must(g, 'farm.till', { x: 12, y: 19, at: { x: 12, y: 18 } });
  assert.equal(before - g.ask('hero').energy, q.value);
  // 睡一觉，第二天又照给
  must(g, 'sleep');
  const fresh = skill(g, 'farm').xp;
  must(g, 'farm.till', { x: 14, y: 19, at: { x: 14, y: 18 } });
  assert.equal(skill(g, 'farm').xp, fresh + 4);
});
test('熟悉度与厨艺做出特质；获得后预览与出锅仍一致', () => {
  const g = stocked(newGame(), { 'veg.qingcai': 2 });
  settle(g, { origin: 'resting-scholar', family: 'content' });
  for (let i = 0; i < 5; i++) {
    must(g, 'talk', { to: 'shi' });
    must(g, 'talk', { to: 'gui' });
    must(g, 'gather', { id: 'sticks', at: WOOD }); // 攒柴，后面做八回饭
    must(g, 'sleep');
  }
  assert.ok(traits(g).includes('familiar'));
  const before = skill(g, 'social').xp;
  must(g, 'talk', { to: 'shi' });
  const once = skill(g, 'social').xp;
  must(g, 'talk', { to: 'shi' });
  assert.ok(once > before);
  assert.equal(skill(g, 'social').xp, once);
  const at = STOVE;
  for (const items of [
    ['rice', 'egg'],
    ['rice', 'potato'],
    ['rice', 'bean'],
    ['egg', 'potato'],
  ])
    must(g, 'cook', { items, method: 'stew', at });
  assert.ok(!traits(g).includes('hearth'), '灶边人数的是做了几回饭');
  for (let i = 0; i < 4; i++) must(g, 'cook', { items: ['veg.qingcai'], method: 'stew', at });
  assert.ok(traits(g).includes('hearth'));
  assert.deepEqual(
    nearLevel(newGame(), 'cook', 1, 0)
      .ask('growth')
      .skills.find(s => s.id === 'cook')
      .perks.map(p => p.level),
    [2, 4],
    '厨艺一级不再拿火候宽窄当好处',
  );
  // 厨艺长的是滋味，不是份数：三样还是两份
  const cook2 = nearLevel(g, 'cook', 2, 0);
  const p = cook2.ask('cook.preview', { items: ['rice', 'egg', 'herb'], method: 'stew' });
  assert.equal(p.servings, 2);
  assert.ok(p.notes.some(n => n.includes('调味有分寸')));
});
test('成就按事实计数，只落印一次；存取后进度和特质不丢', () => {
  const g = newGame(),
    seen = [];
  g.on('achievement.earned', e => seen.push(e.data.id));
  assert.equal(g.ask('achievements').length, 65);
  must(g, 'farm.till', FIELD);
  assert.ok(seen.includes('soil1'));
  assert.equal(g.ask('achievements').find(a => a.id === 'soil1').day, 1);
  g.dispatch('farm.till', FIELD);
  must(g, 'farm.till', { x: 7, y: 19, at: { x: 7, y: 18 } });
  assert.equal(seen.filter(id => id === 'soil1').length, 1);
  const back = createGame({
    saved: JSON.parse(JSON.stringify(g.save())),
    debug: process.env.DAO_STRICT === '1',
  });
  assert.deepEqual(back.ask('growth'), g.ask('growth'));
  assert.deepEqual(back.ask('achievements'), g.ask('achievements'));
});
test('慢热歇息的加成、好问看天的经验、独行采集额外经验', () => {
  const g = furnished(newGame());
  settle(g, { origin: 'resting-scholar', family: 'shy', own: 'calm' });
  must(g, 'farm.till', FIELD);
  // 先多干些活，让额外恢复不被100上限吞掉。
  for (let x = 7; x < 12; x++) must(g, 'farm.till', { x, y: 19, at: { x, y: 18 } });
  const e = g.ask('hero').energy;
  must(g, 'homestead', { id: 'rest', at: BENCH });
  assert.equal(g.ask('hero').energy, Math.min(100, e + 20));
  wait(g, 600);
  must(g, 'homestead', { id: 'stars', at: BENCH });
  assert.ok(skill(g, 'sky').xp >= 12, '看天一回 1 点，好问再 1 点，看天的倍数是 6');
  const solo = newGame();
  settle(solo, { own: 'shy' });
  must(solo, 'gather', { id: 'forage', at: { x: 35, y: 17 } });
  assert.equal(skill(solo, 'forage').xp, 6, '沿溪找一回 5 体力给 5，独行再 1');
});

test('人物档案：落脚单给两个性情和出身线、第三个空着；村民照定下的；过客按编号推、再查一样；对口本事升级出身线跟着升', () => {
  const g = newGame();
  assert.deepEqual(g.ask('persona').tempers, []);
  settle(g, { own: 'shy' });
  const me = g.ask('persona');
  assert.deepEqual(
    me.tempers.map(t => t.id),
    ['calm', 'shy'],
  );
  assert.deepEqual([me.line.id, me.line.lv, me.line.title], ['farmer', 1, '笨手庄户']);
  assert.ok(traits(g).includes('slowwarm') && traits(g).includes('solitary'));
  // 村民和过客的性情照定下的或按编号推，只是还不认识，一个也看不出（下一条测试）
  assert.deepEqual([g.ask('persona', 'shi').tempers, g.ask('persona', 'shi').unseen], [[], 3]);
  const v = g.ask('visitors').active[0];
  const vp = g.ask('persona', v.id);
  assert.equal(vp.unseen, 3);
  assert.deepEqual(g.ask('persona', v.id), vp);
  const up = nearLevel(g, 'farm', 2);
  must(up, 'farm.till', FIELD);
  assert.equal(skill(up, 'farm').level, 2);
  assert.equal(up.ask('persona').line.lv, 2);
});

test('别人的档案只给看你知道的：熟一层看出一个性情，熟络看出根骨，心烦只看自己的；六项明细不漏', () => {
  const g = newGame();
  const shi = () => g.ask('persona', 'shi');
  const chijia = () => shi().attrs.find(a => a.id === 'chijia');
  assert.deepEqual([shi().tempers, shi().unseen, shi().innate, shi().stress], [[], 3, null, null]);
  assert.equal(chijia().value, 13, '数照给');
  assert.deepEqual(
    chijia().parts.map(p => [p.label, p.delta]),
    [
      ['底子', 4],
      ['农桑庄户三级', 6],
      ['还看不出的', 3],
    ],
    '明细里没看出来的性情并成一条',
  );
  const names = () => shi().tempers.map(t => t.name);
  const seen = [];
  for (let day = 0; day < 6; day++) {
    must(g, 'talk', { to: 'shi' });
    seen.push(names().join('、'));
    must(g, 'sleep');
  }
  // 熟悉 1 点头之交，3 熟络，6 亲近
  assert.deepEqual(seen, [
    '勤勉',
    '勤勉',
    '勤勉、厚道',
    '勤勉、厚道',
    '勤勉、厚道',
    '勤勉、厚道、抠门',
  ]);
  assert.deepEqual([shi().unseen, shi().innate, shi().stress], [0, [], null]);
  assert.ok(chijia().parts.every(p => p.id !== 'unseen'));
  assert.equal(g.ask('persona').stress, 0, '自己的心烦看得见');
});
