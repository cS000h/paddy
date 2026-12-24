// L1 内容：流动过客的路线与落脚点。按身份在茶摊、集市、渡口之间走，路要一程接得上。
import assert from 'node:assert/strict';
import test from 'node:test';
import { VISITOR_ROLES, VISITOR_SPOTS } from '../../src/content/visitors.js';
import { MAPS, routeTo } from '../../src/content/maps/index.js';
import { chooseVisitorSpot, createVisitorStroll } from '../../src/world/visitor-stroll.js';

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

test('挑落脚点会避开已占的位置，六个都占了就返回空', () => {
  const spots = VISITOR_SPOTS.tea;
  const taken = new Set(spots.slice(0, -1).map(s => s.x + ',' + s.y));
  // 用随机数固定的替身，保证挑到最后一个空位。
  const realRandom = Math.random;
  try {
    Math.random = () => 0;
    const picked = chooseVisitorSpot('tea', taken);
    assert.deepEqual({ x: picked.x, y: picked.y }, { x: spots.at(-1).x, y: spots.at(-1).y });
    const full = new Set(spots.map(s => s.x + ',' + s.y));
    assert.equal(chooseVisitorSpot('tea', full), null);
  } finally {
    Math.random = realRandom;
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
    this.badge = { setPosition() {} };
  }

  walk(path, then) {
    this.path = path.map(p => ({ x: p.x, y: p.y, dir: p.dir || this.dir }));
    this.onArrive = then;
    if (!this.path.length) this.arrive();
  }

  follow() {
    const p = this.path.shift();
    if (!p) return;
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

function strollHarness(mapId, visitor) {
  const walker = new FakeWalker(visitor.id, visitor.x, visitor.y, visitor.dir);
  const walkers = new Map([[walker.id, walker]]);
  const active = [{ ...visitor }];
  const moves = [];
  let syncCalls = 0;
  const game = {
    ask(name) {
      return name === 'visitors' ? { active } : { open: false };
    },
    dispatch(type, input) {
      if (type !== 'visitor.place') return { ok: false };
      const v = active.find(a => a.id === input.id);
      if (!v) return { ok: false };
      moves.push({ ...input });
      v.map = input.map;
      v.x = input.x;
      v.y = input.y;
      v.dir = input.dir;
      return { ok: true };
    },
  };
  const shell = { get: () => ({}), paused: () => false };
  const scene = {
    map: MAPS[mapId],
    deps: { game, shell },
    player: { tile: { x: 0, y: 0 } },
    villagers: [],
    busy: false,
    performer: null,
    feast: null,
    extras: { allWalkers: () => [...walkers.values()] },
  };
  const visitFeast = { manages: () => false };
  const sync = () => {
    syncCalls++;
    if (active[0] && active[0].map !== mapId) walkers.delete(visitor.id);
  };
  const strolling = createVisitorStroll(scene, { walkers, visitFeast, sync });
  return { active, moves, scene, strolling, syncCalls: () => syncCalls, walker, walkers };
}

test('过客走到路口就过图，规则位置换成下一张图的空落脚点', () => {
  const realRandom = Math.random;
  try {
    Math.random = () => 0;
    const start = VISITOR_SPOTS.tea[0];
    const dest = VISITOR_SPOTS.river[0];
    // 邻村菜客从茶摊出发，路线下一站正是渡口。
    const h = strollHarness('tea', {
      id: 'v_cross',
      role: 'grocer',
      map: 'tea',
      x: start.x,
      y: start.y,
      dir: start.dir,
    });
    for (let i = 0; i < 2000; i++) {
      h.strolling.frame(50);
      if (h.active[0].map === 'river') break;
    }
    assert.equal(h.active[0].map, 'river', '到了路口要报给规则，换到下一张图');
    assert.deepEqual(
      { x: h.active[0].x, y: h.active[0].y },
      { x: dest.x, y: dest.y },
      '落点应该是渡口的空落脚点',
    );
    const door = routeTo('tea', 'river')[0].door;
    assert.ok(
      h.moves.some(m => m.map === 'tea' && m.x === door.x && m.y === door.y),
      '到路口前已经把这格报给规则',
    );
    assert.ok(h.syncCalls() > 0, '过图后要清掉旧图上的画面人物');
    assert.equal(h.walkers.has('v_cross'), false);
  } finally {
    Math.random = realRandom;
  }
});
