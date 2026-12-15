import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScene } from '../../tools/scene-trial-check.mjs';
import { examples, firstPrompt } from '../../tools/scene-trial-prompts.mjs';
import { resolveOption, continuation, validateOpening } from '../../tools/scene-trial.mjs';
import { compare, distance } from '../../tools/scene-distance.mjs';

test('三件合力做事的局面符合字段与预算', () => {
  for (const s of examples) assert.deepEqual(checkScene(s), []);
});
test('越界人名、超支、禁题和错字段分别拒绝', () => {
  for (const [kind, change] of [
    ['人名', s => (s.say = ['方姑娘要进村。'])],
    ['人名', s => (s.a = 'missing')],
    ['预算', s => (s.opts[0].check.bad.coins = -31)],
    ['预算', s => (s.opts[0].check.ok.gain[1] = 3)],
    [
      '预算',
      s =>
        (s.opts[1].like = [
          ['a', 'pitched'],
          ['zhou', 'pitched'],
        ]),
    ],
    ['题材', s => (s.opts[1].reply = '先借钱吧。')],
    ['题材', s => (s.opts[0].check.bad.reply = '上门催债。')],
    ['字段', s => (s.opts[0].check.ok.gian = ['rice', 1])],
    ['字段', s => (s.opts[1].label = '这是一条超过十个字的按钮')],
    ['字段', s => (s.opts[0].check.attr = '__proto__')],
    ['字段', s => (s.opts[0].check.ok.like = [['a', 'missing']])],
    ['字段', s => (s.costs = {})],
    ['字段', s => (s.opts[1].gain = ['constructor', 1])],
  ]) {
    const s = structuredClone(examples[0]);
    change(s);
    assert.ok(
      checkScene(s).some(e => e.startsWith(kind)),
      String(change),
    );
  }
});
test('各选项独立检定，结果固定，续篇只取当时已知的新事', () => {
  const first = examples[0];
  const pack = {
    lead: { id: 'zhou', name: '老周', topic: '手头的活' },
    season: '夏',
    term: '立夏',
    year: '丰年',
    day: 15,
    people: [{ id: 'zhou', name: '老周', mood: '平常' }],
    market: { wares: [] },
    hopes: [],
    heard: [],
    households: [],
    recipes: [],
    weather: { today: '晴', tomorrow: '晴' },
  };
  const row = {
    pack,
    attrs: { tige: 4 },
    seed: 1,
    future: [1, 2, 3, 4, 5].map(n => ({
      day: 15 + n,
      people: pack.people,
      hopes: [],
      events: [{ day: 15 + n, line: n === 2 ? '渡口起风' : '小雨', weather: true }],
    })),
  };
  row.future[3].events.push({ who: 'zhou', line: '老周来了', day: 19 });
  const c = resolveOption(first.opts[0], row);
  assert.deepEqual(c, resolveOption(first.opts[0], row));
  assert.equal(resolveOption(first.opts[1], row).result, '无需检定');
  assert.equal(c.result, c.dice < c.chance ? '成功' : '失败');
  const input = continuation(first, row);
  assert.equal(input.event.line, '渡口起风');
  assert.equal(input.day, 18);
  assert.ok(!firstPrompt(pack)[1].content.includes('渡口起风'));
  const lead = pack.lead;
  const check = scene => validateOpening({ scene, errors: [] }, lead).errors;
  assert.deepEqual(check(first), []);
  assert.ok(check({ ...first, opts: [...first.opts, first.opts[0]] }).length);
  assert.ok(check(examples[1]).length);
  assert.ok(check(examples[2]).length);
  assert.ok(check({ ...first, story: ['石伯找人帮着整理农谚。'] }).length);
});
test('字面差异按重复字对计数，参照固定跨篇，失败续篇不计', () => {
  assert.equal(distance('石伯在田里。', '石伯在田里。'), 0);
  assert.equal(distance('石伯在田里', '桂嫂端茶'), 1);
  assert.equal(distance('甲甲甲甲', '甲甲'), 0.5);
  const path = scene => ({ second: { errors: scene ? [] : ['拒稿'], scene } });
  const rows = ['01', '02', '03'].map((no, i) => ({
    no,
    paths: [path(examples[i]), path(examples[1]), path(null)],
  }));
  const stats = compare(rows),
    snapshot = structuredClone(rows);
  assert.deepEqual(compare(rows), stats);
  assert.deepEqual(rows, snapshot);
  for (const r of rows) {
    assert.equal(r.pairs.length, 1);
    assert.equal(r.reference.length, 1);
    assert.notEqual(r.reference[0].a.split('-')[0], r.reference[0].b.split('-')[0]);
  }
  assert.equal(compare([{ no: '04', paths: [path(null)] }]).within, null);
});
