import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIRS,
  LOOK_NAMES,
  SEATED_POSES,
  feastSeated,
  personFrame,
  Grid,
} from '../../src/art/index.js';
import { lookColors } from '../../src/art/people.js';
import { coats } from '../../src/art/garments.js';
import { SHIN_SHADE, stripFacingArms } from '../../src/art/feast-seated.js';
import { P } from '../../src/art/palette.js';

const PALETTE_VALUES = new Set([0, ...Object.values(P)]);

function light(c) {
  const channel = shift => {
    const s = ((c >>> shift) & 255) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(16);
}

const ratio = (a, b) =>
  (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

function connectedComponents(g) {
  const seen = new Uint8Array(g.w * g.h);
  let count = 0;
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++) {
      const idx = y * g.w + x;
      if (!g.data[idx] || seen[idx]) continue;
      count++;
      const queue = [[x, y]];
      seen[idx] = 1;
      while (queue.length) {
        const [cx, cy] = queue.pop();
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (!g.inside(nx, ny)) continue;
            const nIdx = ny * g.w + nx;
            if (g.data[nIdx] && !seen[nIdx]) {
              seen[nIdx] = 1;
              queue.push([nx, ny]);
            }
          }
      }
    }
  return count;
}

function diffCount(a, b) {
  let n = 0;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) n++;
  return n;
}

function verticalSpan(g) {
  let top = g.h;
  let bottom = -1;
  for (let y = 0; y < g.h; y++)
    for (let x = 0; x < g.w; x++)
      if (g.get(x, y)) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
  return { top, bottom };
}

test('全部外观的四朝向五坐姿均只用调色板、单连通且身高一致', () => {
  for (const look of LOOK_NAMES) {
    const tops = new Set();
    for (const dir of DIRS) {
      const rest = feastSeated(look, dir, 'rest');
      tops.add(verticalSpan(rest).top);
      for (const pose of SEATED_POSES) {
        const g = feastSeated(look, dir, pose);
        assert.deepEqual([g.w, g.h], [22, 31], `${look}/${dir}/${pose} 尺寸`);
        for (const color of g.data)
          assert.ok(PALETTE_VALUES.has(color), `${look}/${dir}/${pose} 出现调色板外颜色`);
        assert.equal(connectedComponents(g), 1, `${look}/${dir}/${pose} 存在分离孤立像素`);
      }
    }
    assert.equal(tops.size, 1, `${look} 四个朝向头顶高度应一致`);
  }
});

test('竹筷与白瓷茶杯相对木桌颜色对比度达到 3:1', () => {
  for (const wood of [P.t2, P.t3]) {
    assert.ok(ratio(P.paper1, wood) >= 3, '竹筷身相对木桌对比度不足 3:1');
    assert.ok(ratio(P.w0, wood) >= 3, '白瓷茶杯相对木桌对比度不足 3:1');
    assert.ok(ratio(P.paper0, wood) >= 3, '杯口高光相对木桌对比度不足 3:1');
  }
});

test('同朝向动作与 rest 明显区分，up 朝向 bite/reach/raise 两两可分', () => {
  for (const look of LOOK_NAMES) {
    for (const dir of DIRS) {
      const rest = feastSeated(look, dir, 'rest');
      for (const pose of SEATED_POSES) {
        if (pose === 'rest') continue;
        assert.ok(
          diffCount(rest, feastSeated(look, dir, pose)) >= 8,
          `${look}/${dir}/${pose} 与 rest 差异不足`,
        );
      }
    }
    const [bite, reach, raise] = ['bite', 'reach', 'raise'].map(p => feastSeated(look, 'up', p));
    assert.ok(diffCount(bite, reach) >= 8, `${look} up bite/reach 差异不足`);
    assert.ok(diffCount(bite, raise) >= 8, `${look} up bite/raise 差异不足`);
    assert.ok(diffCount(reach, raise) >= 8, `${look} up reach/raise 差异不足`);
  }
});

test('stripFacingArms 擦除后不残留站姿手臂颜色', () => {
  for (const look of LOOK_NAMES) {
    const C = lookColors(look);
    for (const dir of ['down', 'up']) {
      const frame = personFrame(look, dir, 'stand');
      const g = new Grid(22, 31);
      for (let y = 0; y <= (dir === 'up' ? 23 : 24); y++)
        for (let x = 0; x < frame.w; x++) {
          const c = frame.get(x, y);
          if (c) g.set(x + 3, y, c);
        }
      stripFacingArms(g, C);
      for (let y = 17; y <= 23; y++) {
        for (const x of [4, 5, 16, 17])
          assert.equal(g.get(x, y), 0, `${look}/${dir} (${x},${y}) 仍有站姿手臂残留`);
        for (const x of [6, 15])
          assert.ok([0, P.ink1].includes(g.get(x, y)), `${look}/${dir} (${x},${y}) 残留非描边色`);
      }
    }
  }
});

test('LOOKS 和 coats 的全部裤色在 SHIN_SHADE 里都有更暗一档配色', () => {
  const pantsList = [
    ...LOOK_NAMES.map(look => [look, lookColors(look).pants]),
    ...Object.entries(coats).map(([name, [, , , pants]]) => [`coat:${name}`, pants]),
  ];
  for (const [label, pants] of pantsList) {
    assert.ok(SHIN_SHADE.has(pants), `${label} 的裤色缺少 SHIN_SHADE 映射`);
    const shade = SHIN_SHADE.get(pants);
    assert.ok(shade && PALETTE_VALUES.has(shade), `${label} 的小腿配色不在调色板内`);
    assert.ok(light(shade) < light(pants), `${label} 的小腿配色亮度未比裤色更低`);
  }
});
