import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../src/content/maps/index.js';
import { STALLS } from '../../src/content/stalls.js';
import { MARKET_CLOSE_MINUTE } from '../../src/content/fair-crowd.js';
import { STALL_OWNER_STYLE } from '../../src/content/stall-owners.js';
import {
  isStallNight,
  stallOwnerLook,
  stallOwnerSlots,
  standForStallOwner,
} from '../../src/world/stall-owners.js';
import { findPath } from '../../src/world/logic.js';

test('非居民摊主各自保留发式，衣裳按季节与日期确定性轮换，云姑不画假人', () => {
  assert.equal(stallOwnerLook(null, 0, 1), null);
  assert.equal(stallOwnerLook('tea', 0, 5), null);
  assert.ok(STALLS.tea.resident === 'yun');

  const ids = ['meat', 'veg', 'peddler', 'fish'];
  const hairs = new Set(ids.map(id => STALL_OWNER_STYLE[id].hair));
  assert.equal(hairs.size, 4, '四位摊主应有各自独立的发式');

  for (const id of ids) {
    const spring1 = stallOwnerLook(id, 0, 5);
    const spring1Again = stallOwnerLook(id, 0, 5);
    const springNextFair = stallOwnerLook(id, 0, 10);
    const winter = stallOwnerLook(id, 3, 5);
    assert.ok(spring1);
    assert.equal(spring1, spring1Again, '同天同季外观必须一致');
    assert.notEqual(spring1, springNextFair, '下次赶集应轮换衣裳');
    assert.notEqual(spring1, winter, '春夏与秋冬衣裳应不同');
    assert.equal(spring1.split('/')[2], STALL_OWNER_STYLE[id].hair);
    assert.equal(winter.split('/')[2], STALL_OWNER_STYLE[id].hair);
  }
});

test('摊主活动范围在摊棚南侧三格并避开障碍，19:00 收摊隐藏', () => {
  const market = MAPS.market;
  for (const [kind, sx, sy] of market.objects) {
    if (kind !== 'stall') continue;
    const slots = stallOwnerSlots(market, sx, sy);
    assert.equal(slots.length, 3);
    assert.deepEqual(
      slots.map(p => [p.x, p.y]),
      [
        [sx - 1, sy + 1],
        [sx, sy + 1],
        [sx + 1, sy + 1],
      ],
    );
  }

  // 南侧若摆了障碍，stallOwnerSlots 会自动跳过不可走格
  const blockedMap = {
    ...market,
    ground: market.ground.map((row, y) => (y === 19 ? row.slice(0, 7) + '#' + row.slice(8) : row)),
  };
  const filtered = stallOwnerSlots(blockedMap, 8, 18);
  assert.deepEqual(
    filtered.map(p => p.x),
    [8, 9],
  );

  // 点击靠西侧站立的摊主时，优先站到既挨着摊主又够得着摊棚的 (8, 19)
  const walk = (x, y) =>
    x >= 5 &&
    x <= 11 &&
    y >= 16 &&
    y <= 20 &&
    !(y === 18 && x >= 7 && x <= 9) &&
    !(x === 7 && y === 19);
  const stand = standForStallOwner(walk, { x: 5, y: 16 }, { x: 7, y: 19 }, { x: 8, y: 18 });
  assert.ok(stand);
  assert.ok(Math.abs(stand.x - 8) <= 1 && Math.abs(stand.y - 18) <= 1);
  assert.ok(findPath(walk, { x: 5, y: 16 }, { x: stand.x, y: stand.y }));

  assert.equal(isStallNight(MARKET_CLOSE_MINUTE - 1), false);
  assert.equal(isStallNight(MARKET_CLOSE_MINUTE), true);
});
