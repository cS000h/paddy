import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../../src/port/game.js';
import { ITEMS } from '../../src/content/items.js';
import { MAPS, walkable, waterSource } from '../../src/content/maps/index.js';
import { RECIPES } from '../../src/content/recipes.js';
import { newGame, must, refused, near, stocked, carried, bestFire, STOVE } from '../helpers.js';

const skip = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
  return g;
};
const field = x => ({ x, y: 19, at: { x, y: 18, dir: 'down' } });
const bucket = near('yard', 'riceBucket');
const mortar = near('yard', 'riceMortar');
const save = g => structuredClone(g.save());
const resume = saved => createGame({ saved, debug: true });
const counts = (g, item) => carried(g, item) + carried(g, item + '.fine');

test('石伯的水田：全年阶段、节气窗口与秋社前的黄熟，晒田不能打水', () => {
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
    if (day === 25) {
      assert.equal(q.level, 0);
      assert.equal(waterSource(MAPS.yard, 29, 19, q.level), false);
      assert.match(refused(g, 'farm.refill', field(29)), /没有水/);
    }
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

test('掼稻、舂米两步各扣一次；粳糯和米糠分得清；新米可下锅并留下见闻', () => {
  const g = skip(newGame(), 36);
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
  const grain = out.facts.find(f => f.type === 'paddy.pounded').data.item;
  assert.equal(carried(h, 'grain'), 0);
  assert.equal(counts(h, 'newRice'), 2);
  assert.equal(carried(h, 'bran'), 1);
  assert.match(refused(h, 'paddy.pound', { at: mortar, item: 'grain' }), /三份/);
  must(h, 'paddy.thresh', { at: bucket });
  assert.equal(carried(h, 'stickyGrain'), 3);
  must(h, 'paddy.pound', { at: mortar, item: 'stickyGrain' });
  assert.equal(counts(h, 'stickyRice'), 2);
  assert.equal(carried(h, 'bran'), 2);
  assert.equal(carried(h, 'straw'), 2);
  const cook = { items: [grain], method: 'stew', at: STOVE };
  assert.ok(must(h, 'cook', { ...cook, log: bestFire(h, cook) }).includes('paddy.firstCooked'));
  must(h, 'cook', { ...cook, log: bestFire(h, cook) });
  assert.equal(h.ask('heard').filter(x => x.act === 'newRiceCook').length, 1);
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
  assert.equal(variants.length, 18);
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

test('v53 旧档升到 v54：只给水田补默认值，不动菜地，晚秋开始照常自动割', () => {
  const old = JSON.parse(
    readFileSync(new URL('../fixtures/save-v53.json', import.meta.url), 'utf8'),
  );
  const originalLand = structuredClone(old.state.world.land);
  old.state.world.clock.day = 41;
  const g = resume(old);
  assert.equal(g.save().version, 54);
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
