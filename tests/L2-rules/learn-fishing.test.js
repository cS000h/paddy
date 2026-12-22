import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { ORIGINS, CRAFTS } from '../../src/content/origins.js';
import { TEMPERS } from '../../src/content/traits.js';
import { FISH } from '../../src/content/fishing.js';
import { XP } from '../../src/content/growth.js';
import {
  newGame,
  angler,
  must,
  settle,
  refused,
  fishOnce,
  FISH_SPOT,
  carried,
} from '../helpers.js';

const river = { x: 17, y: 18 },
  zhou = { x: 14, y: 14 },
  gate = { x: 8, y: 15 };
function stage(g, edit) {
  const saved = structuredClone(g.save());
  edit(saved.state.world);
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}
function day(g, n) {
  while (g.ask('clock').day < n) must(g, 'sleep');
  return g;
}
const skill = (g, k = 'fishing') => g.ask('growth').skills.find(x => x.id === k);
const lesson = (g, pick = 'learn') => must(g, 'fish.lesson', { pick, at: zhou });
const byWater = (g, map = 'river') => {
  must(g, 'travel.to', { to: map });
  return g;
};
const atGate = () => {
  const g = newGame();
  settle(g);
  return day(g, 4);
};
const agree = (g, pick = 'learn') =>
  must(g, 'scene.choose', { id: 'door.fishing', pick, at: gate });
function checkLesson(g, map, x, y) {
  const p = g.ask('hero');
  const z = g.ask('residents').filter(r => r.id === 'zhou' && r.visible);
  assert.deepEqual([p.map, p.x, p.y], [map, x, y]);
  assert.deepEqual(
    z.map(r => [r.map, r.x, r.y]),
    [[map, x, y - 1]],
  );
  assert.equal(g.ask('fishing').spot.id, map);
}
test('十三户只学会来历写明的手艺，船家一级，不排课', () => {
  assert.equal(CRAFTS.fishing.hint, '老周会，常在渡口');
  for (const [origin, r] of Object.entries(ORIGINS)) {
    const g = newGame(),
      family = r.families[0].temper,
      own = Object.keys(TEMPERS).find(k => TEMPERS[k].pair !== TEMPERS[family].pair);
    settle(g, { origin, family, own });
    assert.deepEqual(g.ask('growth').crafts, r.craft);
    assert.equal(skill(g, 'craft').name, '编织');
    if (origin !== 'flood-boat') {
      assert.equal(skill(g), undefined);
      continue;
    }
    assert.equal(skill(g).level, 1);
    for (let i = 4; i <= 7; i++)
      assert.ok(
        !day(g, i)
          .ask('scenes')
          .some(e => e.id === 'door.fishing'),
      );
    assert.equal(g.ask('fishing').canLearn, false);
  }
});
test('三处徒手捞，耗时体力固定，独立抽签，只收普通鱼虾和一点采集经验', () => {
  const seen = new Set();
  for (const [map, at] of [
    ['yard', FISH_SPOT],
    ['creek', { x: 18, y: 18 }],
    ['river', river],
  ]) {
    const g = newGame(5);
    if (map !== 'yard') byWater(g, map);
    assert.match(refused(g, 'fish.cast', { at, lesson: true }), /老周/);
    for (let i = 0; i < 16; i++) {
      const before = g.save().state.world,
        xp = skill(g, 'forage').xp;
      const copy = createGame({ saved: g.save(), debug: process.env.DAO_STRICT === '1' });
      const out = g.dispatch('fish.scoop', { at });
      assert.deepEqual(out, copy.dispatch('fish.scoop', { at }));
      assert.ok(out.ok, out.reason);
      const item = out.facts.find(f => f.type === 'fish.scooped').data.item;
      seen.add(item);
      assert.equal(g.ask('clock').minute, before.clock.minute + 5);
      assert.equal(g.ask('hero').energy, before.people.hero.energy - 2);
      assert.equal(skill(g, 'forage').xp, xp + Number(!!item));
      assert.equal(g.save().state.world.meta.seed, before.meta.seed);
      assert.deepEqual(g.ask('fishing').records, {});
      assert.equal(skill(g), undefined);
    }
  }
  assert.deepEqual(seen, new Set(['fish.bleak', 'shrimp', null]));
});
test('捞鱼复核站位、体力、雷雨、天色、鱼篓，拒绝时不动存档', () => {
  const start = byWater(newGame());
  for (const edit of [
    w => (w.people.hero.energy = 1),
    w => (w.weather.now = 'storm'),
    w => (w.clock.minute = 1140),
    w => {
      w.packs.hero.cap = 4;
      Object.assign(w.packs.hero.items, { rice: 1, egg: 1 });
    },
  ]) {
    const g = stage(start, edit),
      saved = g.save();
    refused(g, 'fish.scoop', { at: river });
    assert.deepEqual(g.save(), saved);
  }
  refused(start, 'fish.scoop', { at: zhou });
  refused(angler(), 'fish.scoop', { at: FISH_SPOT });
});
test('头三天照旧，院门只来一回，答应后人到溪湾，走开再回来只能捞', () => {
  const g = newGame();
  settle(g);
  assert.ok(
    day(g, 2)
      .ask('scenes')
      .some(e => e.id === 'door.ferry'),
  );
  day(g, 4);
  refused(g, 'scene.choose', { id: 'door.fishing', pick: 'learn', at: FISH_SPOT });
  assert.ok(agree(g).includes('fish.guided'));
  checkLesson(g, 'yard', 37, 20);
  must(g, 'fish.cast');
  assert.ok(must(g, 'fish.quit').includes('fish.retry'));
  assert.equal(g.ask('fishing').lesson, 'yard');
  assert.equal(skill(g), undefined);
  assert.equal(carried(g, 'fish.bleak'), 0);
  assert.equal(g.save().state.world.fishing.hero.later, 0);
  must(g, 'person.place', gate);
  must(g, 'person.place', FISH_SPOT);
  assert.equal(g.ask('fishing').scoop, true);
  for (let n = 5; n <= 8; n++)
    assert.ok(
      !day(g, n)
        .ask('scenes')
        .some(e => e.id === 'door.fishing'),
    );
  const later = atGate();
  agree(later, 'later');
  assert.equal(later.ask('fishing').canLearn, true);
});
test('渡口要在老周跟前，改天再说才等三天，收竿随即重试，脱钩或错过有示范', () => {
  const g = newGame();
  refused(g, 'fish.lesson', { at: gate, pick: 'learn' });
  byWater(g);
  refused(g, 'fish.lesson', { at: river, pick: 'learn' });
  refused(g, 'fish.lesson', { at: zhou, pick: 'cancel' });
  assert.equal(g.save().state.world.fishing.hero.later, 0);
  lesson(g, 'later');
  assert.equal(g.save().state.world.fishing.hero.later, 4);
  refused(g, 'fish.lesson', { at: zhou, pick: 'learn' });
  for (let i = 1; i <= 3; i++) assert.equal(day(g, i).ask('fishing').canLearn, false);
  assert.equal(day(g, 4).ask('fishing').canLearn, true);
  for (const miss of [true, false]) {
    const a = byWater(newGame());
    lesson(a);
    checkLesson(a, 'river', 15, 18);
    const at = { x: 15, y: 18 };
    must(a, 'fish.cast', { at });
    const bite = a.ask('fishing').bout.float.events.at(-1);
    assert.equal(bite.dur, FISH.bleak.window);
    must(a, 'fish.hook', { at, t: bite.at });
    assert.ok(must(a, 'fish.quit', { at }).includes('fish.retry'));
    assert.equal(carried(a, 'fish.bleak'), 0);
    assert.equal(a.save().state.world.fishing.hero.later, 0);
    assert.deepEqual(a.ask('fishing').records, {});
    assert.equal(skill(a), undefined);
    must(a, 'fish.cast', { at });
    const hook = must(a, 'fish.hook', { at, t: miss ? -1 : bite.at });
    const result = miss ? hook : must(a, 'fish.land', { at, log: [] });
    assert.ok(result.includes('fish.learned') && !result.includes('fish.caught'));
    assert.equal(carried(a, 'fish.bleak'), 1);
    assert.deepEqual(a.ask('fishing').records, {});
    assert.equal(skill(a).xp, 0);
    assert.match(refused(a, 'fish.cast', { at, official: true }), /四级/);
    refused(a, 'fish.lesson', { at: zhou, pick: 'learn' });
  }
});
test('教学自己拉上小白条照常入册给经验，普通竿的漂相时刻和遛鱼记录不随钓鱼等级改变', () => {
  const g = atGate();
  agree(g);
  const out = fishOnce(g);
  const fish = out.facts.find(f => f.type === 'fish.caught').data;
  assert.equal(fish.fish, 'bleak');
  assert.equal(fish.len, 2);
  assert.equal(g.ask('fishing').records.bleak.n, 1);
  assert.equal(skill(g).xp, XP.fish[fish.grade]);
  assert.equal(skill(g, 'forage').xp, 0);
  const log = [
    [0, 1],
    [1300, 0],
    [1700, 1],
  ];
  let base;
  for (const [xp, lv] of [
    [0, 1],
    [9, 1],
    [10, 2],
    [29, 2],
    [30, 3],
    [59, 3],
    [60, 4],
  ]) {
    const a = stage(angler(4), w => (w.growth.hero.xp.fishing = xp));
    assert.equal(skill(a).level, lv);
    const at = FISH_SPOT;
    must(a, 'fish.cast', { at });
    const float = a.ask('fishing').bout.float;
    const bite = float.events.find(e => e.kind === 'bite');
    assert.ok(bite);
    const late = stage(a, () => {});
    assert.ok(must(late, 'fish.hook', { at, t: bite.at + bite.dur + 1 }).includes('fish.missed'));
    assert.ok(must(a, 'fish.hook', { at, t: bite.at + bite.dur }).includes('fish.hooked'));
    const states = [100, 1300, 2000, 30000].map(t => a.ask('fish.fight', log, t));
    const facts = must(a, 'fish.land', { at, log });
    const result = facts.filter(k => k.startsWith('fish.'));
    assert.equal(facts.includes('skill.leveled'), skill(a).level > lv);
    base ??= { float, states, result };
    assert.deepEqual({ float, states, result }, base);
  }
});
test('集日两种约法都先查手艺，一至三级只能比三竿，普通渡口仍须四级', () => {
  for (const stake of [false, true]) {
    const g = stage(byWater(day(newGame(), 5)), w => {
      w.weather.now = 'sunny';
      w.households.home.coins = 50;
    });
    assert.ok(g.ask('match.options').some(r => r.key === 'rules' && !r.reason));
    for (const r of g.ask('match.options').filter(r => r.command === 'match.join'))
      assert.match(r.reason, /老周/);
    assert.match(refused(g, 'match.join', { at: river, stake }), /老周/);
    assert.equal(g.ask('home').coins, 50);
    for (const start of [0, 10, 30]) {
      const a = stage(g, w => {
        w.growth.hero.crafts = ['fishing'];
        w.growth.hero.xp.fishing = start;
      });
      assert.match(refused(a, 'fish.cast', { at: river, match: true }), /四级/);
      must(a, 'match.join', { at: river, stake });
      assert.equal(a.ask('home').coins, stake ? 40 : 50);
      let xp = start;
      for (let i = 0; i < 3; i++) {
        const out = fishOnce(a, river);
        assert.ok(out.facts.some(f => f.type === 'match.cast'));
        const caught = out.facts.find(f => f.type === 'fish.caught')?.data;
        if (caught) xp += XP.fish[caught.thing ? 'thing' : caught.grade];
      }
      assert.equal(skill(a).xp, xp);
      assert.equal(a.ask('match').phase, 'ready');
      assert.match(refused(a, 'fish.cast', { at: river, official: true }), /四级/);
      must(
        stage(a, w => (w.growth.hero.xp.fishing = 60)),
        'fish.cast',
        { at: river },
      );
    }
  }
});
