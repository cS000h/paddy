// L1 单元：村里拿主意用的随机（#73，src/sim/streams.js）。
// 编号互不重复；roll 只看开局种子；村里拿主意的那几个文件不拿存档里的随机数当种子，也不绕过 roll 直接调 noise。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STREAM, roll } from '../../src/sim/streams.js';
import { noise } from '../../src/sim/noise.js';

/** 村里拿主意的几个文件：家底、借还、做事、接济拿传、天时、盼头、心烦、局面，和打分、起伏、肯不肯借（#88）。 */
const VILLAGE = [
  ...['purse', 'debts', 'deeds', 'quiet-deeds', 'almanac', 'hopes', 'stress', 'scenes'].map(
    f => `src/sim/plugins/${f}.js`,
  ),
  ...['deeds', 'deed-rolls', 'lend'].map(f => `src/sim/${f}.js`),
];

test('编号都是正整数、互不重复，编号表改不了', () => {
  const ids = Object.values(STREAM);
  assert.ok(ids.length > 0);
  for (const n of ids) assert.ok(Number.isInteger(n) && n > 0, `编号 ${n}`);
  assert.equal(new Set(ids).size, ids.length, '有两处用了同一个编号');
  assert.ok(Object.isFrozen(STREAM));
});

test('roll 只看开局种子、编号和传进来的整数，不动存档里的随机数', () => {
  const w = { meta: { root: 7, seed: 1 } };
  const a = roll(w, STREAM.earnJitter, 3, 2);
  assert.ok(a >= 0 && a < 1);
  assert.equal(a, noise(7, STREAM.earnJitter, 3, 2));
  w.meta.seed = 999;
  assert.equal(roll(w, STREAM.earnJitter, 3, 2), a, '存档里的随机数变了，掷出来的不变');
  assert.equal(w.meta.seed, 999, '掷完存档里的随机数原样不动');
  assert.notEqual(roll({ meta: { root: 8, seed: 999 } }, STREAM.earnJitter, 3, 2), a);
  assert.notEqual(roll(w, STREAM.expenseOdds, 3, 2), a, '换个编号就是另一串');
});

test('村里拿主意的几个文件不用存档里的随机数，也不直接调 noise', () => {
  for (const file of VILLAGE) {
    const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /meta\.seed/, `${file} 拿存档里的随机数当种子了`);
    assert.doesNotMatch(text, /\bnoise\(/, `${file} 绕过 roll 直接调了 noise`);
  }
});
