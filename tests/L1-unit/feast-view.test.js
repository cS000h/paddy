import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANQUET } from '../../src/content/banquet.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { findPath } from '../../src/world/logic.js';
import { safeStanding } from '../../src/world/safe-standing.js';
import { feastDishArt, feastFoodKind } from '../../src/art/feast-food.js';
import { feastBites, feastPortions } from '../../src/world/feast-film.js';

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
  for (let x = BANQUET.firstX; x <= BANQUET.lastX; x++) {
    assert.equal(walk(x, BANQUET.row), false);
    const moved = safeStanding(m, { x, y: BANQUET.row, dir: 'down' });
    assert.equal(Math.abs(x - moved.x) + Math.abs(BANQUET.row - moved.y), 1);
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
