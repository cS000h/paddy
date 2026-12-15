import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScene } from '../../tools/scene-trial-check.mjs';
import { examples, firstPrompt } from '../../tools/scene-trial-prompts.mjs';
import { choose, continuation } from '../../tools/scene-trial.mjs';
import { report } from '../../tools/scene-trial-report.mjs';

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
test('检定本身不加分，结果固定，续篇只取当时已知的新事', () => {
  const first = examples[0];
  const pack = {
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
  const c = choose(first, row);
  assert.deepEqual(c.scores, [4, 2, 0]);
  assert.deepEqual(c, choose(first, row));
  assert.equal(c.result, c.dice < c.chance ? '成功' : '失败');
  const input = continuation(first, row);
  assert.equal(input.event.line, '渡口起风');
  assert.equal(input.day, 18);
  assert.ok(!firstPrompt(pack)[1].content.includes('渡口起风'));
  const trials = [0, 1].map(i => ({
    i,
    row: { ...row },
    first: { scene: first, errors: [] },
    input,
    second: { scene: first, errors: [] },
  }));
  const { reader, key } = report(trials, '离线样例', '', '');
  assert.doesNotMatch(reader, /[{}]|手写|模型|离线样例|undefined|null/);
  assert.match(reader, /想看后续 __/);
  assert.doesNotMatch(reader, /好感增加|盼头增加|更显|帮衬救济|时令菜可做|无需检定/);
  assert.match(key, /第一幕选项明细[\s\S]*好感增加8[\s\S]*第二幕选项明细[\s\S]*帮衬救济/);
  const [opening, later] = reader.split('# 三天以后');
  assert.equal(opening.match(/这一幕出自哪份村况/g).length, 2);
  assert.doesNotMatch(later, /哪份村况/);
  assert.equal(later.match(/意外感 __/g).length, 2);
});
