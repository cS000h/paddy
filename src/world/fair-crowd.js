// 集场上逛的赶集人：在几个落脚点之间慢慢走，到了站一会儿，面朝摊子；你走近了偶尔有人说一句。
// 只是画面（数据在 content/fair-crowd.js），规则不知道：点不到、不挡路、不进存档，换张图就散了。
import { stallLook } from '../art/stalls.js';
import { Walker } from './actors.js';
import { TILE, findPath } from './logic.js';
import { stallOwnerSlots } from './stall-owners.js';
import { walkable } from '../content/maps/index.js';
import { isFairDay } from '../content/calendar.js';
import {
  CROWD_RULES as R,
  CROWD_LOOKS,
  CROWD_STOPS,
  CROWD_LINES,
  CROWD_NAME,
  MARKET_CLOSE_MINUTE,
} from '../content/fair-crowd.js';

/** @param {number[]} range */
const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const tileKey = (x, y) => x + ',' + y;

const STALL_ART = stallLook('empty');

/** 赶集人不能站的格子：摊棚盖住的格子和摊主活动的南侧三格。 */
export function crowdBlockedTiles(scene) {
  const blocked = new Set();
  for (const part of scene.scenery ?? []) {
    if (part.kind !== 'stall') continue;
    // 按美术格子的实际尺寸算，不用 sprite.getBounds()：实测包围盒每边多出 1px，
    // 直接按包围盒铺格子会把摊主站的那排也封掉。
    const left = part.x * TILE + 8 - STALL_ART.ax;
    const right = left + STALL_ART.grid.w;
    const top = (part.y + 1) * TILE - STALL_ART.ay;
    const bottom = (part.y + 1) * TILE;
    for (let y = Math.floor(top / TILE); y <= Math.floor((bottom - 1) / TILE); y++)
      for (let x = Math.floor(left / TILE); x <= Math.floor((right - 1) / TILE); x++)
        blocked.add(tileKey(x, y));
    for (const { x, y } of stallOwnerSlots(scene.map, part.x, part.y)) blocked.add(tileKey(x, y));
  }
  return blocked;
}

/** 这个格子此刻是否已被玩家、其他行人或别的赶集人占着。 */
export function crowdSpotFree(scene, people, self, x, y) {
  const me = scene.player?.tile;
  if (me && me.x === x && me.y === y) return false;
  if (scene.villagers?.some(v => v.present && v.tile.x === x && v.tile.y === y)) return false;
  const others = scene.extras?.allWalkers?.() || [];
  if (
    others.some(
      w => (w.tile.x === x && w.tile.y === y) || (w.path?.[0]?.x === x && w.path[0].y === y),
    )
  )
    return false;
  for (const p of people) {
    if (p === self) continue;
    if (p.tile.x === x && p.tile.y === y) return false;
    if (p.at && p.at.x === x && p.at.y === y) return false;
  }
  return true;
}

export function createFairCrowd(scene) {
  if (scene.map.id !== 'market') return { walkers: () => [], frame() {}, destroy() {} };
  const { game } = scene.deps;
  const blocked = crowdBlockedTiles(scene);
  const open = (x, y) => walkable(scene.map, x, y) && !blocked.has(tileKey(x, y));
  const stops = CROWD_STOPS.filter(([x, y]) => open(x, y)).map(([x, y]) => ({ x, y }));
  const kind = game.ask('almanac').today
    ? 'feast'
    : isFairDay(game.ask('clock').day)
      ? 'fair'
      : 'normal';
  const night = () => game.ask('clock').minute >= MARKET_CLOSE_MINUTE;
  /** @type {Array<Walker & {wait: number, at: {x: number, y: number}}>} */
  const people = [];
  const clear = (self, x, y) => open(x, y) && crowdSpotFree(scene, people, self, x, y);
  let chat = rand(R.every) / 2;
  let populated = false;

  function populate() {
    // 第一帧时摊主和过客已经摆好，这时再挑位置，才能躲开此刻站着的人。
    const free = stops.filter(s => clear(null, s.x, s.y)).sort(() => Math.random() - 0.5);
    for (let i = 0; i < Math.min(R.count[kind], free.length); i++) {
      const at = free[i];
      const w = /** @type {(typeof people)[number]} */ (
        new Walker(scene, CROWD_LOOKS[i % CROWD_LOOKS.length], at.x, at.y, 'up')
      );
      w.speed = 34;
      w.wait = rand(R.linger);
      w.at = at;
      people.push(w);
    }
  }

  function wander(w) {
    const taken = new Set(people.map(p => p.at));
    const next = pick(stops.filter(s => !taken.has(s) && clear(w, s.x, s.y)));
    if (!next) return;
    const path = findPath((x, y) => clear(w, x, y), w.tile, next, 600);
    if (!path) return;
    w.at = next;
    w.walk(path, () => {
      w.face(next.y >= 17 ? 'up' : pick(['left', 'right', 'down']));
      w.wait = rand(R.linger);
    });
  }

  function frame(delta) {
    if (!populated) {
      if (!scene.extras) return;
      populated = true;
      populate();
    }
    const dt = delta / 1000;
    const hide = night();
    for (const w of people) {
      w.setVisible(!hide);
      if (hide) continue;
      if (w.path.length) {
        const next = w.path[0];
        if (!clear(w, next.x, next.y)) {
          w.stop();
          w.at = w.tile;
          w.wait = rand(R.linger);
          continue;
        }
      }
      if (w.follow(dt)) continue;
      w.wait -= dt;
      if (w.wait <= 0) {
        w.wait = rand(R.linger);
        wander(w);
      }
    }
    if (hide || scene.deps.shell.paused() || !scene.player) return;
    chat -= dt;
    if (chat > 0) return;
    chat = rand(R.every);
    const me = scene.player.tile;
    const near = people.filter(
      w => Math.max(Math.abs(w.tile.x - me.x), Math.abs(w.tile.y - me.y)) <= R.hear,
    );
    if (near.length) scene.deps.shell.toast(`${CROWD_NAME}：“${pick(CROWD_LINES[kind])}”`);
  }

  function destroy() {
    populated = true;
    for (const w of people) {
      w.sprite.destroy();
      w.shadow.destroy();
    }
    people.length = 0;
  }

  return { walkers: () => people, frame, destroy };
}
