import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEA_FEAST_LEGACY, TEA_FEAST_SEATS } from '../../src/content/maps/village.js';
import { seatAtPixel, seatAtTile } from '../../src/world/feast-pick.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { feastWalkable } from '../../src/world/feast-view.js';
import { findPath } from '../../src/world/logic.js';
import { safeStanding } from '../../src/world/safe-standing.js';
import { feastDishArt, feastFoodKind } from '../../src/art/feast-food.js';
import {
  feastCups,
  feastDinerBowl,
  feastPlates,
  feastTableSize,
} from '../../src/art/feast-table.js';
import { feastBites, feastPortions } from '../../src/world/feast-film.js';
import { feastTeaCup, feastTeaCups } from '../../src/art/feast-tea.js';
import { objectSprite } from '../../src/art/index.js';

test('茶摊宴席八个座位与旧站位都能走到，旧档在桌内时挪到桌边', () => {
  const m = MAPS.tea;
  const walk = (x, y) => walkable(m, x, y);
  const chairs = Object.entries(m.spots).filter(([k]) => k.startsWith('feast.'));
  assert.equal(chairs.length, 8);
  assert.equal(new Set(chairs.map(([, [x, y]]) => x + ':' + y)).size, 8);
  for (const [, [x, y]] of Object.entries(m.spots)) {
    assert.ok(walk(x, y));
    assert.ok(findPath(walk, { x: 2, y: 15 }, { x, y }));
  }
  TEA_FEAST_SEATS.forEach(({ x, y, px, py }, i) => {
    assert.equal(seatAtPixel(px, py), i);
    assert.equal(seatAtTile(x, y), i);
    const open = { map: m, feast: { open: () => true } };
    const walkToSeat = (a, b) => (a === x && b === y) || feastWalkable(open, a, b);
    assert.ok(findPath(walkToSeat, { x: 2, y: 15 }, { x, y }));
  });
  for (const x of TEA_FEAST_LEGACY.columns) {
    assert.equal(walk(x, TEA_FEAST_LEGACY.row), false);
    const moved = safeStanding(m, { x, y: TEA_FEAST_LEGACY.row, dir: 'down' });
    assert.equal(Math.abs(x - moved.x) + Math.abs(TEA_FEAST_LEGACY.row - moved.y), 1);
    assert.ok(walk(moved.x, moved.y));
  }
});

test('秋社画面依照每轮村民再玩家的顺序，按菜的 ID 递减且认得好菜与糊菜', () => {
  const mine = { id: 4, by: 'hero', name: '社饭' };
  const other = { id: -3, by: 'shi', name: '社饭' };
  const bad = { id: 5, by: 'hero', name: '粥' };
  const praise = { by: 'gui', name: '社饭', kind: 'praise' };
  const dislike = { by: 'gui', name: '粥', kind: 'bad' };
  const result = {
    meals: { shi: [other], gui: [mine, bad] },
    eaten: [other],
    reactions: [praise, dislike],
  };
  const bites = feastBites(result, ['gui', 'shi'], 'hero');
  assert.deepEqual(
    bites.map(b => [b.who, b.id, b.reaction]),
    [
      ['gui', 4, praise],
      ['shi', -3, null],
      ['hero', -3, null],
      ['gui', 5, dislike],
    ],
  );
  const plates = [
    { id: 4, portions: 1, left: 0 },
    { id: -3, portions: 2, left: 0 },
    { id: 5, portions: 1, left: 0 },
  ];
  assert.deepEqual(
    feastPortions(plates, bites, 1).map(d => d.left),
    [0, 2, 1],
  );
  assert.deepEqual(feastPortions(plates, bites, 99), plates);
});

test('公锅、鱼、糍团、汤和盘菜各有四种真实份量画面，器皿锚点不变', () => {
  const samples = [
    [{ base: '社饭', items: ['rice'] }, 'rice'],
    [{ base: '红烧鱼', items: ['fish'] }, 'fish'],
    [{ base: '糍团', items: ['stickyRice', 'redBean'] }, 'mochi'],
    [{ base: '南瓜粥', items: ['rice', 'pumpkin'] }, 'broth'],
    [{ base: '栗子焖鸡', items: ['chicken'] }, 'chicken'],
    [{ base: '芋头扣肉', items: ['pork'] }, 'meat'],
    [{ base: '烤南瓜', items: ['pumpkin'] }, 'pumpkin'],
  ];
  for (const [food, kind] of samples) {
    assert.equal(feastFoodKind(food), kind);
    const pot = kind === 'rice';
    const states = [4, 3, 2, 1, 0].map(left => feastDishArt(food, 4, left, pot));
    assert.equal(new Set(states.map(g => g.data.join(','))).size, 5);
    assert.deepEqual(
      states.map(g => [g.w, g.h]),
      Array.from({ length: 5 }, () => [25, pot ? 20 : 15]),
    );
    assert.ok(states.every(g => g.get(12, g.h - 4) === states[0].get(12, g.h - 4)));
  }
});

test('七个碗连同碗底阴影均落在上层木面，满桌九盘避开碗口', () => {
  const bowl = feastDinerBowl();
  const plate = feastDishArt({ base: '南瓜粥' }, 4, 4);
  const { rx, ry } = feastTableSize;
  for (const [bx, by] of feastCups) {
    for (let y = 0; y < bowl.h; y++)
      for (let x = 0; x < bowl.w; x++) {
        if (!bowl.opaque(x, y)) continue;
        const dx = bx + x - (bowl.w >> 1),
          dy = by + y - (bowl.h >> 1);
        assert.ok((dx / (rx - 3)) ** 2 + ((dy + 2) / (ry - 3)) ** 2 < 1, '碗底应接触木纹区域');
        feastPlates.forEach(([px, py], i) => {
          const scale = i >= 7 ? 0.7 : 1;
          assert.ok(
            !plate.opaque(
              Math.round((dx - px) / scale) + (plate.w >> 1),
              Math.round((dy - py) / scale) + (plate.h >> 1),
            ),
            '菜盘遮住座前碗',
          );
        });
      }
  }
});

test('摆到席上的茶盏有木面托住，九盘满桌不压茶盏，茶摊仍沿用原锚点', () => {
  const cup = feastTeaCup();
  const bowl = feastDinerBowl();
  const plate = feastDishArt({ base: '南瓜粥' }, 4, 4);
  const pot = feastDishArt({ base: '社饭' }, 4, 4, true);
  const { rx, ry } = feastTableSize;
  const at = (g, x, y, scale = 1) =>
    g.opaque(
      Math.round(x / scale) + Math.floor(g.w / 2),
      Math.round(y / scale) + Math.floor(g.h / 2),
    );
  assert.equal(feastTeaCups.length, feastCups.length);
  for (const [cx, cy] of feastTeaCups) {
    for (let y = 0; y < cup.h; y++)
      for (let x = 0; x < cup.w; x++) {
        if (!cup.opaque(x, y)) continue;
        const dx = cx + x - 3;
        const dy = cy + y - 3;
        assert.ok((dx / (rx - 1)) ** 2 + ((dy + 1) / (ry - 1)) ** 2 < 1);
        assert.ok(feastCups.every(([bx, by]) => !at(bowl, dx - bx, dy - by)));
        assert.ok(
          feastPlates.every(([px, py], i) => !at(plate, dx - px, dy - py, i >= 7 ? 0.7 : 1)),
        );
        assert.ok(!at(pot, dx, dy + 5));
      }
  }
  const daily = objectSprite('teaCounter');
  const feast = objectSprite('teaCounter', 0, 'feast');
  assert.deepEqual(
    [feast.ax, feast.ay, feast.grid.w, feast.grid.h],
    [daily.ax, daily.ay, daily.grid.w, daily.grid.h],
  );
  assert.notDeepEqual(daily.grid.data, feast.grid.data);
});
