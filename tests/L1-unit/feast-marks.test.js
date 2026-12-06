import { feastSelection } from '../../src/content/banquet.js';
import { feastDishArt } from '../../src/art/feast-food.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { feastPlateRim } from '../../src/art/feast-marks.js';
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
  const sprites = [rim, feastPlateRim(true), feastDishArt({}, 1, 0), feastDishArt({}, 1, 0, true)];
  for (const sprite of sprites) {
    const used = new Set(sprite.data);
    assert.ok(used.has(P.ink0) && used.has(P.paper0));
    for (const ground of surfaces)
      assert.ok(Math.max(ratio(P.ink0, ground), ratio(P.paper0, ground)) >= 3);
  }
});

test('宴席菜图按同一份配方绘制，未收录的菜保留空用料', () => {
  const food = base => feastSelection({ base, quality: 'good' });
  assert.deepEqual(food('社饭'), {
    base: '社饭',
    quality: 'good',
    items: ['rice', 'pork', 'ginger'],
    method: 'stew',
    spices: [],
  });
  assert.deepEqual(food('自创汤').items, []);
  assert.notDeepEqual(
    feastDishArt(food('社饭'), 4, 4, true).data,
    feastDishArt(food('南瓜粥'), 4, 4, true).data,
  );
});
