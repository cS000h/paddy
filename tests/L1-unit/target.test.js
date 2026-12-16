import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smartTarget } from '../../src/world/target.js';

let serial = 0;
const person = (x, y) => ({ present: true, tile: { x, y } });
const tree = (x, y) => ({ kind: 'tree.peach', x, y });

function scene(dir = 'down') {
  return {
    player: { tile: { x: 2, y: 2 }, dir },
    // 地图索引按编号缓存，每个用例独占一张图。
    map: {
      id: `target-${++serial}`,
      width: 5,
      height: 5,
      ground: Array(5).fill('.....'),
      objects: [],
    },
    villagers: [],
    scenery: [],
    extras: { visitorAt: () => null, eventAt: () => null },
  };
}

for (const [dir, dx, dy, sx, sy] of [
  ['down', 0, 1, 1, 0],
  ['up', 0, -1, -1, 0],
  ['left', -1, 0, 0, 1],
  ['right', 1, 0, 0, 1],
]) {
  test(`${dir}：背后三格都不选，身边摆件优先于斜前方的人，正面优先于两侧`, () => {
    const s = scene(dir);
    s.villagers = [-1, 0, 1].map(i => person(2 - dx + i * sx, 2 - dy + i * sy));
    assert.deepEqual(smartTarget(s), { kind: 'plot', x: 2 + dx, y: 2 + dy });
    s.scenery = [tree(2 + sx, 2 + sy)];
    assert.equal(smartTarget(s).decor, s.scenery[0]);
    s.villagers.push(person(2 + dx + sx, 2 + dy + sy));
    assert.equal(smartTarget(s).decor, s.scenery[0]);
    s.villagers.push(person(2 - sx, 2 - sy));
    assert.equal(smartTarget(s).person, s.villagers.at(-1));
    s.scenery.push(tree(2 + dx, 2 + dy));
    assert.equal(smartTarget(s).decor, s.scenery[1]);
  });

  test(`${dir}：同分按方位表顺序，斜角只选高优先级目标`, () => {
    const s = scene(dir);
    for (const d of [0, 1]) {
      const x = 2 + d * dx,
        y = 2 + d * dy;
      s.villagers = [person(x - sx, y - sy), person(x + sx, y + sy)];
      assert.equal(smartTarget(s).person, s.villagers[1]);
    }
    s.villagers = [];
    s.scenery = [tree(2 + dx + sx, 2 + dy + sy)];
    assert.equal(smartTarget(s).kind, 'plot');
  });
}

test('面对水只优先取两侧钓点，背后和斜角都不取', () => {
  for (const [x, y] of [
    [1, 2],
    [3, 2],
    [2, 1],
    [3, 3],
  ]) {
    const s = scene();
    s.map.ground[3] = '..w..';
    s.map.objects.push(['fishing', x, y, { station: 'fish' }]);
    const t = smartTarget(s);
    if (y === 2) assert.equal(t.thing.station, 'fish');
    else assert.equal(t.kind, 'water');
  }
});

test('脚下小事优先于身边摆件，身边有人时先选人', () => {
  const s = scene();
  s.extras.eventAt = (x, y) => (x === 2 && y === 2 ? { x, y } : null);
  s.scenery = [tree(3, 2)];
  assert.equal(smartTarget(s).kind, 'pulse');
  s.villagers = [person(1, 2)];
  assert.equal(smartTarget(s).kind, 'person');
});
