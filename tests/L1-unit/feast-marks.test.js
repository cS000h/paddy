import test from 'node:test';
import assert from 'node:assert/strict';
import { FEAST_SEALS, feastPlateRim, feastSeal } from '../../src/art/feast-marks.js';
import { P } from '../../src/art/palette.js';

function light(c) {
  const channel = shift => {
    const s = ((c >>> shift) & 255) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(16);
}

function ratio(a, b) {
  return (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
}

test('木桌与砂锅上，盘沿的明暗双边至少有一边达到 3:1', () => {
  const surfaces = [P.t0, P.t1, P.t2, P.t3, P.e6];
  const rim = feastPlateRim();
  assert.deepEqual([rim.w, rim.h], [24, 15]);
  const sprites = [rim, feastPlateRim(true)];
  for (const sprite of sprites) {
    const used = new Set(sprite.data);
    assert.ok(used.has(P.ink0) && used.has(P.paper0));
    for (const ground of surfaces)
      assert.ok(Math.max(ratio(P.ink0, ground), ratio(P.paper0, ground)) >= 3);
  }
});

test('三枚印四角透明，文样和朱印色的对比度至少为 3:1', () => {
  for (const kind of FEAST_SEALS) {
    const stamp = feastSeal(kind);
    const ink = kind === 'give' ? P.c2 : P.c3;
    assert.deepEqual([stamp.w, stamp.h], [7, 7]);
    assert.deepEqual(
      [stamp.get(0, 0), stamp.get(6, 0), stamp.get(0, 6), stamp.get(6, 6)],
      [0, 0, 0, 0],
    );
    assert.equal(stamp.data.filter(c => c === 0).length, 4);
    assert.deepEqual(new Set(stamp.data), new Set([0, ink, P.paper0]));
    assert.ok(ratio(ink, P.paper0) >= 3);
  }
});
