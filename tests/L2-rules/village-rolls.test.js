// L2 规则：村里的随机钉在开局种子上（#73）。
// 你这边每抽一次签（钓鱼、翻找、局面里掷检定），存档里的随机数 meta.seed 就往前走一格。
// 村里拿主意（开销、借还、接济、做事、盼头、心烦、局面）只认开局种子 meta.root，
// 所以傍晚存的档把 meta.seed 换掉，第二天清早村里的事一样不差。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { DEEDS } from '../../src/content/deeds.js';
import { ON_MAP } from '../../src/content/people.js';
import { deedRoll, noOf } from '../../src/sim/deed-rolls.js';
import { STREAM, roll } from '../../src/sim/streams.js';
import { CALENDAR } from '../../src/content/calendar.js';
import { newGame, must, settle } from '../helpers.js';

const SEED = 73;
/** 比的那几天傍晚：三季都有，避开每季最后一天（换季那天清早天气可能重抽，天气还跟着 meta.seed 走）。 */
const EVENINGS = [1, 3, 6, 9, 13, 17, 22, 26, 33, 40];
/** 每季最后一天傍晚：只比换季时定下的天时和各户年景，它们只看上一季的天气和开局种子。 */
const SEASON_ENDS = [CALENDAR.seasonDays, CALENDAR.seasonDays * 2];

/** 一个钟头一个钟头地过到晚上八点，和村志（tools/village-sim.mjs）一样：主角什么也不做。 */
function toEvening(game) {
  while (!game.ask('clock').stopped && game.ask('clock').minute < 20 * 60)
    must(game, 'clock.advance', { minutes: CALENDAR.tickMinutes * 6 });
}

/** 用同一份存档的天气和村况，只替换可被玩家操作扰动的 meta.seed。 */
function load(saved, seed, tomorrow = saved.state.world.weather.tomorrow) {
  const copy = structuredClone(saved);
  copy.state.world.weather.tomorrow = tomorrow;
  copy.state.world.meta.seed = seed;
  return createGame({ saved: copy, debug: process.env.DAO_STRICT === '1' });
}

/** 村里的事在事实里的前缀：家底、借还、做事（接济、顺手拿也在里头）、天时、盼头、心烦、局面。 */
const VILLAGE_FACT = /^(purse|debt|deed|almanac|hope|stress|scene)\./;
const LABEL = {
  facts: '村里出的事',
  purses: '各户的钱',
  debts: '欠账',
  deeds: '村民做的事',
  hopes: '盼头',
  vexes: '心烦的缘由',
  scenes: '局面',
  almanac: '天时',
  stress: '心烦',
};

/** 睡到第二天清早，返回村里出的事（类型和内容）和存档里村里的那几块。 */
function dawn(game) {
  const out = game.dispatch('sleep', {});
  assert.equal(out.ok, true, out.reason);
  const w = game.save().state.world;
  const { code, temperature } = game.ask('weather');
  return {
    weather: { ...w.weather, code, temperature },
    moods: w.moods,
    seed: w.meta.seed,
    facts: out.facts.filter(f => VILLAGE_FACT.test(f.type)).map(f => [f.type, f.data]),
    purses: w.purses,
    debts: w.debts,
    deeds: w.deeds,
    hopes: w.hopes,
    vexes: w.vexes,
    scenes: w.scenes,
    almanac: w.almanac,
    stress: Object.fromEntries(Object.entries(w.persona).map(([id, p]) => [id, p.stress])),
  };
}

/** 换季那天清早定下的：天时、各户年景。 */
const seasonStart = x => ({
  year: x.almanac.year,
  facts: x.facts.filter(([type]) => type === 'almanac.year' || type === 'purse.fortune'),
});

test('傍晚存的档换掉存档里的随机数，第二天清早村里的事一样不差', () => {
  assert.ok(
    EVENINGS.every(d => d % CALENDAR.seasonDays !== 0),
    '比的日子要避开每季最后一天',
  );
  const game = newGame(SEED);
  settle(game);
  let fortunes = 0;
  for (let day = 1; day <= Math.max(...EVENINGS, ...SEASON_ENDS); day++) {
    toEvening(game);
    if (EVENINGS.includes(day) || SEASON_ENDS.includes(day)) {
      const saved = game.save();
      // 两份存档用同一个预报。固定种子让清早的天色、预报和乡邻心情一致，
      // 同时保持不同的随机数状态，不按结果在运行中重抽。换季只对照上一季的年景。
      const tomorrow = EVENINGS.includes(day) ? 'cloudy' : undefined;
      const a = dawn(load(saved, 3117, tomorrow));
      const b = dawn(load(saved, 166045, tomorrow));
      assert.notEqual(b.seed, a.seed, '两份存档的随机数状态仍须不同');
      if (EVENINGS.includes(day)) {
        assert.deepEqual(b.weather, a.weather, '对照清早要有相同的天气');
        assert.deepEqual(b.moods, a.moods, '对照清早要有相同的乡邻心情');
      }
      if (SEASON_ENDS.includes(day)) {
        const was = seasonStart(a);
        fortunes += was.facts.length;
        assert.deepEqual(seasonStart(b), was, `第 ${day} 天傍晚存的档：换季定下的天时、年景不一样`);
      } else
        for (const k of Object.keys(LABEL))
          assert.deepEqual(b[k], a[k], `第 ${day} 天傍晚存的档：第二天清早${LABEL[k]}不一样`);
    }
    must(game, 'sleep');
  }
  assert.ok(fortunes > 0, '换季那天清早各户定了年景');
});

test('开局种子记在存档里一直不变；同一个种子开两局、发同样的命令，存档一样', () => {
  const run = () => {
    const g = newGame(SEED);
    settle(g);
    for (let day = 1; day <= 3; day++) {
      toEvening(g);
      must(g, 'sleep');
    }
    return g.save();
  };
  const once = run();
  assert.equal(once.state.world.meta.root, SEED);
  assert.notEqual(once.state.world.meta.seed, SEED, '这几天里存档的随机数抽过');
  assert.deepEqual(run(), once);
});

test('没有过客时，日内和每周的每一签与旧编号逐项相同', () => {
  const w = structuredClone(createGame({ seed: SEED }).save().state.world);
  const [visitor] = w.visitors.active;
  w.visitors.active = [];
  for (const [i, id] of Object.keys(DEEDS).entries()) {
    for (const [actorIndex, a] of ON_MAP.entries()) {
      for (const [targetIndex, b] of [null, ...ON_MAP, 'hero'].entries()) {
        for (const day of [1, 8, 42]) {
          const times =
            id === 'lend' ? [[Math.floor((day - 1) / 7)]] : [0, 1, 2, 3].map(slot => [day, slot]);
          for (const when of times) {
            const old = roll(w, STREAM.deedJitter, ...when, actorIndex, i, targetIndex);
            assert.equal(deedRoll(w, when, a, id, b), old);
          }
        }
      }
    }
  }
  w.visitors.active.push(visitor);
  const [a] = ON_MAP;
  const when = [1, 2];
  assert.equal(noOf(w, visitor.id), visitor.no);
  assert.equal(
    deedRoll(w, when, visitor.id, 'chat', a),
    roll(w, STREAM.deedJitter, ...when, visitor.no - 1, 0, 1),
  );
  assert.equal(
    deedRoll(w, when, a, 'chat', visitor.id),
    roll(w, STREAM.deedJitter, ...when, 0, 0, visitor.no),
  );
});
