// L2 规则：外壳替流动过客报出走动后的位置。规则只看 visitors.positions 这一份位置。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, must, refused, settle } from '../helpers.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { VISITOR_SPOTS } from '../../src/content/visitors.js';

test('visitor.place 改过客所在图与格，visitors.positions 跟着变，走到新位置跟前才能搭话', () => {
  const g = newGame(5);
  settle(g);
  const v = g.ask('visitors').active[0];
  assert.equal(v.map, 'tea');
  const before = g.ask('visitors.positions').find(p => p.id === v.id);
  assert.equal(before.map, 'tea');
  assert.equal(before.place, 'tea', '过客在家那张图时，所在处就是身份常待的图');

  // 换到集市一个空着的落脚点
  const dest = VISITOR_SPOTS.market[1];
  must(g, 'visitor.place', { id: v.id, map: 'market', x: dest.x, y: dest.y, dir: dest.dir });
  const moved = g.ask('visitors').active.find(x => x.id === v.id);
  assert.equal(moved.map, 'market');
  assert.equal(moved.x, dest.x);
  assert.equal(moved.y, dest.y);
  const pos = g.ask('visitors.positions').find(p => p.id === v.id);
  assert.deepEqual(pos, {
    id: v.id,
    map: 'market',
    x: dest.x,
    y: dest.y,
    dir: dest.dir,
    place: 'market',
    visible: true,
    atDoor: false,
  });

  // 还在小院里时，新位置再近也聊不上
  assert.match(refused(g, 'visitor.talk', { id: v.id, at: dest }), /走到.*跟前再说话/);

  // 到了集市，站到新位置旁边就能搭话
  must(g, 'travel.to', { to: 'market' });
  const neighbour = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
    .map(([dx, dy]) => ({ x: dest.x + dx, y: dest.y + dy, dir: 'down' }))
    .find(at => walkable(MAPS.market, at.x, at.y));
  assert.ok(neighbour, '落脚点旁边总该有一格能站人');
  const talked = g.dispatch('visitor.talk', { id: v.id, at: neighbour });
  assert.equal(talked.ok, true, talked.reason);
});

test('visitor.place 拒绝不认识的人、地图、越界和站不了的格子，世界不变', () => {
  const g = newGame(5);
  const v = g.ask('visitors').active[0];
  assert.match(
    refused(g, 'visitor.place', { id: 'v_999', map: 'tea', x: 11, y: 12, dir: 'down' }),
    /离开村子/,
  );
  assert.match(
    refused(g, 'visitor.place', { id: v.id, map: 'nowhere', x: 1, y: 1, dir: 'down' }),
    /没有这个地方/,
  );
  assert.match(
    refused(g, 'visitor.place', { id: v.id, map: 'tea', x: -1, y: 12, dir: 'down' }),
    /站不了人/,
  );
  // 找一格走不上去的
  const bad = MAPS.tea;
  let blocked = null;
  for (let y = 0; y < 22 && !blocked; y++)
    for (let x = 0; x < 28 && !blocked; x++) if (!walkable(bad, x, y)) blocked = { x, y };
  assert.ok(blocked, '茶摊里总该有走不上去的格子');
  assert.match(
    refused(g, 'visitor.place', { id: v.id, map: 'tea', ...blocked, dir: 'down' }),
    /站不了人/,
  );
});
