// L2 规则：很多局一起量的村志（#72）。跑几局查行的样子、红线和复现；算数的部分拿手算的数核一遍。
// 村志只看不改：一局照常通过端口跑，量出来的数在 tools/village-stats.mjs 里算。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ON_MAP } from '../../src/content/people.js';
import { measure, runSeed, simulate } from '../../tools/village-sim.mjs';
import {
  FIELDS,
  WARM,
  HARD,
  DARK,
  quantile,
  redLines,
  staleBase,
  sceneTable,
  formatSummary,
} from '../../tools/village-stats.mjs';

import {
  wilson,
  newcombe,
  pairedNewcombe,
  zeroUpper,
  connor,
  mcnemar,
  fisher,
  holm,
} from '../../tools/stats-math.mjs';
import { expandFocus, contrast, compare, formatCompare } from '../../tools/village-compare.mjs';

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
  assert.ok(
    self.items.every(
      x =>
        (x.diff === null
          ? x.lo === null && x.hi === null
          : x.diff === 0 && x.lo <= 0 && x.hi >= 0) &&
        x.p === 1 &&
        !x.flagged,
    ),
  );
  assert.match(formatSummary(data).join('\n'), /红线：都守住了/);
  assert.match(formatCompare(self).join('\n'), /没说好看哪几项/);
});

test('村志把当天传开的闲话也记入听来的次数', () => {
  const seed = 2,
    days = 21;
  const gossip = simulate({ seed, days }).totals.deeds.gossip;
  let residentReceived = 0;
  let visitorReceived = 0;
  const { rows } = runSeed(seed, days, {
    observe(f, day) {
      if (day > days || f?.type !== 'deed.done' || f.data.id !== 'gossip') return;
      if (ON_MAP.includes(f.data.to)) residentReceived++;
      if (f.data.to.startsWith('v_')) visitorReceived++;
    },
  });
  assert.ok(residentReceived > 0 && visitorReceived > 0, '常驻和过客都听到了闲话');
  assert.equal(residentReceived + visitorReceived, gossip);
  const heard = rows.reduce((n, row) => n + row.heard, 0);
  assert.equal(heard, residentReceived, '常驻收到的闲话和 deed.done 一致');
});

test('乡邻自己了结的局面：接下的和当事的各记一格，按件只算一回，没人接的另列', () => {
  const runs = [1, 2, 3, 4, 5].map(seed => {
    const facts = [];
    const one = runSeed(seed, 42, {
      observe(f, day) {
        if (day <= 42 && f?.type === 'scene.settled') facts.push(f.data);
      },
    });
    return { one, facts };
  });
  const all = runs.flatMap(r => r.facts);
  const took = all.filter(f => f.by);
  const missed = all.filter(f => !f.by);
  assert.ok(took.length > 0 && missed.length > 0, '几个种子四十二天里有人接过，也有没人接的');
  for (const { one, facts } of runs) {
    const runTook = facts.filter(f => f.by);
    for (const id of ON_MAP)
      assert.equal(
        one.rows.filter(r => r.who === id).reduce((n, r) => n + r.sceneTook, 0),
        runTook.filter(f => f.by === id).length,
        id,
      );
    const table = [0, 1, 2].flatMap(s => sceneTable(one.seasons, s));
    assert.equal(
      table.reduce((n, x) => n + x.took, 0),
      runTook.length,
    );
    assert.equal(
      table.reduce((n, x) => n + x.missed, 0),
      facts.length - runTook.length,
    );
  }
  assert.ok(runs.some(({ one }) => one.rows.some(r => r.sceneWith > 0)));

  const data = measure({ seeds: 1, days: 1 });
  for (const r of data.rows) for (const f of FIELDS) r[f] = 0;
  data.rows[0].sceneTook = 1;
  data.rows[1].sceneWith = 1;
  data.rows[2].sceneWith = 1;
  data.seasons[0].scenes = { 'door.ferry': [1, 2] };
  const items = new Map(compare(data, data, { rounds: 20 }).items.map(x => [x.key, x]));
  assert.equal(items.get('0.warm').before, 1, '一件事牵连三个人，还是一件');
  assert.equal(items.get('0.warmTop').before, 1);
  assert.equal(items.get('0.sceneMissed').before, 2);
  assert.match(formatSummary(data).join('\n'), /door\.ferry\s+1 \/ 2/);

  assert.equal(staleBase(data), false);
  const { scenes: _, ...bare } = data.seasons[0];
  assert.equal(staleBase({ ...data, seasons: [bare] }), true, '没记局面的旧底不能拿来比');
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

test('每局一个数：整局重抽的区间与手算相同，置换和重抽都可复现', () => {
  const map = (v, start = 0) => new Map(v.map((x, i) => [i + start, x]));
  for (const [a, b, offset, diff, lo, hi] of [
    [[2, 4, 6], [2, 4, 6], 0, 0, 0, 0],
    [[2, 4, 6], [3, 5, 7], 0, 1, 1, 1],
    [[2, 4, 6], [3, 5, 9], 0, 5 / 3, 1, 3],
    [[0, 0, 0, 0], [1, -1, 1, -1], 0, 0, -1, 1],
    [[1, 3], [5, 7], 3, 4, 2, 6],
  ]) {
    const run = () => contrast(map(a), map(b, offset)),
      res = run();
    assert.equal(res.paired, offset === 0);
    assert.ok(Math.abs(res.diff - diff) < 1e-12);
    assert.deepEqual([res.lo, res.hi], [lo, hi]);
    if (!diff) assert.equal(res.p, 1);
    else if (offset === 0) assert.ok(Math.abs(res.p - 0.25) < 0.02);
    assert.deepEqual(run(), res);
  }
  const zero = Array(200).fill(0),
    five = zero.map((_, i) => +(i < 5));
  for (const [start, lo, hi] of [
    [0, 0.0525, 0.0725],
    [200, 0.051, 0.071],
  ]) {
    const { p } = contrast(map(zero), map(five, start));
    assert.ok(p >= lo && p <= hi, String(p));
  }
});

test('精确检验、得分区间、Holm 和所需对数核对独立算例', () => {
  const close = (actual, expected, tol = 1e-6) => {
    assert.equal(actual.length, expected.length);
    actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) <= tol, String(v)));
  };
  close(wilson(36, 200), [0.132946, 0.239115]);
  close(wilson(0, 200), [0, 0.018845]);
  close(wilson(4, 200), [0.007804, 0.050287]);
  close([zeroUpper(200)], [0.014867]);
  close(newcombe(48, 80, 56, 70), [0.0524, 0.3339], 0.00005);
  close(newcombe(0, 29, 5, 56), [-0.0381, 0.1926], 0.00005);
  close(pairedNewcombe(0, 0, 4, 196), [-0.002447, 0.050287]);
  close(pairedNewcombe(30, 10, 20, 140), [-0.003482, 0.103978]);
  close(
    [mcnemar(0, 4), mcnemar(10, 20), fisher(0, 200, 4, 200), fisher(36, 200, 49, 200)],
    [0.125, 0.098737, 0.123123, 0.142172],
  );
  close(holm([0.01, 0.04, 0.03]), [0.03, 0.06, 0.06]);
  assert.deepEqual([0.1, 0.2, 0.04].map(connor), [312, 626, null]);
});

test('关注项按输入顺序展开、去重，错误名字立即拒绝', () => {
  const meta = { days: 42, seasonDays: 14 };
  assert.deepEqual(expandFocus('dark,borrow,2.borrow', meta), [
    'dark',
    '0.borrow',
    '1.borrow',
    '2.borrow',
  ]);
  assert.deepEqual(expandFocus('2.borrow', meta), ['2.borrow']);
  assert.throws(() => expandFocus('nope', meta), /可用.*borrow/);
});

test('按件合并镜像，分母为零留空；比值先加总再相除', () => {
  const data = measure({ seeds: 2, days: 1 });
  for (const r of data.rows) for (const f of FIELDS) r[f] = 0;
  const row = data.rows[0],
    other = data.rows.find(r => r.seed !== row.seed);
  Object.assign(row, { borrow: 1, lend: 1, relief: 2, reliefGot: 2, chat: 1 });
  Object.assign(other, { hopeDone: 3, treat: 4 });
  const run = () => compare(data, data, { rounds: 100, focus: ['0.take', '0.borrow'] });
  const get = key => run().items.find(x => x.key === key);
  assert.equal(get('0.lend'), undefined);
  assert.equal(get('0.borrow').before, 0.5);
  assert.equal(get('0.warm').before, 2.5);
  assert.equal(get('0.warmTop').before, 0.6);
  assert.equal(get('0.chatShare').before, 0.2);
  assert.deepEqual(
    run()
      .items.slice(0, 2)
      .map(x => x.key),
    ['0.take', '0.borrow'],
  );
  assert.match(formatCompare(run()).join('\n'), /welshRate 分母为 0/);
  row.lend++;
  assert.match(formatCompare(run()).join('\n'), /镜像不符.*借钱.*2 季/);
  row.borrow = 0;
  assert.equal(get('welshRate').before, null);
  assert.equal(get('welshRate').p, 1);
});
