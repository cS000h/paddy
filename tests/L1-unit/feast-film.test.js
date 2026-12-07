import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BANQUET_STAGE,
  HERO_BITE,
  REASON_MARKS,
  STAGE_HERO_GIVEN,
  STAGE_PASS,
  STAGE_TEXT,
  STAGE_URGE,
} from '../../src/content/feast-stage.js';
import { feastPlates } from '../../src/art/feast-table.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { feastFilm } from '../../src/world/feast-film.js';
import { createGame } from '../../src/port/game.js';
import { bestFire, must, newGame, settle, stocked, STOVE } from '../helpers.js';

const { x: cx, y: cy } = TEA_FEAST_CENTER;

function baseScenario() {
  const seats = [
    { id: 'shi', seat: 0, ...TEA_FEAST_SEATS[0] },
    { id: 'hero', seat: 1, ...TEA_FEAST_SEATS[1] },
    { id: 'gui', seat: 2, ...TEA_FEAST_SEATS[2] },
    { id: 'aman', seat: 4, ...TEA_FEAST_SEATS[4] },
  ];
  const dishes = [
    { id: -1, by: 'shi', name: '社饭', base: '社饭', quality: 'good', portions: 4, common: true },
    { id: -2, by: 'gui', name: '栗子焖鸡', base: '栗子焖鸡', quality: 'good', portions: 4 },
    {
      id: 10,
      by: 'hero',
      name: '炒青菜',
      base: '炒青菜',
      quality: 'great',
      portions: 2,
      fits: true,
    },
  ];
  const points = new Map([
    [-1, { x: cx, y: cy - 5 }], // ~54 from seat 1, ~33 from seat 0, ~50 from seat 4
    [-2, { x: cx + feastPlates[2][0], y: cy + feastPlates[2][1] }], // (217, 148): ~17 from seat 2, ~76 from seat 1
    [10, { x: cx + feastPlates[5][0], y: cy + feastPlates[5][1] }], // (163, 173): ~32 from seat 1
  ]);
  const result = {
    meals: {
      shi: [
        { id: 10, by: 'hero', name: '炒青菜' },
        { id: -1, by: 'shi', name: '社饭' },
      ],
      gui: [
        { id: -2, by: 'gui', name: '栗子焖鸡' },
        { id: 10, by: 'hero', name: '炒青菜' },
      ],
      aman: [
        { id: -2, by: 'gui', name: '栗子焖鸡' },
        { id: -1, by: 'shi', name: '社饭' },
      ],
    },
    eaten: [
      { id: -2, by: 'gui', name: '栗子焖鸡', fits: false },
      { id: -1, by: 'shi', name: '社饭', fits: true },
    ],
    reactions: [
      { by: 'shi', name: '炒青菜', kind: 'praise', line: '炒青菜很清口。' },
      { by: 'gui', name: '炒青菜', kind: 'praise', line: '这青菜火候刚好。' },
    ],
    firstEmpty: { id: 10, by: 'hero', name: '炒青菜' },
    favorite: { by: 'shi', name: '炒青菜', kind: 'praise', line: '炒青菜很清口。' },
  };
  const tastes = [
    { by: 'shi', id: 10, kind: 'praise', reason: 'fits' },
    { by: 'gui', id: -2, kind: 'praise', reason: 'praise' },
    { by: 'aman', id: -2, kind: 'praise', reason: 'favorite' },
    { by: 'shi', id: -1, kind: 'praise', reason: 'fresh' },
    { by: 'gui', id: 10, kind: 'praise', reason: 'praise' },
    { by: 'aman', id: -1, kind: 'praise', reason: 'plain' },
  ];
  return {
    result,
    tastes,
    reactions: result.reactions,
    dishes,
    seats,
    dishPoint: id => points.get(id) ?? null,
    hero: 'hero',
    day: 39,
  };
}

test('同一输入产生完全一致的 segments 与 total', () => {
  const input = baseScenario();
  const a = feastFilm(input);
  const b = feastFilm(input);
  assert.deepEqual(a, b);
  assert.deepEqual(
    a.bites.map(x => [x.who, x.id]),
    a.segments.filter(s => s.kind === 'bite').map(s => [s.who, s.id]),
  );
  assert.equal(a.segments[0].kind, 'raise');
  assert.equal(a.segments[0].line, STAGE_TEXT.toast);
  assert.equal(a.segments.at(-1).kind, 'close');
  assert.equal(a.segments.at(-1).line, '炒青菜很清口。');
});

test('近夹远递按距离与最近已坐下者判断，未坐下的人不会被选来递菜', () => {
  const seat1 = { id: 'hero', seat: 1, ...TEA_FEAST_SEATS[1] }; // (167, 205)
  const seat3 = { id: 'aman', seat: 3, ...TEA_FEAST_SEATS[3] }; // (136, 167) 距 p2=83
  // p2=(217, 148): seat 2 (gui) 仅 17px，但 gui 不在 seats 里；已坐下的只有 hero(76px) 和 aman(83px)
  const p2 = { x: cx + feastPlates[2][0], y: cy + feastPlates[2][1] };
  const input = {
    result: {
      meals: { aman: [{ id: -2, by: 'gui', name: '栗子焖鸡' }] },
      eaten: [{ id: -2, by: 'gui', name: '栗子焖鸡' }],
      reactions: [],
      firstEmpty: null,
      favorite: null,
    },
    tastes: [{ by: 'aman', id: -2, kind: 'praise', reason: 'praise' }],
    dishes: [{ id: -2, by: 'gui', name: '栗子焖鸡', quality: 'good', portions: 4 }],
    seats: [seat1, seat3],
    dishPoint: () => p2,
    hero: 'hero',
    day: 39,
  };
  const film = feastFilm(input);
  const bites = film.segments.filter(s => s.kind === 'bite');
  assert.equal(bites[0].from, 'hero');
  assert.notEqual(bites[0].from, 'gui');
  // hero 距 p2 为 76 > reach，已坐下的最近者是 hero 自己，不再找别人递
  assert.equal(bites[1].from, undefined);
  assert.equal(bites[1].pose, 'reach');

  // 让 gui 落座后，gui 成为最近已坐下者（17px）替 hero 递菜，且因 gui 是带菜人而说出 STAGE_URGE
  const withGui = feastFilm({
    ...input,
    seats: [seat1, seat3, { id: 'gui', seat: 2, ...TEA_FEAST_SEATS[2] }],
  });
  const guiBites = withGui.segments.filter(s => s.kind === 'bite');
  assert.equal(guiBites[1].from, 'gui');
  assert.equal(guiBites[1].passLine, STAGE_URGE.gui);
});

test('劝菜仅在递菜人即带菜人时出现，否则用 STAGE_PASS 或 STAGE_HERO_GIVEN', () => {
  const input = baseScenario();
  // shi 坐在 0 号位替 hero 递 gui 带来的 -2？把 dish -2 设在 p0（shi 仅 20px，hero 52px，让 p1 离 hero 67px、离 shi 18px）
  const p1 = { x: cx + feastPlates[1][0], y: cy + feastPlates[1][1] };
  const film = feastFilm({
    ...input,
    result: {
      meals: {
        gui: [{ id: -3, by: 'zhou', name: '红烧鱼' }],
        shi: [],
        aman: [],
      },
      eaten: [{ id: -3, by: 'zhou', name: '红烧鱼' }],
      reactions: [],
      firstEmpty: null,
      favorite: null,
    },
    dishes: [{ id: -3, by: 'zhou', name: '红烧鱼', quality: 'good', portions: 4 }],
    seats: [
      { id: 'shi', seat: 0, ...TEA_FEAST_SEATS[0] },
      { id: 'hero', seat: 1, ...TEA_FEAST_SEATS[1] },
      { id: 'gui', seat: 5, ...TEA_FEAST_SEATS[5] }, // 离 p1 75px，由 shi(18px) 递
    ],
    dishPoint: () => p1,
  });
  const bites = film.segments.filter(s => s.kind === 'bite');
  assert.equal(bites[0].from, 'shi');
  assert.equal(bites[0].line, STAGE_PASS.shi);
  assert.equal(bites[1].from, 'shi');
  assert.ok(STAGE_HERO_GIVEN.includes(bites[1].passLine));
});

test('碰筷仅在同一轮同一盘之间触发，且全场最多 2 次', () => {
  const seats = [
    { id: 'shi', seat: 0, ...TEA_FEAST_SEATS[0] },
    { id: 'gui', seat: 2, ...TEA_FEAST_SEATS[2] },
    { id: 'aman', seat: 3, ...TEA_FEAST_SEATS[3] },
    { id: 'qiao', seat: 4, ...TEA_FEAST_SEATS[4] },
    { id: 'zhou', seat: 5, ...TEA_FEAST_SEATS[5] },
    { id: 'yun', seat: 6, ...TEA_FEAST_SEATS[6] },
    { id: 'hero', seat: 1, ...TEA_FEAST_SEATS[1] },
  ];
  const dishes = [
    { id: -1, by: 'shi', name: '社饭', quality: 'good', portions: 6, common: true },
    { id: -2, by: 'gui', name: '栗子焖鸡', quality: 'good', portions: 6 },
    { id: -3, by: 'aman', name: '蛋炒饭', quality: 'good', portions: 6 },
  ];
  const result = {
    meals: {
      shi: [{ id: -1 }, { id: -2 }],
      gui: [{ id: -1 }, { id: -2 }], // 轮0 碰 -1 (第1次), 轮1 碰 -2 (第2次)
      aman: [{ id: -3 }, { id: -3 }],
      qiao: [{ id: -3 }, { id: -3 }], // 轮0 碰 -3 若继续应被上限 2 截住；先设轮0 两次碰筷+轮1 两次
      zhou: [{ id: -1 }, { id: -1 }],
      yun: [{ id: -2 }, { id: -3 }],
    },
    eaten: [{ id: -2 }, { id: -1 }], // 轮0 hero 也吃 -2，若轮1再碰超过2次应不再演
    reactions: [],
    firstEmpty: null,
    favorite: null,
  };
  const film = feastFilm({
    result,
    tastes: [],
    dishes,
    seats,
    dishPoint: () => null,
    hero: 'hero',
  });
  const clinks = film.segments.filter(s => s.clink);
  assert.equal(clinks.length, 2);
  assert.equal(clinks[0].who, 'gui');
  assert.equal(clinks[0].clinkWith, 'shi');
  // 每口都能在 result.meals / eaten 里找到
  for (const s of film.segments.filter(seg => seg.kind === 'bite')) {
    const list = s.who === 'hero' ? result.eaten : result.meals[s.who];
    assert.ok(list.some(m => m.id === s.id));
  }
});

test('tastes 对不上时不冒记号且不抛错；主角原因优先级与兜底正确', () => {
  const seats = [
    { id: 'shi', seat: 0, ...TEA_FEAST_SEATS[0] },
    { id: 'hero', seat: 1, ...TEA_FEAST_SEATS[1] },
  ];
  const dishes = [
    { id: 1, by: 'shi', name: '生菜', quality: 'raw', fresh: true, fits: true, portions: 4 },
    { id: 2, by: 'shi', name: '新米饭', quality: 'plain', fresh: true, fits: true, portions: 4 },
    { id: 3, by: 'gui', name: '社糕', quality: 'plain', fresh: false, fits: true, portions: 4 },
    { id: 4, by: 'aman', name: '好菜', quality: 'great', fresh: false, fits: false, portions: 4 },
    { id: 5, by: 'zhou', name: '家常菜', quality: 'plain', fresh: false, fits: false, portions: 4 },
  ];
  const film = feastFilm({
    result: {
      meals: { shi: [{ id: 1 }] },
      eaten: [
        { id: 1, fits: true },
        { id: 2, fits: true },
        { id: 3, fits: true },
        { id: 4, fits: false },
        { id: 5, fits: false },
        { id: 999, fits: false }, // 查不到的 id
      ],
      reactions: [],
      firstEmpty: null,
      favorite: null,
    },
    tastes: [{ by: 'gui', id: 1, reason: 'praise' }], // 与 shi 对不上
    dishes,
    seats,
    dishPoint: () => null,
    hero: 'hero',
    day: 10,
  });
  const bites = film.segments.filter(s => s.kind === 'bite');
  assert.equal(bites[0].mark, undefined);
  const heroBites = bites.filter(s => s.who === 'hero');
  assert.ok(HERO_BITE.first.includes(heroBites[0].line));
  assert.equal(heroBites[0].mark, REASON_MARKS.bad);
  assert.ok(HERO_BITE.fresh.includes(heroBites[1].line));
  assert.equal(heroBites[1].mark, REASON_MARKS.fresh);
  assert.ok(HERO_BITE.fits.includes(heroBites[2].line));
  assert.equal(heroBites[2].mark, REASON_MARKS.fits);
  assert.ok(HERO_BITE.praise.includes(heroBites[3].line));
  assert.equal(heroBites[3].mark, REASON_MARKS.praise);
  assert.ok(HERO_BITE.plain.includes(heroBites[4].line));
  assert.equal(heroBites[4].mark, 'note');
  assert.equal(heroBites[5].mark, undefined);
  assert.equal(heroBites[5].line, undefined);
  for (const list of Object.values(HERO_BITE)) {
    for (const line of list) assert.ok(line.length <= 8, `${line} 超过 8 字`);
  }
});

test('见底段落在份数降到 0 后插入；无 firstEmpty 或无 favorite 时分别省略', () => {
  const input = baseScenario();
  const film = feastFilm(input);
  const emptyIdx = film.segments.findIndex(s => s.kind === 'empty');
  assert.ok(emptyIdx > 1);
  // empty 之前，id=10 应已被吃 2 次（portions=2 归零）
  const bitesBefore = film.segments
    .slice(0, emptyIdx)
    .filter(s => s.kind === 'bite' && s.id === 10);
  assert.equal(bitesBefore.length, 2);
  assert.equal(film.segments[emptyIdx].line, STAGE_TEXT.firstEmpty.replace('{dish}', '炒青菜'));

  const bare = feastFilm({
    ...input,
    result: { ...input.result, firstEmpty: null, favorite: null },
  });
  assert.equal(
    bare.segments.some(s => s.kind === 'empty'),
    false,
  );
  assert.equal(bare.segments.at(-1).line, undefined);
});

test('7 人坐满每人两口时全程时长落在 11000–15000 之间', () => {
  let g = newGame(42);
  settle(g);
  while (g.ask('clock').day < 38) must(g, 'sleep');
  g = stocked(g, { newRice: 4, pork: 4, ginger: 4, wood: 8 });
  const recipe = { items: ['newRice', 'pork', 'ginger'], method: 'stew', servings: 3, at: STOVE };
  must(g, 'cook', { ...recipe, log: bestFire(g, recipe) });
  const dish = g.ask('kitchen', STOVE).dishes.at(-1);
  must(g, 'pot.carry', { pot: dish.pot, at: STOVE });
  must(g, 'travel.to', { to: 'tea' });
  while (g.ask('clock').minute < 720) {
    must(g, 'clock.advance', { minutes: Math.min(120, 720 - g.ask('clock').minute) });
  }
  const at = TEA_FEAST_SEATS[1];
  must(g, 'feast.put', { id: g.ask('table').hands[0].id, at });
  const sat = g.dispatch('feast.sit', { at });
  assert.equal(sat.ok, true, sat.reason);
  const satEvent = sat.facts.find(f => f.type === 'feast.sat').data;
  const banquet = g.ask('banquet', at);
  const seats = banquet.seats.map(s => ({ ...s, ...TEA_FEAST_SEATS[s.seat] }));
  assert.equal(seats.length, 7);
  const pts = new Map();
  let plateIdx = 0;
  for (const d of banquet.dishes) {
    if (d.common) pts.set(d.id, { x: cx, y: cy - 5 });
    else {
      const [dx, dy] = feastPlates[plateIdx++];
      pts.set(d.id, { x: cx + dx, y: cy + dy });
    }
  }
  const film = feastFilm({
    result: banquet.result,
    tastes: satEvent.tastes,
    reactions: satEvent.reactions,
    dishes: banquet.dishes,
    seats,
    dishPoint: id => pts.get(id) ?? null,
    hero: satEvent.who,
    day: satEvent.day,
  });
  assert.ok(
    film.total >= 11000 && film.total <= 15000,
    `满席总时长应为 11000–15000ms，实际 ${film.total}`,
  );
});
