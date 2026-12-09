import assert from 'node:assert/strict';
import test from 'node:test';
import { actAt, MAPS, walkable } from '../../src/content/maps/index.js';
import { CROWD_RULES } from '../../src/content/fair-crowd.js';
import {
  WAYFOLK,
  WAYFOLK_LOOKS,
  WAYFOLK_RULES,
  WAYFOLK_WEIGHTS,
} from '../../src/content/wayfolk.js';
import { findPath } from '../../src/world/logic.js';

test('路人的入口和事由点都可走且连通，不占地图物件', () => {
  assert.deepEqual(Object.keys(WAYFOLK), ['creek', 'tea', 'river', 'hill']);
  for (const [id, { count, gates, stops }] of Object.entries(WAYFOLK)) {
    const map = MAPS[id];
    const walk = (x, y) => walkable(map, x, y) && !actAt(map, x, y)?.to;
    const points = [...gates, ...stops];
    assert.ok(gates.length >= 2);
    assert.equal(new Set(points.map(p => [p.x, p.y].join(','))).size, points.length, id);
    for (const { x, y } of points) {
      assert.ok(walk(x, y), id + ':' + [x, y]);
      assert.equal(actAt(map, x, y), null);
      assert.ok(!map.objects.some(([, a, b]) => a === x && b === y));
    }
    for (const gate of gates)
      for (const stop of stops) {
        assert.ok(findPath(walk, gate, stop)?.length, id + ':' + [gate.x, gate.y, stop.x, stop.y]);
        assert.ok(findPath(walk, stop, gate)?.length);
      }
    for (const [i, hour] of Object.keys(WAYFOLK_WEIGHTS).entries()) {
      assert.ok(count[i] <= stops.filter(p => p.hours.includes(hour)).length);
      assert.ok(stops.some(p => p.cover && p.hours.includes(hour)));
    }
    for (const { seconds, reason } of stops) {
      assert.ok(seconds[0] > 0 && seconds[1] >= seconds[0]);
      assert.ok(Object.values(WAYFOLK_WEIGHTS).every(v => v[reason] > 0));
    }
  }
  assert.ok(WAYFOLK_LOOKS.guest.length <= 2);
  assert.ok(WAYFOLK_RULES.every[0] > CROWD_RULES.every[1]);
  assert.ok(WAYFOLK_RULES.wetStay > 0 && WAYFOLK_RULES.wetStay < 1);
});
