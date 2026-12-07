import assert from 'node:assert/strict';
import test from 'node:test';
import { carryFrame, carryWareOffset, CARRY_POSES } from '../../src/art/carry.js';
import { DIRS, FRAME_H, FRAME_W, personFrame } from '../../src/art/people.js';
import { P } from '../../src/art/palette.js';
import { wareArt } from '../../src/art/ware.js';

function pixels(grid) {
  const points = [];
  for (let y = 0; y < grid.h; y++)
    for (let x = 0; x < grid.w; x++) if (grid.get(x, y)) points.push([x, y]);
  return points;
}

function connected(grid, start, target) {
  const open = [start];
  const seen = new Set();
  while (open.length) {
    const [x, y] = open.pop();
    if (!grid.inside(x, y) || !grid.get(x, y) || seen.has(x + ':' + y)) continue;
    if (x === target[0] && y === target[1]) return true;
    seen.add(x + ':' + y);
    open.push([x + 1, y], [x - 1, y], [x, y - 1], [x, y + 1]);
  }
  return false;
}

test('主角、村民和换装外观的四向三帧都有连着身体的手，前景手盖住碗边', () => {
  const bowl = wareArt('bowl_held').grid;
  for (const look of ['hero', 'shi', 'hero/denim', 'hero/feast', 'gui/denim']) {
    for (const dir of DIRS) {
      const heights = [];
      for (const pose of CARRY_POSES) {
        const { body, hands } = carryFrame(look, dir, pose);
        if (look !== 'hero')
          assert.notDeepEqual(body.data, carryFrame('hero', dir, pose).body.data, look);
        assert.deepEqual([body.w, body.h, hands.w, hands.h], [FRAME_W, FRAME_H, FRAME_W, FRAME_H]);
        const skin = pixels(body).filter(([x, y]) => y >= 20 && y <= 24 && body.get(x, y) === P.k0);
        assert.ok(skin.length, look + dir + pose);
        assert.ok(skin.every(point => connected(body, [8, 19], point)));
        const base = personFrame(look, dir, pose, false);
        const drop = Number(pose !== 'stand');
        assert.ok(pixels(base).every(([x, y]) => body.get(x, y + drop)));
        assert.ok(skin.every(([x, y]) => x > 0 && x < FRAME_W - 1));
        heights.push(Math.min(...skin.map(([, y]) => y)));
        const { x: ox, y: oy } = carryWareOffset(dir, pose, bowl.w);
        const foreground = pixels(hands);
        if (dir === 'up') assert.equal(foreground.length, 0);
        else
          assert.ok(
            foreground.some(([x, y]) => bowl.inside(x - ox, y - oy) && bowl.get(x - ox, y - oy)),
            dir + pose,
          );
      }
      assert.ok(Math.max(...heights) - Math.min(...heights) <= 1);
    }
  }
});
