import assert from 'node:assert/strict';
import test from 'node:test';
import { actAt, MAPS, walkable } from '../../src/content/maps/index.js';
import { CROWD_RULES } from '../../src/content/fair-crowd.js';
import { WAYFOLK, WAYFOLK_LOOKS, WAYFOLK_RULES } from '../../src/content/wayfolk.js';

test('路人只在四张公共地图，落脚点避开物件，人数和闲话频率都有上限', () => {
  assert.deepEqual(Object.keys(WAYFOLK), ['creek', 'tea', 'river', 'hill']);
  for (const [id, { count, stops }] of Object.entries(WAYFOLK)) {
    const map = MAPS[id];
    assert.equal(new Set(stops.map(String)).size, stops.length);
    for (const [x, y] of stops) {
      assert.ok(walkable(map, x, y), id + ':' + [x, y]);
      assert.equal(actAt(map, x, y), null);
      assert.ok(!map.objects.some(([, a, b]) => a === x && b === y));
    }
    assert.ok(count.every(n => n >= 0 && n < stops.length));
    assert.ok(count[1] > Math.max(count[0], count[2]));
  }
  assert.ok(WAYFOLK_LOOKS.guest.length > 0 && WAYFOLK_LOOKS.guest.length <= 2);
  assert.ok(WAYFOLK_RULES.every[0] > CROWD_RULES.every[1]);
});
