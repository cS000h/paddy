import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { createHarvestSave } from '../../src/port/harvest-start.js';
import { FIRST_SHEET } from '../../src/shell/settle.js';
import { HARVEST_START } from '../../src/content/settle.js';
import { harvestRoute } from '../harvest-route.js';
import { must, refused, newGame, STOVE } from '../helpers.js';

const half = (seed = 42) => {
  const g = newGame(seed);
  must(g, 'origin.settle', FIRST_SHEET);
  for (let i = 1; i < 38; i++) must(g, 'sleep');
  return g;
};

test('秋社开局，只能给未做过事的新局用一次；其他情况拒绝且不动档', () => {
  const wrongDay = newGame();
  refused(wrongDay, 'origin.harvest');
  for (const makeDirty of [
    g => must(g, 'clock.advance', { minutes: 1 }),
    g => must(g, 'talk', { to: 'shi' }),
    g => must(g, 'cook', { items: ['rice'], method: 'stew', at: STOVE }),
    g => must(g, 'person.place', STOVE),
  ]) {
    const g = half();
    makeDirty(g);
    const save = g.save();
    refused(g, 'origin.harvest');
    assert.deepEqual(g.save(), save);
  }
  const g = half();
  assert.ok(must(g, 'origin.harvest').includes('origin.harvested'));
  const save = g.save();
  refused(g, 'origin.harvest');
  assert.deepEqual(g.save(), save);
});

test('秋社清早不是静态快照：同一落脚单和种子可复现，十个种子都黄熟、家当齐，午后六户在茶摊', () => {
  const start = seed =>
    createHarvestSave({ seed, sheet: FIRST_SHEET, debug: process.env.DAO_STRICT === '1' });
  assert.deepEqual(start(42), start(42));
  assert.notDeepEqual(start(42), start(43));
  for (let seed = 1; seed <= 10; seed++) {
    const saved = start(seed);
    const g = createGame({ saved, debug: process.env.DAO_STRICT === '1' });
    assert.equal(saved.version, SAVE_VERSION);
    assert.deepEqual(g.save(), saved);
    const { season, dayOfSeason, minute } = g.ask('clock');
    assert.deepEqual([season, dayOfSeason, minute], [2, 10, 360]);
    assert.equal(g.ask('paddy').stage, 'ripe');
    assert.deepEqual(
      g.ask('paddy').strips.map(x => x.cutBy),
      [null, null, null, null],
    );
    const v = g.ask('body');
    assert.deepEqual([v.hunger, v.thirst, v.mood, g.ask('hero').energy], [70, 70, 60, 100]);
    for (const [id, n] of Object.entries(HARVEST_START.items))
      assert.equal(g.ask('home').items.find(x => x.id === id)?.n, n);
    assert.equal(g.ask('home').coins, 60);
    assert.deepEqual(
      g.ask('bonds').map(x => x.known),
      [5, 4, 4, 4, 4, 4],
    );
    assert.ok(
      g.ask('notes', 38).some(n => n.title === '今天可以做的' && n.text.split('\n').length === 4),
    );
    for (let i = 0; i < 3; i++) must(g, 'clock.advance', { minutes: 120 });
    assert.equal(g.ask('banquet').open, true);
    assert.equal(g.ask('banquet').seats.length, 6);
    assert.equal(g.ask('residents').filter(x => x.map === 'tea' && x.visible).length, 6);
  }
});

test('秋社直达规则链：割两垄、掼稻舂米、下灶、端菜赴宴、睡到次日读便条', async () => {
  await harvestRoute(
    createGame({
      saved: createHarvestSave({ seed: 42, sheet: FIRST_SHEET }),
      debug: process.env.DAO_STRICT === '1',
    }),
  );
});
