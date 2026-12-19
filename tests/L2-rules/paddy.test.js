import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../../src/port/game.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { ITEMS } from '../../src/content/items.js';
import { PADDY } from '../../src/content/paddy.js';
import { WEATHER_TYPES } from '../../src/content/weather.js';
import { MAPS, actAt, walkable, waterSource } from '../../src/content/maps/index.js';
import { RECIPES } from '../../src/content/recipes.js';
import { newGame, must, refused, stocked, carried, STOVE } from '../helpers.js';

const skip = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
  return g;
};
const field = x => ({ x, y: 19, at: { x, y: 18, dir: 'down' } });
const bucket = { x: 24, y: 13 };
const mortar = { x: 22, y: 14 };
const save = g => structuredClone(g.save());
const resume = saved => createGame({ saved, debug: process.env.DAO_STRICT === '1' });
const counts = (g, item) => carried(g, item) + carried(g, item + '.fine');

test('石伯的水田：全年阶段、节气窗口与秋社前的黄熟', () => {
  const g = newGame();
  const wanted = [
    ...Array(14).fill('fallow'),
    ...Array(5).fill('seedling'),
    ...Array(5).fill('tillering'),
    ...Array(2).fill('drying'),
    ...Array(5).fill('heading'),
    ...Array(4).fill('filling'),
    ...Array(6).fill('ripe'),
    ...Array(1).fill('stubble'),
    ...Array(14).fill('fallow'),
  ];
  for (let day = 1; day <= 56; day++) {
    const q = g.ask('paddy');
    assert.equal(q.stage, wanted[day - 1], `第 ${day} 天`);
    assert.equal(q.nurseryWindow, [15, 16, 17, 18, 19].includes(day), `第 ${day} 天育秧窗口`);
    assert.equal(q.plantingWindow, [20, 21, 22, 23, 24].includes(day), `第 ${day} 天插秧窗口`);
    if (day === 35) assert.match(refused(g, 'paddy.reap', field(29)), /还没黄熟/);
    must(g, 'sleep');
  }
  assert.equal(g.ask('paddy').year, 2);
  assert.deepEqual(
    g.ask('paddy').strips.map(s => s.cutBy),
    Array(4).fill(null),
  );
});

test('割稻只在田埂；四垄各割一回，同日只记一回帮工，石伯接着割剩下的', () => {
  const g = skip(newGame(), 36);
  assert.equal(walkable(MAPS.yard, 29, 19), false);
  assert.deepEqual(
    g.ask('paddy').strips.map(s => s.variety),
    ['glutinous', 'glutinous', 'japonica', 'japonica'],
  );
  assert.match(refused(g, 'paddy.reap', { ...field(29), at: { x: 23, y: 20 } }), /田埂/);
  must(g, 'paddy.reap', field(24));
  must(g, 'paddy.reap', field(29));
  assert.match(refused(g, 'paddy.reap', field(31)), /已经割完/);
  assert.equal(g.ask('heard').filter(x => x.act === 'reap').length, 1);
  assert.deepEqual(g.ask('paddy').sheaves, { japonica: 1, glutinous: 1 });
  skip(g, 39);
  assert.deepEqual(
    g.ask('paddy').strips.map(s => s.cutBy),
    ['hero', 'shi', 'hero', null],
  );
  skip(g, 40);
  assert.equal(g.ask('paddy').stage, 'stubble');
  const copy = resume(save(g));
  assert.deepEqual(copy.save(), g.save());
  skip(copy, 92);
  assert.equal(copy.ask('paddy').stage, 'ripe');
  must(copy, 'paddy.reap', field(29));
});

test('第 38 日割两垄再掼稻、舂米；粳糯分得清，舂米事实只在头一回记 firstPound', () => {
  const g = skip(newGame(), 38);
  const loaded = save(g);
  loaded.state.world.packs.hero.items = {};
  Object.assign(loaded.state.world.people.hero, { energy: 100 });
  Object.assign(loaded.state.world.vitals.hero, { hunger: 90, thirst: 90 });
  loaded.state.world.households.home.items.wood = 8;
  const h = resume(loaded);
  assert.match(refused(h, 'paddy.thresh', { at: bucket }), /没有稻把/);
  for (const x of [24, 29]) must(h, 'paddy.reap', field(x));
  must(h, 'paddy.thresh', { at: bucket });
  assert.equal(carried(h, 'grain'), 3);
  let out = h.dispatch('paddy.pound', { at: mortar, item: 'grain' });
  assert.equal(out.ok, true, out.reason);
  const firstPound = out.facts.find(f => f.type === 'paddy.pounded').data;
  assert.equal(firstPound.firstPound, true);
  const grain = firstPound.item;
  assert.equal(carried(h, 'grain'), 0);
  assert.equal(counts(h, 'newRice'), 2);
  assert.equal(carried(h, 'bran'), 1);
  assert.match(refused(h, 'paddy.pound', { at: mortar, item: 'grain' }), /三份/);
  must(h, 'paddy.thresh', { at: bucket });
  assert.equal(carried(h, 'stickyGrain'), 3);
  out = h.dispatch('paddy.pound', { at: mortar, item: 'stickyGrain' });
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.facts.find(f => f.type === 'paddy.pounded').data.firstPound, false);
  assert.equal(counts(h, 'stickyRice'), 2);
  assert.equal(carried(h, 'bran'), 2);
  assert.equal(carried(h, 'straw'), 2);
  assert.ok(ITEMS[grain]);
});

test('行囊没地方，既不吞稻把也不改存档；新米和极品新米能替代每一道用米的菜', () => {
  const g = skip(newGame(), 36);
  must(g, 'paddy.reap', field(29));
  const packed = save(g);
  packed.state.world.packs.hero.items = {
    wood: 4,
    straw: 4,
    ginger: 4,
    rice: 4,
    egg: 4,
    potato: 4,
  };
  const h = resume(packed);
  const before = save(h);
  assert.match(refused(h, 'paddy.thresh', { at: bucket }), /放不下稻谷/);
  assert.deepEqual(save(h), before);
  assert.equal(ITEMS.newRice.kin, 'rice');
  const variants = RECIPES.filter(([, , items]) => items.includes('rice'));
  assert.equal(variants.length, 19);
  for (const [name, method, items, spices = []] of variants) {
    const ingredients = items.map(i => (i === 'rice' ? 'newRice.fine' : i));
    const counts = Object.fromEntries(
      [...items, ...ingredients, ...spices, 'wood'].map(i => [i, 4]),
    );
    const c = stocked(g, counts);
    const spec = { items: ingredients, spices, method, at: STOVE };
    const plain = c.ask('cook.preview', { ...spec, items });
    const fine = c.ask('cook.preview', spec);
    assert.equal(fine?.base, plain?.base, name);
    assert.ok(fine?.base, name);
  }
});

test('v53 旧档经 v54 水田迁移升到当前版：给水田补默认值，不动菜地，晚秋开始照常自动割', () => {
  const old = JSON.parse(
    readFileSync(new URL('../fixtures/save-v53.json', import.meta.url), 'utf8'),
  );
  const originalLand = structuredClone(old.state.world.land);
  old.state.world.clock.day = 41;
  const g = resume(old);
  assert.equal(g.save().version, newGame().save().version);
  assert.deepEqual(g.save().state.world.land, originalLand);
  assert.deepEqual(
    g.ask('paddy').strips.map(s => s.cutBy),
    ['shi', 'shi', 'shi', null],
  );
  must(g, 'sleep');
  assert.deepEqual(
    g.ask('paddy').strips.map(s => s.cutBy),
    Array(4).fill('shi'),
  );
});

const gate = { x: PADDY.gate.x - 1, y: PADDY.gate.y, dir: 'right' };

function paddyWeather(base, level, weather, changes = {}) {
  const snap = save(base);
  Object.assign(snap.state.world.paddy, { level, ...changes });
  Object.assign(snap.state.world.weather, {
    today: 'overcast',
    now: 'overcast',
    tomorrow: weather,
  });
  return resume(snap);
}

test('南埂只有一个水口；三种拨法次早随天气结算，最后一拨生效，旧格式中途可读', () => {
  const base = skip(newGame(), 21);
  assert.equal(MAPS.yard.objects.filter(([kind]) => kind === 'paddyGate').length, 1);
  assert.equal(actAt(MAPS.yard, 29, 26).act, 'paddyGate');
  assert.ok(walkable(MAPS.yard, gate.x, gate.y));
  for (const weather of Object.keys(WEATHER_TYPES).filter(w => w !== 'snow')) {
    for (const [to, delta] of Object.entries(PADDY.gateWater)) {
      const g = paddyWeather(base, 14, weather);
      const bad = refused(g, 'paddy.gate', { to, at: { x: 18, y: 26, dir: 'right' } });
      assert.match(bad, /南埂/);
      must(g, 'paddy.gate', { to: to === 'in' ? 'out' : 'in', at: gate });
      assert.ok(must(g, 'paddy.gate', { to, at: gate }).includes('paddy.gated'));
      assert.equal(g.ask('paddy').level, 14);
      const loaded = resume(save(g));
      assert.equal(loaded.save().version, SAVE_VERSION);
      assert.equal(loaded.ask('paddy').gate, to);
      must(loaded, 'sleep');
      const expected = Math.max(0, Math.min(30, 14 + delta + WEATHER_TYPES[weather].water));
      assert.equal(loaded.ask('paddy').level, expected, weather + '/' + to);
      assert.equal(loaded.ask('paddy').gate, null);
    }
  }
});

test('暴雨能放水防涝，拨得更准留下一条见闻；连续干旱欠水会累计', () => {
  const base = skip(newGame(), 28);
  const covered = paddyWeather(base, 24, 'storm');
  const drained = paddyWeather(base, 24, 'storm');
  assert.equal(covered.ask('paddy').shiGate, 'shut');
  must(drained, 'paddy.gate', { to: 'out', at: gate });
  must(covered, 'sleep');
  must(drained, 'sleep');
  assert.equal(covered.ask('paddy').level, 30);
  assert.equal(covered.ask('paddy').flooded, true);
  assert.equal(drained.ask('paddy').level, 22);
  assert.equal(drained.ask('paddy').flooded, false);
  assert.equal(covered.ask('paddy').off, drained.ask('paddy').off + 1);
  assert.ok(drained.ask('heard').some(x => x.act === 'tendPaddy'));

  const dry = paddyWeather(base, 5, 'sunny', { dryDays: 1 });
  must(dry, 'paddy.gate', { to: 'shut', at: gate });
  must(dry, 'sleep');
  assert.equal(dry.ask('paddy').dryDays, 2);
});

test('排干的田打不了水，南沟照常能打；水管得差也能割、掼、舂出秋社新米', () => {
  const base = skip(newGame(), 37);
  const g = paddyWeather(base, 10, 'sunny', { off: 19 });
  must(g, 'paddy.gate', { to: 'out', at: gate });
  must(g, 'sleep');
  assert.equal(g.ask('paddy').level, 0);
  assert.equal(waterSource(MAPS.yard, 28, 25, g.ask('paddy').level), false);
  assert.equal(waterSource(MAPS.yard, 28, 27, g.ask('paddy').level), true);
  assert.equal(g.ask('farm.why', 'refill', 28, 25, gate), '田里没水了');
  assert.notEqual(g.ask('farm.why', 'refill', 28, 27, gate), '田里没水了');
  must(g, 'paddy.reap', field(29));
  must(g, 'paddy.thresh', { at: bucket });
  must(g, 'paddy.pound', { at: mortar, item: 'grain' });
  assert.equal(counts(g, 'newRice'), 2);
});

test('冬末拨水口跨年照算，休耕不记水不对的天数', () => {
  const base = skip(newGame(), 56);
  const g = paddyWeather(base, 15, 'sunny', { off: 19 });
  must(g, 'paddy.gate', { to: 'in', at: gate });
  must(g, 'sleep');
  assert.equal(g.ask('paddy').year, 2);
  assert.equal(g.ask('paddy').level, 23);
  assert.equal(g.ask('paddy').gate, null);
  assert.equal(g.ask('paddy').off, 0);
});
