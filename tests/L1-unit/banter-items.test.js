import assert from 'node:assert/strict';
import test from 'node:test';
import { banterLine, greetLine, passerLine } from '../../src/content/banter-items.js';
import { checkNarration } from '../../src/sim/voice-check.js';

test('秋社三类台词拼法确定，许可名单只含这句能用的实体', () => {
  const dish = { name: '红烧鱼' };
  const make = () => [
    banterLine({ day: 38, a: 'shi', b: 'gui', n: 0, topic: 'dish', dish }),
    greetLine(38, 'shi', 'road', dish),
    passerLine(38, { id: 'passer.gourmet', pid: 'gourmet', title: '老食客' }, 'arrive'),
  ];
  const rows = make();
  assert.deepEqual(rows, make());
  assert.deepEqual(
    rows.map(row => row.allowed),
    [
      ['石伯', '桂嫂', '红烧鱼', '秋社'],
      ['石伯', '红烧鱼', '秋社'],
      ['老食客', '秋社'],
    ],
  );
  assert.equal(rows[0].facts.dish, '红烧鱼');
  const playerDish = greetLine(38, 'shi', 'dish', dish);
  assert.equal(Object.hasOwn(playerDish.facts, 'dish'), false);
  assert.deepEqual(playerDish.allowed, ['石伯', '秋社']);
  const early = greetLine(38, 'shi', 'early', dish);
  assert.equal(early.facts.dish, dish.name);
  assert.ok(early.allowed.includes(dish.name));
  for (const item of rows) {
    assert.deepEqual(checkNarration(item, '来坐一坐。'), { ok: true });
    assert.equal(checkNarration(item, '叫阿满来坐。').reason, 'entity');
    assert.equal(checkNarration(item, '来'.repeat(17)).reason, 'too_long');
  }
});
