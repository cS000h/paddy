import assert from 'node:assert/strict';
import test from 'node:test';
import { BANTER_KEYS, BANTER_ROUNDS, FEAST_GREET } from '../../src/content/banter.js';
import { FEAST_BARKS } from '../../src/content/barks.js';
import { fill } from '../../src/content/text.js';
import { banterLine, greetLine, lineText } from '../../src/world/banter.js';

test('秋社的招呼、对答和过客留位都有按日的固定 key', () => {
  assert.equal(BANTER_KEYS.banter(38, 'shi', 'gui', 2), 'banter.38.shi.gui.2');
  assert.equal(BANTER_KEYS.greet(38, 'gui', 'road'), 'greet.38.gui.road');
  assert.deepEqual(BANTER_ROUNDS, [0, 2, 4]);
  const keys = BANTER_ROUNDS.flatMap(n =>
    [false, true].map(
      answer => banterLine({ day: 38, a: 'shi', b: 'gui', n, answer, topic: 'prep' }).key,
    ),
  );
  const expected = BANTER_ROUNDS.flatMap(n =>
    ['shi.gui', 'gui.shi'].map(pair => 'banter.38.' + pair + '.' + n),
  );
  assert.deepEqual(keys, expected);
  assert.equal(BANTER_KEYS.passer(38, 'guest-1', 'arrive'), 'passer.38.guest-1.arrive');
});

test('同 key 得到同一句兜底，事实只有字符串且兜底出自 content', () => {
  const dish = { name: '栗子焖鸡' };
  const input = { day: 38, a: 'shi', b: 'gui', n: 0, dish };
  for (const [topic, kinds] of Object.entries(FEAST_BARKS)) {
    for (const [kind, people] of Object.entries(kinds)) {
      const answer = kind === 'reply';
      const args = { ...input, topic, answer };
      const result = banterLine(args);
      assert.deepEqual(result, banterLine(args));
      assert.equal(result.facts.listener, answer ? 'shi' : 'gui');
      assert.equal(result.facts.dish, topic === 'dish' ? dish.name : undefined);
      assert.ok(people[result.speaker].some(text => fill(text, result.facts) === result.fallback));
      assert.ok(Object.values(result.facts).every(value => typeof value === 'string'));
      const offline = lineText(null, result);
      assert.equal(offline.text, result.fallback);
      assert.equal(offline.ai, false);
    }
  }
  for (const [kind, pool] of Object.entries(FEAST_GREET)) {
    const result = greetLine(38, 'gui', kind, dish);
    assert.deepEqual(result, greetLine(38, 'gui', kind, dish));
    assert.ok(pool.some(text => fill(text, result.facts) === result.fallback));
    assert.ok(Object.values(result.facts).every(value => typeof value === 'string'));
  }
});
