import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { paddyLook, approachPaddy, paddyTarget } from '../../src/world/paddy.js';
import { creekThread, ditchThread, gateThread } from '../../src/world/paddy-current.js';
import { safeStanding } from '../../src/world/safe-standing.js';
import { inspect } from 'node:util';

test('水田随七段时令和割垄变换，水位映射三种田底', () => {
  const q = { level: 14, strips: Array.from({ length: 4 }, () => ({ cutBy: null })) };
  const timeline = {
    fallow: null,
    seedling: 'seedling',
    tillering: 'tiller',
    drying: null,
    heading: 'heading',
    filling: 'filling',
    ripe: 'ripe',
    stubble: 'stubble',
  };
  for (const [stage, crop] of Object.entries(timeline))
    assert.equal(paddyLook({ ...q, stage }, 28, 20).crop, crop);
  assert.equal(paddyLook({ ...q, stage: 'drying', level: 0 }, 28, 20).water, 'dry');
  // 暴雨时晒田也会积水，画面不能用阶段掩盖真实水位。
  assert.equal(
    paddyLook({ ...q, stage: 'drying', level: 26, flooded: true }, 28, 20).water,
    'deep',
  );
  for (const [level, water] of [
    [0, 'dry'],
    [14, 'shallow'],
    [30, 'deep'],
  ])
    assert.equal(paddyLook({ ...q, stage: 'heading', level }, 28, 20).water, water);
  q.strips[1].cutBy = 'hero';
  assert.deepEqual(
    [
      paddyLook({ ...q, stage: 'ripe' }, 28, 20).crop,
      paddyLook({ ...q, stage: 'ripe' }, 29, 20).crop,
    ],
    ['stubble', 'ripe'],
  );
  assert.equal(paddyLook({ ...q, stage: 'ripe' }, 35, 20), null);
});

test('点击垄中央走北或南埂；键盘只在规则允许且未割时抢在打水之前', () => {
  const q = { strips: Array.from({ length: 4 }, () => ({ canReap: true })), reapWhy: null };
  const map = MAPS.yard;
  const scene = { map, deps: { game: { ask: () => q } }, at: () => ({ x: 29, y: 18 }) };
  const hit = paddyTarget(scene, 29, 22, true);
  const walk = (x, y) => walkable(map, x, y);
  assert.equal(approachPaddy(walk, { x: 29, y: 18 }, hit).target.y, 19);
  assert.equal(walk(29, 26), false); // 新水口占南埂这一格
  assert.equal(approachPaddy(walk, { x: 28, y: 26 }, hit).target.y, 25);
  assert.equal(paddyTarget(scene, 29, 19).kind, 'paddy');
  q.reapWhy = '站到这一垄旁的田埂上';
  assert.equal(paddyTarget(scene, 29, 19), null);
  q.strips[2].canReap = false;
  assert.equal(paddyTarget(scene, 29, 19, true), null);
  assert.equal(
    approachPaddy(() => false, { x: 29, y: 18 }, hit),
    null,
  );
});

test('旧档站在新桶臼上时，回到最邻近的可站格；合法站位不挪', () => {
  for (const y of [13, 14]) {
    const old = { x: 23, y, dir: 'right' };
    assert.equal(walkable(MAPS.yard, old.x, old.y), false);
    const next = safeStanding(MAPS.yard, old);
    assert.ok(walkable(MAPS.yard, next.x, next.y), inspect(next));
    assert.equal(Math.abs(next.x - old.x) + Math.abs(next.y - old.y), 1);
    assert.equal(next.dir, old.dir);
    assert.equal(safeStanding(MAPS.yard, next), next);
  }
});

test('南沟流线汇入溪流；闸内引水和放水方向相反', () => {
  const [x, y] = ditchThread(1, 0);
  const [cx] = creekThread((y + 0.5) / 33, 0);
  assert.ok(Math.abs(x - cx) < 0.3);
  for (let i = 0; i <= 100; i++) {
    const [x, y] = ditchThread(i / 100, 0);
    assert.equal(MAPS.yard.ground[Math.floor(y)][Math.floor(x)], 'w');
  }
  assert.equal(walkable(MAPS.yard, 35, 26), true);
  assert.deepEqual(gateThread(0, 'in', 0), gateThread(1, 'out', 0));
  assert.ok(gateThread(0, 'in', 0)[1] > gateThread(1, 'in', 0)[1]);
});
