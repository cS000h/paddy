// 只演出规则给出的换图。搭话会清掉 Walker 的路径，目的地保留到抵达为止。
import { walkable, routeTo } from '../content/maps/index.js';
import { findPath } from './logic.js';

const same = (a, b) => a && a.x === b.x && a.y === b.y;
export function createVisitorStroll(scene, { walkers, visitFeast, remove, bystanders }) {
  const { game, shell } = scene.deps;
  let previous = new Map();
  const goals = new Map();
  const waiting = new Map();
  const door = map => routeTo(scene.map.id, map)?.[0]?.door;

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

  function free(w, at) {
    if (same(scene.player?.tile, at)) return false;
    if (scene.villagers?.some(v => v.present && (same(v.tile, at) || same(v.path?.[0], at))))
      return false;
    const others = [...(scene.extras?.allWalkers?.() ?? []), ...bystanders()];
    return !others.some(
      o => o !== w && o.sprite.visible && (same(o.tile, at) || same(o.path?.[0], at)),
    );
  }
  function aim(w, to, leaving) {
    const old = goals.get(w.id);
    if (old && same(old.to, to) && old.leaving === leaving) return;
    w.stop();
    if (leaving) w.badge?.setVisible(false);
    goals.set(w.id, { to, leaving, retry: 0 });
  }

  // 只在时辰等事实触发的同步里取位置，玩家刚进图时直接摆在当前落脚点。
  function sync(positions, open) {
    const here = scene.map.id;
    const current = new Map(positions.map(p => [p.id, p]));
    for (const id of [...goals.keys(), ...waiting.keys()]) {
      if (open || !current.has(id)) {
        goals.delete(id);
        waiting.delete(id);
      }
    }
    for (const p of positions) {
      const old = previous.get(p.id);
      const w = walkers.get(p.id);
      if (open || !old) continue;
      if (p.map !== here) {
        waiting.delete(p.id);
        if (w && !visitFeast.manages(w)) {
          const exit = door(p.map);
          if (exit) aim(w, exit, true);
        }
      } else if (!w && old.map !== here) {
        waiting.set(p.id, door(old.map));
      } else if (w && (old.map !== here || !same(old, p))) aim(w, p, false);
    }
    previous = current;
  }
  function enter(v, create) {
    const gate = waiting.get(v.id);
    if (!gate) return false;
    waiting.set(v.id, { ...gate, create });
    return true;
  }
  function frame(delta) {
    if (paused()) return;
    for (const [id, gate] of waiting) {
      if (!gate.create || !free(null, gate)) continue;
      const w = gate.create(gate);
      waiting.delete(id);
      aim(w, previous.get(id), false);
    }
    const dt = Math.min(delta / 1000, 0.05);
    for (const [id, g] of goals) {
      const w = walkers.get(id);
      if (!w || !w.sprite.visible || visitFeast.manages(w)) continue;
      if (scene.approaching === w) {
        w.animate(false);
        continue;
      }
      if (w.path.length && !free(w, w.path[0])) w.stop();
      if (!w.path.length) {
        if (same(w.tile, g.to)) {
          goals.delete(id);
          if (g.leaving) remove(w);
          else w.face(g.to.dir);
          continue;
        }
        if ((g.retry -= dt) > 0) continue;
        const path = findPath(
          (x, y) => walkable(scene.map, x, y) && free(w, { x, y }),
          w.tile,
          g.to,
        );
        if (!path) {
          g.retry = 0.25;
          continue;
        }
        w.speed = 38;
        w.walk(path);
      }
      w.follow(dt);
      w.badge?.setPosition(Math.round(w.px), Math.round(w.py) - 31);
    }
  }
  return {
    sync,
    enter,
    frame,
    leaving: id => goals.get(id)?.leaving,
    destroy() {
      goals.clear();
      waiting.clear();
      previous.clear();
    },
  };
}
