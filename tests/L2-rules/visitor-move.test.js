import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, settle, must, wait, refused } from '../helpers.js';
import { createGame } from '../../src/port/game.js';
import { VISITOR_ROLES, VISITOR_TRAVEL } from '../../src/content/visitors.js';

function group(roles, seed = 5) {
  const g = newGame(seed);
  settle(g);
  const saved = structuredClone(g.save());
  const v = saved.state.world.visitors;
  // 编号刻意相差六，覆盖旧客回访和新客撞位。
  v.active = roles.map((role, i) => ({ ...v.active[0], role, id: 'v_' + (i + 1), no: 8 + i * 6 }));
  v.nextNo = v.active.at(-1).no + 1;
  return createGame({ saved, debug: process.env.DAO_STRICT === '1' });
}

test('玩家一直在家，六种身份错峰走完一圈再回原处；同种子两遍位置相同', () => {
  const roles = Object.keys(VISITOR_ROLES);
  const a = group(roles),
    b = group(roles);
  const start = a.ask('visitors.positions');
  const { stay, stagger } = VISITOR_TRAVEL;
  let prev = start;
  for (let t = stagger; t <= 4 * stay; t += stagger) {
    wait(a, stagger);
    wait(b, stagger);
    const ps = a.ask('visitors.positions');
    assert.deepEqual(ps, b.ask('visitors.positions'));
    assert.ok(ps.filter((p, i) => p.map !== prev[i].map).length <= 1);
    prev = ps;
    const active = a.ask('visitors').active;
    ps.forEach(({ id, map, x, y, dir, place }, i) => {
      for (const [key, value] of Object.entries({ id, map, x, y, dir }))
        assert.equal(active[i][key], value);
      assert.equal(place, map);
      if (t % stay === 0) assert.equal(map, VISITOR_ROLES[roles[i]].route[(t / stay) % 4]);
    });
  }
  assert.deepEqual(prev, start);
  assert.equal(a.save().state.world.people.hero.map, 'yard');
});
test('同身份六人同时在村，全程不重格', () => {
  const g = group(Array(6).fill('scholar'));
  for (let i = 0; i < 108; i++) {
    const ps = g.ask('visitors.positions');
    assert.equal(new Set(ps.map(p => [p.map, p.x, p.y].join())).size, 6);
    wait(g, 10);
  }
});
test('换图后旧图不能搭话；同图走到半路点人有接话选项', () => {
  const g = newGame();
  settle(g);
  must(g, 'travel.to', { to: 'tea' });
  const id = g.ask('visitors.positions')[0].id;
  wait(g, 180);
  assert.deepEqual(g.ask('interaction.options', id), []);
  refused(g, 'visitor.talk', { id });
  must(g, 'travel.to', { to: 'river' });
  const at = { x: 3, y: 14, dir: 'right' };
  assert.ok(g.ask('interaction.options', id, at).some(o => o.command === 'visitor.talk'));
  must(g, 'visitor.talk', { id, at });
});
test('买东西遇上的小事避开现算的集市落脚格，旧档坐标仍在茶摊', () => {
  function buy(occupy) {
    const g = group(occupy ? Array(6).fill('peddler') : ['scholar'], 6);
    assert.equal(g.save().state.world.visitors.active[0].map, 'tea');
    must(g, 'travel.to', { to: 'market' });
    const shop = 'stall.' + g.ask('stalls')[1],
      at = { x: 15, y: 17, dir: 'down' };
    must(g, 'market.visit', { shop, at });
    must(g, 'market.buy', { shop, at, item: g.ask('market', shop).wares[0].item });
    const { map, x, y } = g.ask('events').active;
    assert.ok(!g.ask('visitors.positions').some(p => p.map === map && p.x === x && p.y === y));
    return [x, y];
  }
  assert.deepEqual(buy(false), [14, 17]);
  assert.notDeepEqual(buy(true), [14, 17]);
});
