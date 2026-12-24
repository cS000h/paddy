// L1 内容：流动过客的路线与落脚点。按身份在茶摊、集市、渡口之间走，路要一程接得上。
import assert from 'node:assert/strict';
import test from 'node:test';
import { VISITOR_ROLES, VISITOR_SPOTS } from '../../src/content/visitors.js';
import { MAPS, routeTo } from '../../src/content/maps/index.js';
import { createVisitorStroll } from '../../src/world/visitor-stroll.js';

const MAP_IDS = ['tea', 'market', 'river'];

test('过客每张图有六个落脚点，路线从本处出发、三处都去，相邻两站能一程走到', () => {
  for (const mapId of MAP_IDS) {
    const spots = VISITOR_SPOTS[mapId];
    assert.ok(spots && spots.length >= 6, mapId + ' 要留够六位过客各自站的地方');
    const keys = spots.map(s => s.x + ',' + s.y);
    assert.equal(new Set(keys).size, keys.length, mapId + ' 的落脚点不能重复');
  }
  for (const role of Object.values(VISITOR_ROLES)) {
    const route = role.route;
    assert.ok(Array.isArray(route) && route.length >= 3, role.id + ' 要有路线');
    assert.equal(route[0], role.spot, role.id + ' 的路线要从本处（身份常待的图）出发');
    assert.deepEqual([...new Set(route)].sort(), [...MAP_IDS].sort(), role.id + ' 要走到三处地方');
    for (let i = 0; i < route.length; i++) {
      const from = route[i];
      const to = route[(i + 1) % route.length];
      assert.ok(MAP_IDS.includes(from) && MAP_IDS.includes(to), role.id + ' 路线里有不认识的地方');
      if (from === to) continue;
      const legs = routeTo(from, to);
      assert.ok(legs && legs.length === 1, role.id + ' 的 ' + from + '→' + to + ' 应该一程走到');
    }
  }
});

// 假人只保留画面层会用到的走格子接口，避免单测去起浏览器或 Phaser。
class FakeWalker {
  constructor(id, x, y, dir = 'down') {
    this.id = id;
    this.tile = { x, y };
    this.dir = dir;
    this.px = x * 16 + 8;
    this.py = y * 16 + 13;
    this.speed = 68;
    this.path = [];
    this.onArrive = null;
    this.target = null;
    this.sprite = { visible: true };
    this.badge = {
      visible: true,
      setVisible(value) {
        this.visible = value;
      },
      setPosition() {},
    };
  }

  walk(path, then) {
    this.path = path.map(p => ({ x: p.x, y: p.y, dir: p.dir || this.dir }));
    this.onArrive = then;
    if (!this.path.length) this.arrive();
  }

  animate(moving) {
    this.moving = moving;
  }

  follow() {
    const p = this.path.shift();
    if (!p) return;
    this.animate(true);
    this.tile = { x: p.x, y: p.y };
    this.dir = p.dir;
    this.px = p.x * 16 + 8;
    this.py = p.y * 16 + 13;
    if (!this.path.length) this.arrive();
  }

  arrive() {
    const cb = this.onArrive;
    this.onArrive = null;
    if (cb) cb();
  }

  stop() {
    this.path = [];
    this.onArrive = null;
  }

  face(dir) {
    this.dir = dir;
  }
}

function arrival(blocked = false) {
  const loc = { id: 'v_1', map: 'tea', ...VISITOR_SPOTS.tea[0] };
  const away = { ...loc, map: 'market' };
  let modal = null;
  const gate = routeTo('tea', 'market')[0].door;
  const walkers = new Map();
  const scene = {
    map: MAPS.tea,
    player: { tile: { x: 2, y: 14 } },
    deps: {
      game: { ask: () => ({ open: false }) },
      shell: { get: () => ({ modal }), paused: () => false },
    },
  };
  const crowd = blocked
    ? [new FakeWalker('赶集', gate.x, gate.y), new FakeWalker('路人', 13, 18)]
    : [];
  const stroll = createVisitorStroll(scene, {
    walkers,
    visitFeast: { manages: () => false },
    remove: w => walkers.delete(w.id),
    bystanders: () => crowd,
  });
  stroll.sync([away], false);
  stroll.sync([loc], false);
  stroll.enter(loc, at => {
    const w = new FakeWalker(loc.id, at.x, at.y);
    walkers.set(loc.id, w);
    return w;
  });
  return {
    scene,
    stroll,
    walkers,
    loc,
    away,
    gate,
    crowd,
    setModal(value) {
      modal = value;
    },
  };
}

test('过客一动身离图就收起接话提示，走到路口前不再显示', () => {
  const { stroll, walkers, loc, away } = arrival();
  for (let i = 0; i < 60; i++) stroll.frame(50);
  const w = walkers.get(loc.id);
  assert.equal(w.badge.visible, true);
  stroll.sync([away], false);
  assert.equal(w.badge.visible, false);
  stroll.frame(50);
  assert.ok(w.path.length);
  assert.equal(w.badge.visible, false);
});

test('玩家走近搭话时过客站立等候，取消走近后继续走原路', () => {
  const { scene, stroll, walkers, loc } = arrival();
  stroll.frame(50);
  const w = walkers.get(loc.id);
  assert.equal(w.moving, true);
  const at = w.tile;
  const next = w.path[0];
  scene.approaching = w;
  stroll.frame(50);
  assert.equal(w.moving, false);
  assert.deepEqual(w.tile, at);
  scene.approaching = null;
  stroll.frame(50);
  assert.equal(w.moving, true);
  assert.deepEqual(w.tile, { x: next.x, y: next.y });
});

test('从路口入图，绕开赶集人和路人，搭话后续走到落脚点，再从路口离开', () => {
  const { stroll, walkers, loc, away, gate, crowd, setModal } = arrival(true);
  stroll.frame(50);
  assert.equal(walkers.size, 0);
  crowd[0].tile = { x: 14, y: 18 };
  stroll.frame(50);
  const w = walkers.get(loc.id);
  assert.ok(w.path.length > 2);
  const half = w.tile;
  w.stop();
  setModal({ kind: 'visitor' });
  stroll.frame(50);
  assert.deepEqual(w.tile, half);
  setModal(null);
  for (let i = 0; i < 60; i++) {
    stroll.frame(50);
    for (const o of crowd) assert.notDeepEqual(w.tile, o.tile);
  }
  assert.deepEqual(w.tile, { x: loc.x, y: loc.y });
  stroll.sync([away], false);
  assert.ok(stroll.leaving(w.id));
  for (let i = 0; i < 60; i++) stroll.frame(50);
  assert.deepEqual(w.tile, { x: gate.x, y: gate.y });
  assert.equal(walkers.size, 0);
});
