import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGame } from '../../src/port/game.js';
import { SAVE_VERSION } from '../../src/sim/index.js';
import { createHarvestSave } from '../../src/port/harvest-start.js';
import { BANQUET_COMMON } from '../../src/content/banquet.js';
import { MAPS, spot } from '../../src/content/maps/index.js';
import { TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { ON_MAP } from '../../src/content/people.js';
import { QIUSHE_AFTER, QIUSHE_DOING, QIUSHE_PLAN } from '../../src/content/qiushe-day.js';
import { FIRST_SHEET } from '../../src/shell/settle.js';
import {
  dine,
  FIELD,
  furnished,
  must,
  near,
  newGame,
  refused,
  stocked,
  STOVE,
  wait,
  WOOD,
  WORKBENCH,
} from '../helpers.js';
import { harvestRoute } from '../harvest-route.js';

const resume = saved => createGame({ saved, debug: process.env.DAO_STRICT === '1' });
const harvest = seed =>
  createHarvestSave({ seed, sheet: FIRST_SHEET, debug: process.env.DAO_STRICT === '1' });
const atTea = near('tea', 'tea');
const advanceTo = (g, minute) => wait(g, minute - g.ask('clock').minute);
const inTea = g => g.ask('residents').filter(x => x.map === 'tea' && x.visible);
const villager = (g, id) => g.ask('residents').find(x => x.id === id);
const meal = (g, items) => {
  const out = g.dispatch('cook', { items, method: 'stew', at: STOVE });
  assert.equal(out.ok, true, out.reason);
  return out.facts.find(f => f.type === 'meal.cooked').data.ids[0];
};

test('秋社清早各忙活计，午前错峰来，入座后分批回营生地', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const saved = harvest(seed);
    const g = resume(saved);
    const yard = () => g.ask('residents').filter(x => x.map === 'yard');
    assert.deepEqual(
      yard().map(x => x.id),
      ['shi', 'gui'],
    );
    const checkYard = () => {
      const spots = { shi: 'shi.paddy', gui: 'gui.yard' };
      const field = Object.entries(MAPS.yard.spots).filter(([key]) => key.endsWith('.field'));
      for (const { id, x, y, dir, visible } of yard()) {
        assert.ok(Object.hasOwn(spots, id), id + ' 不该在院图');
        assert.deepEqual({ x, y, dir }, spot(MAPS.yard, spots[id]));
        assert.ok(visible);
        assert.ok(!field.some(([, [fx, fy]]) => fx === x && fy === y));
      }
    };
    checkYard();
    assert.equal(villager(g, 'gui').doing, QIUSHE_DOING.gui.morning);

    must(g, 'travel.to', { to: 'tea' });
    advanceTo(g, 9 * 60);
    checkYard();
    const helpers = inTea(g).map(x => x.id);
    assert.ok(helpers.length >= 1 && helpers.length <= QIUSHE_PLAN.earlyMax);
    for (const id of QIUSHE_PLAN.helpers) {
      assert.ok(helpers.includes(id));
      assert.equal(villager(g, id).doing, QIUSHE_DOING[id].early);
    }
    advanceTo(g, 11 * 60 + 14);
    assert.equal(villager(g, 'shi').map, 'yard', '张罗人还在水田');
    advanceTo(g, 11 * 60 + 15);
    assert.equal(villager(g, 'shi').map, 'tea', '张罗人提前四十五分钟到');
    advanceTo(g, 11 * 60 + 20);
    checkYard();
    const at1120 = new Set(inTea(g).map(x => x.id));
    assert.ok(at1120.size >= 2 && at1120.size < ON_MAP.length, '种子 ' + seed);
    for (const id of QIUSHE_PLAN.helpers) assert.ok(at1120.has(id));
    for (const id of BANQUET_COMMON.qiushe.cooks) assert.ok(at1120.has(id));
    advanceTo(g, 11 * 60 + 59);
    checkYard();
    assert.ok(
      inTea(g).some(x => !at1120.has(x.id)),
      '种子 ' + seed,
    );
    advanceTo(g, 12 * 60);
    assert.deepEqual(
      inTea(g).map(x => x.id),
      ON_MAP,
    );
    assert.deepEqual(g.ask('residents'), resume(g.save()).ask('residents'));

    const waiting = resume(g.save());
    advanceTo(waiting, 15 * 60);
    assert.deepEqual(
      inTea(waiting).map(x => x.id),
      ON_MAP,
    );

    must(g, 'feast.sit', { at: TEA_FEAST_SEATS[0] });
    assert.deepEqual(
      inTea(g).map(x => x.id),
      ON_MAP,
    );
    advanceTo(g, 16 * 60);
    for (const id of QIUSHE_PLAN.workers) {
      assert.equal(villager(g, id).map, QIUSHE_AFTER[id].place);
      assert.equal(villager(g, id).doing, QIUSHE_DOING[id].after);
    }
    for (const id of BANQUET_COMMON.qiushe.cooks) assert.equal(villager(g, id).map, 'tea');
    assert.equal(g.save().version, SAVE_VERSION);
  }
});

test('五个非秋社日的各段站位与主分支一致，段尾不会提前换地方', () => {
  // 用 #152 合入后的主分支读取同一份存档，保留完整查询结果的指纹。
  const days = [
    [2, 'sunny', '1cf30d62ecb3c2d0'],
    [8, 'rain', '8eb4804ffa0921d9'],
    [18, 'fog', 'ace212cfb48a14c4'],
    [37, 'cloudy', '1cf30d62ecb3c2d0'],
    [45, 'snow', '63ca0eccf10479f5'],
  ];
  const times = [360, 539, 540, 690, 719, 720, 870, 899, 900, 1199, 1200];
  const base = newGame(42).save();
  for (const [day, weather, expected] of days) {
    const views = times.map(minute => {
      const saved = structuredClone(base);
      Object.assign(saved.state.world.clock, { day, minute });
      saved.state.world.weather.now = weather;
      return resume(saved).ask('residents');
    });
    const actual = createHash('sha256').update(JSON.stringify(views)).digest('hex');
    assert.equal(actual.slice(0, expected.length), expected, '第 ' + day + ' 天');
  }
});

test('十种秋社开局没有饭食减益，大雨走完整程花不超过五十体力', async () => {
  for (let seed = 1; seed <= 10; seed++) {
    const saved = structuredClone(harvest(seed));
    Object.assign(saved.state.world.weather, { now: 'rain', today: 'rain' });
    const g = resume(saved);
    assert.equal(g.ask('hero').energy, 100);
    assert.ok(g.ask('modifiers').list.every(m => m.from !== '饭食'));
    const last = () => g.ask('ledger').at(-1)?.seq ?? 0;
    let spent = 0;
    await harvestRoute({
      ask: g.ask,
      dispatch(type, input) {
        const prior = last();
        const out = g.dispatch(type, input);
        if (g.ask('clock').day === 38)
          for (const entry of g.ask('ledger', prior))
            if (entry.k === 'energy' && entry.d < 0) spent -= entry.d;
        return out;
      },
    });
    assert.ok(spent > 0 && spent <= 50, '种子 ' + seed + ' 花了 ' + spent + ' 体力');
  }
});

test('春日睡足后做十二件混合重活，两顿饭和一碗茶足够收工', () => {
  const base = furnished(stocked(newGame(42), { rice: 3, pork: 2, ginger: 1, log: 3, wood: 4 }));
  const saved = structuredClone(base.save());
  const w = saved.state.world;
  const who = w.player.controls;
  Object.assign(w.vitals[who], { hunger: 80, thirst: 90 });
  w.weather.tomorrow = 'sunny';
  const g = resume(saved);
  must(g, 'sleep');
  assert.equal(g.ask('clock').season, 0);
  assert.equal(g.ask('hero').energy, 100);
  assert.ok(g.ask('body').hunger >= 70);

  const till = x => must(g, 'farm.till', { ...FIELD, x, at: { ...FIELD.at, x } });
  const split = () => must(g, 'homestead', { id: 'split', at: WORKBENCH });
  for (const x of [6, 7, 8, 9]) till(x);
  must(g, 'gather', { id: 'logs', at: WOOD });
  split();
  dine(g, [meal(g, ['rice', 'pork'])]);
  must(g, 'travel.to', { to: 'tea' });
  must(g, 'tea.do', { kind: 'drink', at: atTea });
  must(g, 'travel.to', { to: 'yard' });
  split();
  dine(g, [meal(g, ['pork', 'ginger'])]);
  split();
  must(g, 'travel.to', { to: 'creek' });
  const bamboo = near('creek', 'bamboo');
  must(g, 'gather', { id: 'shoot', at: bamboo });
  must(g, 'gather', { id: 'bamboo', at: bamboo });
  assert.ok(g.ask('hero').energy > 0);
});

test('水壶满、不渴但累了可以喝茶，补十二点体力，花一文和半个钟头', () => {
  const g = newGame();
  must(g, 'travel.to', { to: 'tea' });
  const saved = structuredClone(g.save());
  const w = saved.state.world;
  const who = w.player.controls;
  w.vitals[who].thirst = 100;
  w.packs[who].items.flask = 1;
  w.packs[who].flask = 3;
  assert.equal(refused(resume(saved), 'tea.do', { kind: 'drink', at: atTea }), '不渴，喝不下了');
  w.people[who].energy = 69;
  const tired = resume(saved);
  const coins = tired.ask('home').coins;
  const minute = tired.ask('clock').minute;
  must(tired, 'tea.do', { kind: 'drink', at: atTea });
  assert.equal(tired.ask('hero').energy, 81);
  assert.equal(tired.ask('home').coins, coins - 1);
  assert.equal(tired.ask('clock').minute, minute + 30);
});
