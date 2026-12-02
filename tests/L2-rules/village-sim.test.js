// L2 规则：很多局一起量的村志（#72）。跑几局查行的样子、红线和复现；算数的部分拿手算的数核一遍。
// 村志只看不改：一局照常通过端口跑，量出来的数在 tools/village-stats.mjs 里算。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ON_MAP } from '../../src/content/people.js';
import { measure } from '../../tools/village-sim.mjs';
import {
  FIELDS,
  WARM,
  HARD,
  DARK,
  quantile,
  contrast,
  compare,
  redLines,
  formatSummary,
  formatCompare,
} from '../../tools/village-stats.mjs';

const bySeed = o => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const sumOf = (r, list) => list.reduce((n, f) => n + r[f], 0);

test('「有事」两类：清单不重叠、都是记下的数，闲聊、送吃的、躲清静、盼头进一段、闲话两类都不算', () => {
  assert.equal(new Set([...WARM, ...HARD]).size, WARM.length + HARD.length);
  for (const f of [...WARM, ...HARD]) assert.ok(FIELDS.includes(f), f);
  for (const f of DARK) assert.ok(HARD.includes(f), `暗线的${f}算拮据摩擦类`);
  for (const f of ['chat', 'treat', 'withdraw', 'hopeStage', 'heard', 'spreadAbout'])
    assert.ok(!WARM.includes(f) && !HARD.includes(f), f);
});

test('3 个种子 × 14 天：行的样子对、红线都守住、同一种子跑两遍事实一样、和自己比每项差 0', () => {
  const data = measure({ seeds: 3, days: 14 });
  assert.deepEqual(data.meta, { seeds: 3, from: 1, days: 14, seasonDays: 14, again: true });
  assert.deepEqual(data.problems, []);
  assert.deepEqual(Object.keys(data.hashes), ['1', '2', '3']);
  assert.equal(data.rows.length, 3 * ON_MAP.length);
  for (const r of data.rows) {
    for (const f of FIELDS)
      assert.ok(Number.isInteger(r[f]) && r[f] >= 0, `种子 ${r.seed} ${r.who} 的 ${f}`);
    assert.equal(r.warm, sumOf(r, WARM));
    assert.equal(r.hard, sumOf(r, HARD));
    assert.ok(r.maxStress >= 0 && r.maxStress <= 100);
    assert.ok(r.days60 <= r.days30 && r.days30 <= 14);
    assert.ok(r.coinsMin >= 0 && r.coinsMin <= r.coinsEnd);
  }
  assert.equal(data.seasons.length, 3);
  for (const x of data.seasons) {
    const mine = data.rows.filter(r => r.seed === x.seed);
    assert.equal(
      x.allSixWarm,
      ON_MAP.every(id => mine.some(r => r.who === id && r.warm > 0)),
    );
    assert.equal(
      x.allSixHard,
      ON_MAP.every(id => mine.some(r => r.who === id && r.hard > 0)),
    );
    assert.ok(x.wetDays >= 0 && x.wetDays <= 14);
    assert.ok(x.ties30 <= x.ties15 && x.ties15 <= ON_MAP.length * (ON_MAP.length - 1));
    assert.ok(x.chatHHI > 0 && x.chatHHI <= 1);
    assert.ok(mine.reduce((n, r) => n + r.chat, 0) > 30, '一季里天天有人闲聊');
  }
  const self = compare(data, data);
  assert.ok(self.paired);
  assert.ok(self.items.every(x => x.diff === 0 && x.lo === 0 && x.hi === 0 && !x.flagged));
  assert.match(formatSummary(data).join('\n'), /红线：都守住了/);
  assert.match(formatCompare(self).join('\n'), /★ 0 项/);
});

test('红线查得出来：厚道的人拿了、上门借钱隔不到 7 天、钱出负数、心烦出界', () => {
  const rows = [
    { seed: 9, season: 0, who: 'shi', take: 0 },
    { seed: 9, season: 0, who: 'aman', take: 2 },
  ];
  const fine = {
    honest: ['shi'],
    asks: [4, 11],
    coins: { n: 0, house: 'gui', day: 3 },
    stress: { lo: 0, hi: 100 },
  };
  assert.deepEqual(
    redLines({ seed: 9, rows, watch: fine }),
    [],
    '隔满 7 天、钱到 0、心烦到 100 不算破',
  );
  const bad = {
    honest: ['shi', 'aman'],
    asks: [4, 11, 17],
    coins: { n: -3, house: 'gui', day: 5 },
    stress: { lo: -1, hi: 100 },
  };
  const got = redLines({ seed: 9, rows, watch: bad });
  assert.equal(got.length, 4);
  assert.match(got[0], /厚道的阿满顺手拿了 2 回/);
  assert.match(got[1], /第 11 天和第 17 天.*只隔 6 天/);
  assert.match(got[2], /第 5 天桂嫂家的钱是 -3 文/);
  assert.match(got[3], /心烦出了 0–100/);
});

test('分位数照底数的取法：排好序取第 ⌊p·n⌋ 个，不动原来的数', () => {
  const ten = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  assert.deepEqual(
    [0.1, 0.5, 0.9].map(p => quantile(ten, p)),
    [2, 6, 10],
  );
  assert.equal(quantile([5, 1, 4, 2, 3], 0.5), 3);
  assert.equal(quantile([7], 0.9), 7);
  assert.deepEqual(ten, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
});

test('改前改后：差和 95% 区间对得上手算的数，同样的输入每回一样', () => {
  const before = bySeed({ 1: 2, 2: 4, 3: 6 });
  // 一模一样：差 0，区间 [0, 0]，不标
  assert.deepEqual(contrast(before, before), {
    paired: true,
    before: 4,
    after: 4,
    diff: 0,
    lo: 0,
    hi: 0,
    flagged: false,
  });
  // 每个种子都多 1：怎么重抽差都是 1，区间收成 [1, 1]，标出来
  assert.deepEqual(contrast(before, bySeed({ 1: 3, 2: 5, 3: 7 })), {
    paired: true,
    before: 4,
    after: 5,
    diff: 1,
    lo: 1,
    hi: 1,
    flagged: true,
  });
  // 差是 1、1、3，均值 5/3。重抽三个全是 1 的机会 (2/3)³ ≈ 30%，全是 3 的 (1/3)³ ≈ 3.7%，
  // 都多过 2.5%，所以区间正好是 [1, 3]
  const mixed = contrast(before, bySeed({ 1: 3, 2: 5, 3: 9 }));
  assert.equal(mixed.diff, 5 / 3);
  assert.deepEqual([mixed.lo, mixed.hi, mixed.flagged], [1, 3, true]);
  assert.deepEqual(contrast(before, bySeed({ 1: 3, 2: 5, 3: 9 })), mixed);
  // 差是 +1、−1、+1、−1，均值 0。四个全抽到同一边的机会各 1/16 ≈ 6%，区间 [−1, 1]，不标
  const noise = contrast(bySeed({ 1: 0, 2: 0, 3: 0, 4: 0 }), bySeed({ 1: 1, 2: -1, 3: 1, 4: -1 }));
  assert.deepEqual([noise.diff, noise.lo, noise.hi, noise.flagged], [0, -1, 1, false]);
  // 不是同一批种子，两边各自重抽：改前 1、3，改后 5、7，均值差 4。
  // 改前抽到两个 3、改后抽到两个 5 的机会 1/16，差最小 2；反过来最大 6，区间 [2, 6]
  assert.deepEqual(contrast(bySeed({ 1: 1, 2: 3 }), bySeed({ 3: 5, 4: 7 })), {
    paired: false,
    before: 2,
    after: 6,
    diff: 4,
    lo: 2,
    hi: 6,
    flagged: true,
  });
});
