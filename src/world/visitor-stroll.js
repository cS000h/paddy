// 流动过客按身份在茶摊、集市、渡口之间走动，不再一直站桩。
// 每走一格都经 visitor.place 把位置报给规则；规则里的 visitors.positions 始终是可见的这份位置。
// 只押当前地图上的过客：走到路口过图后，等玩家再进那张图时按规则位置摆出来。
import { walkable, routeTo } from '../content/maps/index.js';
import { VISITOR_ROLES, VISITOR_SPOTS } from '../content/visitors.js';
import { findPath } from './logic.js';

const key = (x, y) => x + ',' + y;
/** @param {number[]} range */
const rand = ([a, b]) => a + Math.random() * (b - a);
const LINGER = [4, 9];
const RETRY = [0.6, 1.4];

/** 下一处挑一个没人占的落脚点；六处都被占就先不动。 */
export function chooseVisitorSpot(mapId, taken) {
  const free = (VISITOR_SPOTS[mapId] || []).filter(s => !taken.has(key(s.x, s.y)));
  return free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

/** 这张图上的过客此刻占着的格子（规则位置）。 */
function takenOn(active, mapId, selfId) {
  return new Set(active.filter(v => v.id !== selfId && v.map === mapId).map(v => key(v.x, v.y)));
}

/**
 * @param {object} scene
 * @param {{walkers: Map, visitFeast: object, sync: () => void}} io
 */
export function createVisitorStroll(scene, { walkers, visitFeast, sync }) {
  const { game, shell } = scene.deps;
  /** @type {Map<string, {step: number, mode: string, wait: number, kind?: string, nextMap?: string, tile: {x: number, y: number}, dir?: string}>} */
  const states = new Map();
  let pendingSync = false;

  function paused() {
    const { modal, journal, veil, feastPick, feastStage } = shell.get();
    return (
      !scene.player ||
      modal ||
      journal ||
      shell.paused() ||
      veil ||
      scene.busy ||
      scene.performer?.active ||
      feastPick ||
      feastStage ||
      scene.feast?.open?.() ||
      (scene.map.id === 'tea' && game.ask('banquet').open)
    );
  }

  function stateFor(w, v) {
    let s = states.get(w.id);
    if (s) return s;
    const route = VISITOR_ROLES[v.role]?.route || [v.map];
    let step = route.indexOf(v.map);
    if (step < 0) step = 0;
    s = {
      step,
      mode: 'idle',
      wait: rand(LINGER),
      tile: { x: w.tile.x, y: w.tile.y },
      dir: w.dir,
    };
    states.set(w.id, s);
    return s;
  }

  /** 这一格现在有没有玩家、乡邻、摊主或别的过客/路人站着。 */
  function tileFree(w, x, y) {
    const me = scene.player?.tile;
    if (me && me.x === x && me.y === y) return false;
    if (scene.villagers?.some(v => v.present && v.tile.x === x && v.tile.y === y)) return false;
    const others = scene.extras?.allWalkers?.() || [];
    if (others.some(o => o !== w && o.sprite?.visible && o.tile.x === x && o.tile.y === y))
      return false;
    for (const o of walkers.values()) {
      if (o === w || !o.target) continue;
      if (o.target.x === x && o.target.y === y) return false;
    }
    return true;
  }

  /** 走了一步就把新格子报给规则，talk/fulfill 的站位校验才跟得上。 */
  function syncTile(w, s) {
    const t = w.tile;
    if (s.tile.x === t.x && s.tile.y === t.y && s.dir === w.dir) return;
    s.tile = { x: t.x, y: t.y };
    s.dir = w.dir;
    game.dispatch('visitor.place', { id: w.id, map: scene.map.id, x: t.x, y: t.y, dir: w.dir });
  }

  function nextSpot(w, v, s, mapId) {
    const active = game.ask('visitors').active;
    const taken = takenOn(active, mapId, v.id);
    for (const o of walkers.values()) {
      if (o !== w && o.target) taken.add(key(o.target.x, o.target.y));
    }
    // 同图换处不能还挑自己脚下这一格，否则 findPath 返回空、过客会原地等下一轮。
    taken.add(key(w.tile.x, w.tile.y));
    return { spot: chooseVisitorSpot(mapId, taken), taken, active };
  }

  /** 走到本图另一个落脚点。 */
  function walkLocal(w, v, s) {
    const mapId = scene.map.id;
    const dest = nextSpot(w, v, s, mapId).spot;
    if (!dest) return false;
    const path = findPath(
      (x, y) => walkable(scene.map, x, y) && tileFree(w, x, y),
      w.tile,
      dest,
      4000,
    );
    if (!path || !path.length) return false;
    s.mode = 'walk';
    s.kind = 'local';
    w.target = { x: dest.x, y: dest.y };
    w.walk(path, () => {
      s.mode = 'idle';
      s.wait = rand(LINGER);
      w.face(dest.dir);
    });
    return true;
  }

  /** 走到去下一张图的路口。 */
  function walkToDoor(w, v, s, nextMap) {
    const legs = routeTo(scene.map.id, nextMap);
    if (!legs || legs.length !== 1) return false;
    const door = legs[0].door;
    if (w.tile.x === door.x && w.tile.y === door.y) {
      s.mode = 'cross';
      s.nextMap = nextMap;
      return true;
    }
    const path = findPath(
      (x, y) => walkable(scene.map, x, y) && ((x === door.x && y === door.y) || tileFree(w, x, y)),
      w.tile,
      door,
      4000,
    );
    if (!path || !path.length) return false;
    s.mode = 'walk';
    s.kind = 'door';
    s.nextMap = nextMap;
    w.target = { x: door.x, y: door.y };
    w.walk(path, () => {
      s.mode = 'cross';
    });
    return true;
  }

  /** 跨过路口：落在下一张图的一个空落脚点上，规则位置一起过去。 */
  function cross(w, v, s) {
    const mapId = s.nextMap;
    if (!mapId) return false;
    const active = game.ask('visitors').active;
    const self = active.find(a => a.id === v.id);
    if (!self || self.map !== scene.map.id) return false;
    const dest = chooseVisitorSpot(mapId, takenOn(active, mapId, v.id));
    if (!dest) return false;
    const out = game.dispatch('visitor.place', {
      id: v.id,
      map: mapId,
      x: dest.x,
      y: dest.y,
      dir: dest.dir,
    });
    if (!out.ok) return false;
    pendingSync = true;
    return true;
  }

  /** 歇够了，按身份路线去下一处；同图就换一处站，跨图就走到路口。 */
  function startNext(w, v, s) {
    const route = VISITOR_ROLES[v.role]?.route || [v.map];
    if (route.length < 1) return;
    const step = s.step + 1;
    const nextMap = route[step % route.length];
    if (nextMap === scene.map.id) {
      if (!walkLocal(w, v, s)) return;
      s.step = step;
      return;
    }
    if (!walkToDoor(w, v, s, nextMap)) return;
    s.step = step;
  }

  function tick(w, v, dt) {
    const s = stateFor(w, v);
    w.speed = 38;
    if (s.mode === 'cross') {
      if (cross(w, v, s)) s.mode = 'gone';
      else {
        s.mode = 'idle';
        s.wait = rand(RETRY);
        s.step = Math.max(0, s.step - 1);
      }
      return;
    }
    if (s.mode === 'gone') return;
    if (s.mode === 'walk') {
      if (!w.path.length) {
        // 被玩家搭话或别的原因停下：原地歇一会儿再接着走。
        s.mode = 'idle';
        s.wait = rand(RETRY);
        w.target = null;
        return;
      }
      const next = w.path[0];
      if (!tileFree(w, next.x, next.y)) {
        w.stop();
        s.mode = 'idle';
        s.wait = rand(RETRY);
        w.target = null;
        return;
      }
      w.follow(dt);
      syncTile(w, s);
      w.badge?.setPosition(Math.round(w.px), Math.round(w.py) - 31);
      if (/** @type {string} */ (s.mode) === 'cross') {
        if (cross(w, v, s)) {
          s.mode = 'gone';
          pendingSync = true;
        } else {
          s.mode = 'idle';
          s.wait = rand(RETRY);
          s.step = Math.max(0, s.step - 1);
          w.target = null;
        }
      } else if (/** @type {string} */ (s.mode) === 'idle') w.target = null;
      return;
    }
    s.wait -= dt;
    if (s.wait > 0) return;
    s.wait = rand(LINGER);
    startNext(w, v, s);
  }

  function frame(delta) {
    if (paused()) return;
    const active = new Map(game.ask('visitors').active.map(v => [v.id, v]));
    for (const id of states.keys()) if (!walkers.has(id)) states.delete(id);
    const dt = Math.min(delta / 1000, 0.05);
    for (const [id, w] of walkers) {
      if (!w.sprite.visible || visitFeast.manages(w)) continue;
      const v = active.get(id);
      if (!v) continue;
      tick(w, v, dt);
    }
    if (pendingSync) {
      pendingSync = false;
      sync();
    }
  }

  function destroy() {
    states.clear();
  }

  return { frame, destroy };
}
