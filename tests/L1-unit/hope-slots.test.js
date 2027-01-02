// L1-54 盼头提案（#254）：模型能补写的「具体盼什么」只收中文和常用标点、限长、不提村民名；
// 槽位最多六条、缺字段/越界/多写字段都拒；预排次日槽不重抽、不改已有槽；锁定后按序接进盼头并清干净。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../../src/port/game.js';
import { HOPES, HOPE_LIFE } from '../../src/content/hopes.js';
import { ON_MAP } from '../../src/content/people.js';
import {
  describeHope,
  hopeSlotsOk,
  planHopeSlots,
  slotFits,
  slotId,
  startSlots,
} from '../../src/sim/hope-slots.js';
import { freshHope } from '../../src/sim/hopes-logic.js';
import { wantTextOk, wantOk, WANT_MAX } from '../../src/sim/hope-want.js';

const STRICT = process.env.DAO_STRICT === '1';
const game = () => createGame({ seed: 42, debug: STRICT });
const plainWorld = () => structuredClone(game().save().state.world);
const slotOf = (w, day, who) => w.hopeSlots.find(s => s.id === slotId(day, who));

test('模型写的盼头只收两到四十个汉字和常用标点，模板可以带人名、模型句子不行', () => {
  assert.equal(WANT_MAX, 40);
  for (const ok of [
    '攒钱置办新农具，来年多收两担谷。',
    '「新茶」要趁早采、趁热卖。',
    '把旧船修好——稳稳当当过河。',
  ])
    assert.equal(wantTextOk(ok), true, ok);
  for (const bad of [
    '',
    '一',
    '。',
    '。，',
    '雨'.repeat(41),
    '攒钱buy布',
    '攒钱买布123',
    '攒钱\n买布',
    '攒钱 买布',
    null,
    3,
  ])
    assert.equal(wantTextOk(bad), false, String(bad));
  assert.equal(wantTextOk('雨'.repeat(40)), true);
  // 规则自己拼的模板可以带村民名，模型补写的句子不能带。
  assert.equal(wantTextOk('跟石伯把旧疙瘩解开。'), true);
  assert.equal(wantOk('跟石伯把旧疙瘩解开。'), false);
  assert.equal(wantOk('跟阿满把旧疙瘩解开。'), false);
  assert.equal(wantOk('攒钱置办新农具，来年多收两担谷。'), true);
});

test('槽位切片校验形状、上限和唯一性', () => {
  const w = plainWorld();
  const day = 4;
  planHopeSlots(w, day, { persona: { get: (ww, id) => ww.persona[id] } });
  const slots = structuredClone(w.hopeSlots);
  assert.ok(slots.length >= 1);
  assert.equal(hopeSlotsOk(slots), true);
  const one = slotId(day, 'shi');
  assert.equal(slots.find(s => s.id === one).fallback.who, 'shi');
  assert.equal(hopeSlotsOk('nope'), 'hopeSlots');
  assert.equal(hopeSlotsOk(Array.from({ length: ON_MAP.length + 1 }, () => slots[0])), 'hopeSlots');
  const dup = structuredClone(slots.concat([slots[0]]));
  assert.equal(hopeSlotsOk(dup), 'hopeSlots');
  const broken = [
    s => (s.id = 'wrong'),
    s => (s.fallback.who = 'hero'),
    s => (s.fallback.kind = 'nope'),
    s => (s.fallback.params = { thing: 'nope' }),
    s => (s.fallback.why = ['roll', 'roll', 'roll', 'roll']),
    s => (s.fallback.why = ['Roll']),
    s => (s.fallback.want = ''),
    s => (s.locked = 'yes'),
    s => (s.force = 1),
    s => (s.ai = { want: '雨'.repeat(41) }),
    s => (s.ai = { want: '找石伯借钱去。' }),
    s => (s.ai = { want: '攒钱买布做新衣。', role: 'healer' }),
  ];
  for (const edit of broken) {
    const copy = structuredClone(slots);
    edit(copy[0]);
    assert.equal(hopeSlotsOk(copy), 'hopeSlots', String(edit));
  }
});

test('预排槽重复调用不重算、不抽随机数；锁定时按顺序接进盼头并清掉当日槽', () => {
  const w = plainWorld();
  w.hopeSlots = [];
  const api = {
    persona: { get: (ww, id) => ww.persona[id] },
    purse: { houseOf: () => assert.fail('空闲村民不该抽处境') },
  };
  planHopeSlots(w, 20, api);
  const planned = structuredClone(w.hopeSlots);
  assert.equal(planned.length, ON_MAP.length);
  assert.ok(
    planned.every(s => s.day === 20 && s.force === false && s.locked === false && s.ai === null),
  );
  planHopeSlots(w, 20, {
    persona: { get: () => assert.fail('已有槽位不应重算') },
    purse: { houseOf: () => assert.fail('已有槽位不应重抽') },
  });
  assert.deepEqual(w.hopeSlots, planned);
  // 给六位都排了槽，接的时候全村至多 4 桩同起；用不上的槽也一并清掉。
  const aiWant = '攒钱置办新农具，来年多收两担谷。';
  w.hopeSlots[0].ai = { want: aiWant };
  const starts = [];
  const started = startSlots(
    w,
    20,
    () => {},
    (...args) => starts.push(args),
  );
  assert.equal(starts.length, HOPE_LIFE.maxActive);
  assert.equal(started.size, HOPE_LIFE.maxActive);
  assert.equal(starts[0][1], planned[0].fallback.who);
  assert.equal(starts[0][7], aiWant);
  assert.equal(starts[1][7], null);
  assert.ok(w.hopeSlots.length === 0);
  assert.ok(w.hopeSlots.every(s => s.day > 20));
});

test('缺人的强制补位槽只在普通槽之后用，接完同样清空', () => {
  const w = plainWorld();
  w.hopeSlots = [];
  const day = 20;
  const make = (who, force) => ({
    id: slotId(day, who),
    day,
    fallback: { who, kind: 'custom', params: {}, why: [], want: '把日子过稳当，慢慢攒些钱。' },
    ai: null,
    locked: false,
    force,
  });
  w.hopeSlots = [make('yun', true), make('shi', false)];
  assert.equal(slotFits(w, w.hopeSlots[0], day), true);
  const starts = [];
  const started = startSlots(
    w,
    day,
    () => {},
    (...args) => starts.push(args),
  );
  // 先接普通槽，再在不够两人时用强制槽补到下限。
  assert.deepEqual(
    starts.map(a => a[1]),
    ['shi', 'yun'],
  );
  assert.ok(starts.every(a => a[5] === day));
  assert.equal(started.size, HOPE_LIFE.minActive);
  assert.equal(w.hopeSlots.length, 0);
});

test('冷却、旧嫌隙、过期和写坏的模型句子都由槽检查挡住', () => {
  const w = plainWorld();
  const day = 4;
  planHopeSlots(w, day, { persona: { get: (ww, id) => ww.persona[id] } });
  const s = slotOf(w, day, 'shi');
  assert.ok(s);
  assert.equal(slotFits(w, s, day), true);
  assert.equal(slotFits(w, s, day + 1), false);
  s.ai = { want: '找石伯借钱去。' };
  assert.equal(slotFits(w, s, day), false);
  s.ai = null;
  // 同一桩改成和好：先要冷却满，再要旧嫌隙还在且没过期。
  w.hopes.shi.state = 'done';
  w.hopes.shi.at = day - 2;
  s.fallback.kind = 'makeUp';
  s.fallback.params = { target: 'gui', why: 'outburst' };
  s.fallback.why = [];
  assert.equal(slotFits(w, s, day), false); // 冷却没到
  w.hopes.shi.at = day - 20;
  w.opinion.notes.push({ from: 'shi', to: 'gui', why: 'outburst', n: -6, until: day + 5 });
  assert.equal(slotFits(w, s, day), true);
  w.opinion.notes.pop();
  assert.equal(slotFits(w, s, day), false); // 旧嫌隙不在
  w.opinion.notes.push({ from: 'shi', to: 'gui', why: 'outburst', n: -6, until: day });
  assert.equal(slotFits(w, s, day), false); // 过了期限
});
