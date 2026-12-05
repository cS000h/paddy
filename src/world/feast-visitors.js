// 只演茶摊过客的走动和招呼，不改过客任务、宴席名单或存档。
import { showEmote } from './emotes.js';
import { feastVisitorRoom, feastWalkable } from './feast-view.js';
import { dirTo, findPath } from './logic.js';
import { tileOccupied } from './target.js';

const upperStops = [
  { x: 14, y: 6 },
  { x: 15, y: 7 },
  { x: 16, y: 6 },
  { x: 18, y: 5 },
  { x: 18, y: 6 },
];
const roadStops = [
  { x: 15, y: 14 },
  { x: 17, y: 14 },
  { x: 19, y: 14 },
];
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const nearby = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 2;

export function createFeastVisitors(scene) {
  function tick(w, dt, onRoad) {
    const player = scene.player;
    const isNear = nearby(w.tile, player.tile);
    if (!isNear) w.feastGreeted = false;
    if (scene.approaching === w) {
      w.animate(false);
      return;
    }
    w.feastWait = Math.max(0, (w.feastWait ?? 1.6) - dt);
    if (isNear && !w.feastGreeted && !w.path.length && !w.emote) {
      w.feastGreeted = true;
      w.feastWait = Math.max(w.feastWait, 2.2);
      w.face(dirTo(w.tile, player.tile));
      showEmote(scene, w, 'tea');
      return;
    }
    const walk = (x, y) =>
      (onRoad
        ? x >= 15 && x <= 19 && y >= 14 && y <= 15
        : x >= 14 && x <= 18 && y >= 5 && (y <= 6 || (x <= 15 && y === 7))) &&
      feastVisitorRoom(x, y) &&
      feastWalkable(scene, x, y) &&
      (x !== player.tile.x || y !== player.tile.y) &&
      !tileOccupied(scene, x, y, w);
    if (w.path.length) {
      const next = w.path[0];
      if (!walk(next.x, next.y)) {
        w.stop();
        w.feastWait = 1.2;
      } else w.follow(dt);
      return;
    }
    if (w.feastWait > 0 || w.emote) return;

    const selected = (onRoad ? roadStops : upperStops)
      .filter(stop => distance(w.tile, stop) > 1 && !nearby(stop, player.tile))
      .map(stop => ({ stop, path: findPath(walk, w.tile, stop, 32) }))
      .filter(({ path }) => path?.length > 0 && path.length <= 5)
      .sort((a, b) => a.path.length - b.path.length);
    const next = selected.find(({ stop }) => stop !== w.feastLastStop) ?? selected[0];
    w.feastWait = 2;
    if (!next) return;
    w.feastLastStop = next.stop;
    w.walk(next.path, () => {
      w.face(dirTo(w.tile, { x: 12, y: 10 }));
      w.feastWait = 2.4 + (next.stop.x % 3) * 0.65;
    });
  }

  return (walkers, delta) => {
    if (!scene.feast?.open() || scene.busy || scene.deps.shell.paused()) return;
    const dt = Math.min(0.05, delta / 1000);
    for (const w of walkers) {
      if (!w.feastAnchor) continue;
      const { x, y } = w.feastAnchor;
      const upper = x >= 14 && x <= 18 && y >= 5 && (y <= 6 || (x <= 15 && y === 7));
      const road = x >= 15 && x <= 19 && y >= 14 && y <= 15;
      if (!upper && !road) continue;
      tick(w, dt, road);
      w.badge.setPosition(Math.round(w.px), Math.round(w.py) - 31);
    }
  };
}
