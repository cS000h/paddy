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

test('木桌与砂锅上，盘沿和印记的明暗双边至少有一边达到 3:1', () => {
  const surfaces = [P.t0, P.t1, P.t2, P.t3, P.e6];
  const rim = feastPlateRim();
  assert.deepEqual([rim.w, rim.h], [24, 15]);
  const sprites = [rim, feastPlateRim(true), ...FEAST_SEALS.map(kind => feastSeal(kind))];
  for (const sprite of sprites) {
    const used = new Set(sprite.data);
    assert.ok(used.has(P.ink0) && used.has(P.paper0));
    for (const ground of surfaces)
      assert.ok(Math.max(ratio(P.ink0, ground), ratio(P.paper0, ground)) >= 3);
  }
});

test('一、二、让三枚印的空位与盖实共用形状', () => {
  for (const kind of FEAST_SEALS) {
    const solid = feastSeal(kind, true);
    const empty = feastSeal(kind, false);
    assert.deepEqual([solid.w, solid.h, empty.w, empty.h], [7, 7, 7, 7]);
    assert.deepEqual(solid.data.map(Boolean), empty.data.map(Boolean));
    assert.notDeepEqual(solid.data, empty.data);
    for (let i = 0; i < 49; i++)
      if (i < 7 || i >= 42 || i % 7 === 0 || i % 7 === 6)
        assert.equal(solid.data[i], empty.data[i]);
  }
});
