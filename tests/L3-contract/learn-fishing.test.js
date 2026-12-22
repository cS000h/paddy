import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../../src/port/game.js';
import { newGame, must, refused, fishOnce } from '../helpers.js';

const old = () =>
  JSON.parse(readFileSync(new URL('../fixtures/save-v59.json', import.meta.url), 'utf8'));
const load = saved => createGame({ saved, debug: process.env.DAO_STRICT === '1' });
const skill = g => g.ask('growth').skills.find(s => s.id === 'fishing');
test('v59 只折算真鱼纪录，非鱼、图鉴、买来和收到的鱼不算，原采集与家当不变', () => {
  for (const [records, xp] of [
    [{}, 0],
    [{ bleak: 2, bream: 3 }, 10],
    [{ crucian: 45 }, 60],
    [{ grass: 1 }, 60],
    [{ carp: 1 }, 60],
    [{ mandarin: 1 }, 60],
  ]) {
    const saved = old(),
      w = saved.state.world;
    w.fishing.hero.records = Object.fromEntries(
      Object.entries(records).map(([k, n]) => [k, { n, best: 7 }]),
    );
    w.catalog.hero.items.shrimp = { day: 2, n: 8 };
    delete w.packs.hero.items.wood;
    w.packs.hero.items['fish.carp'] = 3;
    const before = structuredClone(saved);
    const g = load(saved),
      now = g.save().state.world;
    assert.equal(g.save().version, 60);
    assert.deepEqual(saved, before);
    assert.equal(now.growth.hero.xp.forage, w.growth.hero.xp.forage);
    for (const key of ['households', 'ledger', 'packs', 'catalog'])
      assert.deepEqual(now[key], w[key]);
    assert.deepEqual(g.ask('growth').crafts, [
      'woodcutting',
      'foraging',
      ...(xp ? ['fishing'] : []),
    ]);
    assert.equal(skill(g)?.xp ?? 0, xp);
    assert.equal(g.ask('fishing').level, xp === 60 ? 4 : xp === 10 ? 2 : 0);
  }
});
test('船家和保留旧识的旧船家都从一级起步，没有来历的旧档不乱送', () => {
  const boat = { origin: 'flood-boat', family: 'calm', own: 'gregarious' };
  for (const origin of [
    boat,
    { ...boat, own: null, legacy: { reason: 'keeper', friend: 'gui' } },
    null,
    { origin: null, family: null, own: null },
  ]) {
    const saved = old();
    saved.state.world.growth.hero.origin = origin;
    const g = load(saved);
    assert.equal(g.ask('fishing').level, origin?.origin ? 1 : 0);
    assert.deepEqual(g.ask('growth').crafts, origin?.origin ? ['fishing'] : []);
  }
});
test('旧档已押钱但没钓过鱼，先学再续，不二次扣钱，捞鱼、示范和亲自拉上教学鱼均不抵三竿', () => {
  const at = { x: 17, y: 18 };
  const g = newGame();
  for (let n = 1; n < 5; n++) must(g, 'sleep');
  must(g, 'travel.to', { to: 'river' });
  const saved = old(),
    w = saved.state.world;
  w.clock = structuredClone(g.save().state.world.clock);
  w.weather.now = 'sunny';
  Object.assign(w.people.hero, { map: 'river', ...at });
  w.match = structuredClone(g.save().state.world.match);
  Object.assign(w.match.today, { stake: 10, phase: 'fishing', mine: [{ fish: null, len: 0 }] });
  w.packs.hero.cap = 8;
  for (const assisted of [true, false]) {
    const a = load(saved);
    const coins = a.ask('home').coins;
    refused(a, 'match.join', { at, stake: true });
    refused(a, 'fish.cast', { at, match: true });
    must(a, 'fish.scoop', { at });
    must(a, 'fish.lesson', { at: { x: 14, y: 14 }, pick: 'learn' });
    const result = fishOnce(a, { x: 15, y: 18 }, { early: assisted });
    assert.ok(result.facts.some(f => f.type === 'fish.learned' && f.data.assisted === assisted));
    assert.equal(a.ask('match').left, 2);
    for (let i = 0; i < 2; i++) {
      must(a, 'fish.cast', { at });
      assert.ok(must(a, 'fish.quit', { at }).includes('match.cast'));
    }
    assert.equal(a.ask('match').phase, 'ready');
    assert.equal(a.ask('home').coins, coins);
    refused(a, 'fish.cast', { at });
  }
});
test('v60 拒绝缺项、冒名、重复手艺和损坏的经验与教学记录', () => {
  for (const edit of [
    g => delete g.crafts,
    g => (g.crafts = ['fishing', 'fishing']),
    g => (g.crafts = ['constructor']),
    g => delete g.xp.fishing,
    g => (g.today.fishing = -1),
    g => (g.xp.fishing = 1.5),
    g => (g.xp.fishing = 10),
    (_, p) => (p.lesson = 'creek'),
    (_, p) => (p.lesson = 'river'),
    (_, p) => (p.later = -1),
  ]) {
    const saved = structuredClone(newGame().save()),
      w = saved.state.world;
    edit(w.growth.hero, w.fishing.hero);
    assert.throws(() => load(saved), /存档无法通过检查/);
  }
});

test('带着未收的正式竿升级，保留原漂相，只结算一次，既不扣押金也不开深水', () => {
  const g = newGame();
  must(g, 'origin.settle', { origin: 'flood-boat', family: 'calm', own: 'shy' });
  while (g.ask('clock').day < 5) must(g, 'sleep');
  const at = { x: 17, y: 18 };
  must(g, 'travel.to', { to: 'river' });
  must(g, 'match.join', { at, stake: true });
  must(g, 'fish.cast', { at });
  const save = structuredClone(g.save()),
    w = save.state.world;
  save.version = w.meta.version = 59;
  const gr = w.growth.hero;
  gr.origin = null;
  delete gr.crafts;
  delete gr.xp.fishing;
  delete gr.today.fishing;
  delete w.fishing.hero.lesson;
  delete w.fishing.hero.later;
  const a = load(save);
  assert.deepEqual(a.ask('fishing').bout, g.ask('fishing').bout);
  assert.equal(a.ask('home').coins, g.ask('home').coins);
  refused(a, 'fish.cast', { at });
  assert.ok(must(a, 'fish.quit', { at }).includes('match.cast'));
  assert.equal(a.ask('match').left, 2);
  assert.equal(a.ask('fishing').scoop, true);
  refused(a, 'fish.cast', { at });
});
