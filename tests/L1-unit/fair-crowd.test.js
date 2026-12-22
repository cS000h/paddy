import assert from 'node:assert/strict';
import test from 'node:test';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { CROWD_RULES, CROWD_STOPS } from '../../src/content/fair-crowd.js';
import { findPath } from '../../src/world/logic.js';
import { crowdBlockedTiles, crowdSpotFree } from '../../src/world/fair-crowd.js';

const market = MAPS.market;
const stalls = market.objects.filter(([kind]) => kind === 'stall');

function marketScene() {
  return {
    map: market,
    scenery: stalls.map(([kind, x, y]) => ({ kind, x, y })),
  };
}

test('赶集人的落脚点都在摊棚和摊主活动区外，彼此连通', () => {
  const blocked = crowdBlockedTiles(marketScene());
  const stops = CROWD_STOPS.map(([x, y]) => x + ',' + y);
  assert.equal(new Set(stops).size, stops.length, '落脚点不能重复');
  assert.ok(
    CROWD_STOPS.length >= Math.max(...Object.values(CROWD_RULES.count)),
    '落脚点要够节庆时所有人用',
  );

  for (const [x, y] of CROWD_STOPS) {
    assert.ok(walkable(market, x, y), '落脚点应能走：' + x + ',' + y);
    assert.ok(!blocked.has(x + ',' + y), '落脚点不应在摊棚或摊主活动区：' + x + ',' + y);
  }

  // 旧落脚点 [8,17]、[14,17]、[20,17] 在摊棚里，[9,19] 是摊主活动格；以后也不能再放回去。
  for (const [x, y] of [
    [8, 17],
    [14, 17],
    [20, 17],
    [9, 19],
  ]) {
    assert.ok(blocked.has(x + ',' + y), '这里应被摊棚或摊主占着：' + x + ',' + y);
  }

  const open = (x, y) => walkable(market, x, y) && !blocked.has(x + ',' + y);
  for (const [fx, fy] of CROWD_STOPS) {
    for (const [tx, ty] of CROWD_STOPS) {
      if (fx === tx && fy === ty) continue;
      const path = findPath(open, { x: fx, y: fy }, { x: tx, y: ty }, 600);
      assert.ok(
        path,
        '两个落脚点之间应能绕开摊棚和摊主：' + fx + ',' + fy + ' -> ' + tx + ',' + ty,
      );
    }
  }
});

test('赶集人挑位置时躲开玩家、村民、行人与其他赶集人', () => {
  const scene = {
    player: { tile: { x: 1, y: 1 } },
    villagers: [
      { present: true, tile: { x: 2, y: 1 } },
      { present: false, tile: { x: 3, y: 1 } },
    ],
    extras: { allWalkers: () => [{ tile: { x: 4, y: 1 } }] },
  };
  const self = { tile: { x: 9, y: 9 }, at: { x: 8, y: 9 } };
  const other = { tile: { x: 5, y: 1 }, at: { x: 6, y: 1 } };
  const people = [self, other];

  assert.equal(crowdSpotFree(scene, people, self, 1, 1), false, '玩家占着');
  assert.equal(crowdSpotFree(scene, people, self, 2, 1), false, '在场的村民占着');
  assert.equal(crowdSpotFree(scene, people, self, 3, 1), true, '不在场的村民不挡路');
  assert.equal(crowdSpotFree(scene, people, self, 4, 1), false, '过客或摊主占着');
  assert.equal(crowdSpotFree(scene, people, self, 5, 1), false, '别的赶集人站着');
  assert.equal(crowdSpotFree(scene, people, self, 6, 1), false, '别的赶集人正朝那儿走');
  assert.equal(crowdSpotFree(scene, people, self, 9, 9), true, '不把自己算成障碍');
  assert.equal(crowdSpotFree(scene, people, self, 8, 9), true, '自己的目标也不挡自己');
  assert.equal(crowdSpotFree(scene, people, self, 7, 1), true, '空着的地方可以站');
});
