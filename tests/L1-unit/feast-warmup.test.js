import assert from 'node:assert/strict';
import test from 'node:test';
import { BANQUET_STAGE } from '../../src/content/feast-stage.js';
import { tea, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { walkable } from '../../src/content/maps/index.js';
import { warmupCues, welcomeCue } from '../../src/world/feast-warmup.js';

test('嘴馋记号仅针对已落座且桌上有其最爱菜的村民，按座位错开且同人间隔不低于 8 秒', () => {
  // shi 最爱「土豆炖豆子」，gui 最爱「青菜蛋花汤」，aman 最爱「蛋炒饭」
  const seats = [
    { id: 'shi', seat: 0 },
    { id: 'gui', seat: 2 },
    { id: 'aman', seat: 4 },
  ];
  const dishes = [
    { base: '土豆炖豆子', left: 3 },
    { base: '蛋炒饭', left: 2 },
    { base: '青菜蛋花汤', left: 0 }, // 吃空的不算
  ];

  // now = 0：只触发第 0 席（phase=0），不触发第 4 席（phase=3600），也不会给已空盘的 gui 冒记号
  const atZero = warmupCues({ seats, dishes, now: 0, last: new Map() });
  assert.deepEqual(atZero, [{ who: 'shi', kind: 'note', seat: 0 }]);

  // 推进到 4000ms，记下 shi 在 0ms 冒过：shi 未满 8000ms 间隔不再冒，aman 到相位 3600ms 冒出
  const last = new Map([['shi', 0]]);
  const atFourSec = warmupCues({ seats, dishes, now: 4000, last });
  assert.deepEqual(atFourSec, [{ who: 'aman', kind: 'note', seat: 4 }]);

  // 未满 warmupGap 不再冒
  last.set('aman', 4000);
  assert.deepEqual(warmupCues({ seats, dishes, now: 7999, last }), []);

  // 刚满 BANQUET_STAGE.warmupGap（8000ms）后再次冒出 shi
  assert.deepEqual(warmupCues({ seats, dishes, now: BANQUET_STAGE.warmupGap, last }), [
    { who: 'shi', kind: 'note', seat: 0 },
  ]);
});

test('选盘和放映期间（quiet = true）暖场记号输出为空', () => {
  const seats = [{ id: 'shi', seat: 0 }];
  const dishes = [{ base: '土豆炖豆子', left: 3 }];
  assert.deepEqual(warmupCues({ seats, dishes, now: 9000, last: new Map(), quiet: true }), []);
});

const greeting = {
  open: true,
  quiet: false,
  sat: false,
  // 站在南侧凳子外一格的路上，距椭圆中心已超出旧的三格阈值。
  player: { px: 13 * 16 + 8, py: 14 * 16 + 13 },
  seats: [
    { id: 'shi', ...TEA_FEAST_SEATS[0] },
    { id: 'gui', ...TEA_FEAST_SEATS[6] },
  ],
  hands: 0,
  minute: 13 * 60 - 1,
  now: 0,
};
const unvisited = { near: false, last: -Infinity };

test('走近长桌由最近落座的人招呼，按钟点和手里的菜选 early、late 或 dish', () => {
  assert.ok(walkable(tea, 13, 14));
  for (const [kind, patch] of [
    ['early', {}],
    ['late', { minute: 13 * 60 }],
    ['dish', { minute: 13 * 60, hands: 1 }],
  ]) {
    assert.deepEqual(welcomeCue({ ...greeting, ...patch }, unvisited).cue, { who: 'gui', kind });
  }
  for (const patch of [{ open: false }, { sat: true }, { quiet: true }])
    assert.equal(welcomeCue({ ...greeting, ...patch }, unvisited).cue, undefined);
});

test('一次走近只说一句，再走近也至少隔三十秒', () => {
  const first = welcomeCue(greeting, unvisited);
  assert.equal(first.cue.who, 'gui');
  assert.equal(welcomeCue({ ...greeting, now: 60000 }, first.state).cue, undefined);
  const away = { ...greeting, player: { px: 90, py: 90 } };
  const left = welcomeCue({ ...away, now: 1000 }, first.state);
  const early = welcomeCue({ ...greeting, now: 29999 }, left.state);
  assert.equal(early.cue, undefined);
  const leftAgain = welcomeCue({ ...away, now: 29999 }, early.state);
  assert.equal(welcomeCue({ ...greeting, now: 30000 }, leftAgain.state).cue.who, 'gui');
});
