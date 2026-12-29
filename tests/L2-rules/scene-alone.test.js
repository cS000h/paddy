import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { settleScenes } from '../../src/sim/scene-alone.js';
import { whyOf } from '../../src/sim/deeds.js';
import { witnessLine } from '../../src/sim/plugins/witness.js';
import { newGame, settle } from '../helpers.js';

const scene = (id, a, b = null, until = 1) => ({ id, a, b, day: 1, until });
const expired = [
  scene('door.ferry', 'zhou'),
  scene('year.flood', 'aman'),
  scene('qiushe.bowl', 'zhou', 'gui'),
  scene('door.coins', 'qiao'),
  scene('hope.gui', 'gui'),
  scene('year.pest', 'shi', null, 2),
];

test('首聊附句跳过当天开场实际说过的了结见闻', () => {
  const { g } = dawn([scene('year.flood', 'shi')]);
  const saved = structuredClone(g.save());
  const w = saved.state.world;
  const flood = w.witness.list.find(row => row.act === 'year.flood');
  const to = 'gui';
  if (!flood.knows.includes(to)) flood.knows.push(to);
  w.bonds.known[to] = 1;
  const person = g.ask('residents').find(row => row.id === to);
  assert.ok(person.visible);
  const at = { x: person.x, y: person.y };
  Object.assign(w.people.hero, { ...at, map: person.map });
  const near = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  const opening = near.ask('resident.greeting', to);
  assert.equal(opening, witnessLine(w, flood) + '。');
  assert.ok(near.dispatch('talk', { to, topic: 'news', at }).ok);
  assert.equal(near.ask('chat.voice', to).facts.hearsay, witnessLine(w, flood));
  const item = near.ask('chat.voice', to, opening);
  assert.notEqual(item.facts.hearsay, witnessLine(w, flood));
  assert.ok(near.ask('narrate.check', item, '坐一会儿。').ok);
});

test('清早只让合性子的乡邻接一件，并按真正参与打分的项留下缘由', () => {
  const w = { meta: { root: 9 }, clock: { day: 2 }, scenes: { live: expired } };
  const persona = {
    zhou: { tempers: ['lazy'], stress: 0 },
    aman: { tempers: ['diligent'], stress: 0 },
    gui: { tempers: ['generous'], stress: 0 },
    qiao: { tempers: ['sly'], stress: 0 },
  };
  const api = { persona: { get: (_, id) => persona[id] }, opinion: { of: () => ({ value: 0 }) } };
  const positions = (day, slot) => {
    assert.equal(day, 1);
    return slot === 0
      ? { qiao: 'river' }
      : slot === 2
        ? { aman: 'river', zhou: 'river' }
        : { zhou: 'river' };
  };
  const before = structuredClone(w);
  const decided = settleScenes(w, positions, api);
  assert.deepEqual(decided, settleScenes(w, positions, api));
  assert.deepEqual(w, before);
  assert.deepEqual(
    decided.map(({ fact: { id, by, pick } }) => [id, by, pick]),
    [
      ['door.ferry', 'aman', 'lift'],
      ['year.flood', null, null],
      ['qiushe.bowl', 'gui', 'share'],
    ],
  );
  assert.ok(decided[0].fact.why.includes('at.temper'));
  assert.ok(decided[1].fact.why.includes('at.free'));
  for (const { fact, terms } of decided) {
    assert.ok(fact.why.length > 0);
    assert.deepEqual(fact.why, whyOf(terms, Boolean(fact.by)));
    for (const key of fact.why)
      assert.ok(
        terms.some(t => t.key === key),
        key,
      );
  }
  const wrong = settleScenes(
    { ...w, scenes: { live: [scene('qiushe.bowl', 'zhou', 'qiao')] } },
    () => ({ gui: 'tea' }),
    api,
  )[0];
  assert.equal(wrong.fact.by, null);
  assert.ok(wrong.fact.why.includes('at.temper'));
  const [absent] = settleScenes(
    { ...w, scenes: { live: [expired[0]] } },
    () => ({ zhou: 'river' }),
    api,
  );
  assert.equal(absent.fact.by, null);
  assert.deepEqual(absent.fact.why, ['at.present']);
  assert.deepEqual(absent.fact.why, whyOf(absent.terms, false));
});

function dawn(live) {
  const base = newGame(9);
  settle(base);
  const saved = structuredClone(base.save());
  const w = saved.state.world;
  w.scenes.live = live;
  w.persona.zhou.tempers = ['diligent', 'calm', 'honest'];
  w.persona.gui.tempers = ['gregarious', 'generous', 'honest'];
  w.bonds.known.shi = 1;
  const g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  const result = g.dispatch('sleep');
  assert.ok(result.ok, JSON.stringify(result));
  return { g, settled: result.facts.filter(f => f.type === 'scene.settled').map(f => f.data) };
}

test('真实过夜排掉旧局面，见闻记下缘由但不记原话、不发玩家奖惩', () => {
  const before = dawn([]);
  const live = [scene('year.flood', 'shi')];
  const after = dawn([...live, scene('hope.gui', 'gui')]);
  assert.deepEqual(after.settled, dawn(live).settled);
  assert.equal(after.settled.length, 1);
  assert.equal(after.settled[0].by, 'shi');
  assert.equal(after.settled[0].pick, 'dig');
  assert.ok(after.settled[0].why.includes('at.temper'));
  const w = after.g.save().state.world;
  const ref = before.g.save().state.world;
  assert.equal(w.witness.seq, ref.witness.seq + 1);
  const item = w.witness.list.find(x => x.act === 'year.flood');
  assert.ok(item && !Object.hasOwn(item, 'line'));
  assert.deepEqual(item.why, after.settled[0].why);
  assert.deepEqual(w.scenes.done, ref.scenes.done);
  assert.deepEqual(w.scenes.echo, ref.scenes.echo);
  assert.deepEqual(w.leaning, ref.leaning);
  assert.deepEqual(after.g.ask('home').coins, before.g.ask('home').coins);
  assert.deepEqual(after.g.ask('pack'), before.g.ask('pack'));
  assert.equal(w.vitals.hero.energy, ref.vitals.hero.energy);
  assert.ok(!w.scenes.live.some(e => e.until < w.clock.day));
});

test('只给玩家的借盐和多找钱到期不自行了结，也不留见闻', () => {
  const before = dawn([]);
  const after = dawn([scene('door.salt', 'gui'), scene('door.coins', 'qiao')]);
  assert.deepEqual(after.settled, []);
  const w = after.g.save().state.world;
  assert.deepEqual(w.witness, before.g.save().state.world.witness);
  assert.ok(!w.scenes.live.some(e => e.id === 'door.salt' || e.id === 'door.coins'));
});

test('乡邻自行了结的见闻能在原有招呼里说出来', () => {
  const { g, settled } = dawn([scene('year.flood', 'shi')]);
  assert.equal(settled[0].by, 'shi');
  const saved = structuredClone(g.save());
  const shi = g.ask('residents').find(p => p.id === 'shi');
  assert.ok(shi.visible);
  Object.assign(saved.state.world.people.hero, { map: shi.map, x: shi.x, y: shi.y });
  const near = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
  assert.match(near.ask('resident.greeting', 'shi') ?? '', /那场积水/);
});
