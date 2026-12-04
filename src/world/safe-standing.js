import { walkable } from '../content/maps/index.js';

export function safeStanding(map, from) {
  if (walkable(map, from.x, from.y)) return from;
  let best = null;
  let distance = Infinity;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const d = Math.abs(x - from.x) + Math.abs(y - from.y);
      if (d < distance && walkable(map, x, y)) {
        best = { ...from, x, y };
        distance = d;
      }
    }
  }
  return best ?? from;
}

// 旧档站在后来添上的物件里时，摆人之前把站位交回端口。
export function restoreStanding(scene) {
  const game = scene.deps.game;
  const old = game.ask('hero');
  const next = safeStanding(scene.map, old);
  if (next !== old) game.dispatch('person.place', { x: next.x, y: next.y, dir: next.dir });
  return next;
}
