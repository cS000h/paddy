// 集市开着摊位的非居民摊主（肉摊老张、菜苗摊孙婶、货郎老陈、鱼摊钱嫂）：
// 站在摊棚南侧（y = s.y + 1）面朝北（'up'），在摊位南侧 3 格之间小步挪动、做理货姿势或左右张望；
// 19:00（minute >= 1140）后随赶集人收摊隐藏；山货茶摊由云姑本人站在摊旁，不另画假人。
import { Walker } from './actors.js';
import { dirTo, findPath, standBeside } from './logic.js';
import { syncStalls } from './stalls.js';
import { walkable } from '../content/maps/index.js';
import { isFairDay } from '../content/calendar.js';
import { STALLS } from '../content/stalls.js';
import { outfitLook } from '../content/wardrobe.js';

const NIGHT_MINUTE = 1140;
const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const nearSpot = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;

// 各非居民摊主的发式与春夏/秋冬衣裳轮换表（全部取自 content/wardrobe.js）
export const STALL_OWNER_STYLE = Object.freeze({
  meat: {
    hair: 'short',
    warm: ['cook', 'field', 'ink', 'denim'],
    cool: ['winter', 'harvest', 'dungarees', 'plum'],
    offset: 0,
  },
  veg: {
    hair: 'bun',
    warm: ['field', 'tea', 'lotus', 'cook'],
    cool: ['harvest', 'winter', 'feast', 'bamboo'],
    offset: 1,
  },
  peddler: {
    hair: 'cap',
    warm: ['bamboo', 'cloud', 'stripe', 'field'],
    cool: ['dungarees', 'harvest', 'ink', 'winter'],
    offset: 2,
  },
  fish: {
    hair: 'sidebun',
    warm: ['ink', 'denim', 'stripe', 'cook'],
    cool: ['rain', 'winter', 'plum', 'hoodie'],
    offset: 3,
  },
});

/** 19:00 后集市收摊。 */
export const isStallNight = minute => minute >= NIGHT_MINUTE;

/** 按摊位、季节与日期确定性算出非居民摊主的外观；居民摊主或空摊返回 null。 */
export function stallOwnerLook(id, season, day) {
  if (!id || STALLS[id]?.resident) return null;
  const spec = STALL_OWNER_STYLE[id];
  if (!spec) return null;
  const pool = season >= 2 ? spec.cool : spec.warm;
  const idx = (((day + spec.offset) % pool.length) + pool.length) % pool.length;
  return outfitLook('hero', pool[idx], spec.hair);
}

/** 摊棚南侧 3 格（s.x - 1 到 s.x + 1，y = s.y + 1）里能站人的格子。 */
export function stallOwnerSlots(map, sx, sy) {
  const y = sy + 1;
  return [sx - 1, sx, sx + 1].filter(x => walkable(map, x, y)).map(x => ({ x, y }));
}

/** 从摊位台词里取当下那一句吆喝。 */
export function stallOwnerCall(id, day, minute) {
  const stall = STALLS[id];
  const calls = isFairDay(day) ? stall.lines.fair : stall.lines.hawk;
  return calls[(day + Math.floor(minute / 60)) % calls.length];
}

/** 点摊主时挑选既挨着摊主又够得着摊位的落脚格，免得从远侧点过去被规则判太远。 */
export function standForStallOwner(walk, from, ownerTile, stallCenter) {
  let best = null;
  for (const [dx, dy] of [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ]) {
    const x = ownerTile.x + dx;
    const y = ownerTile.y + dy;
    if (!walk(x, y) || !nearSpot({ x, y }, stallCenter)) continue;
    const path = findPath(walk, from, { x, y });
    if (path && (!best || path.length < best.path.length)) {
      best = { x, y, dir: dirTo({ x, y }, ownerTile), path };
    }
  }
  return best || standBeside(walk, from, ownerTile);
}

/** 复用摊位现有规则打开对应买卖；若玩家站在摊主外侧够不着摊棚，先挪近一步再打开。 */
export function touchStall(scene, thing) {
  const { game, shell, platform } = scene.deps;
  const id = game.ask('stalls')[thing.spot];
  if (!id) {
    scene.player.face(dirTo(scene.player.tile, thing));
    return shell.toast('今天这个摊位空着，集日才摆满。');
  }
  const entry = thing.owner || scene.extras?.stallOwners?.bySpot(thing.spot) || null;
  const here = scene.player.tile;
  if (!nearSpot(here, thing)) {
    const walk = (x, y) =>
      walkable(scene.map, x, y) && (x !== entry?.walker.tile.x || y !== entry?.walker.tile.y);
    const goal =
      [
        ...stallOwnerSlots(scene.map, thing.x, thing.y),
        ...[thing.x - 1, thing.x, thing.x + 1]
          .filter(x => walkable(scene.map, x, thing.y - 1))
          .map(x => ({ x, y: thing.y - 1 })),
      ]
        .map(p => ({ p, path: findPath(walk, here, p) }))
        .filter(r => r.path)
        .sort((a, b) => a.path.length - b.path.length)[0] || null;
    if (goal) {
      scene.approaching = entry?.walker || null;
      return scene.player.walk(goal.path, () => {
        scene.approaching = null;
        touchStall(scene, thing);
      });
    }
  }
  const targetTile = entry?.walker.sprite.visible ? entry.walker.tile : thing;
  scene.player.face(dirTo(here, targetTile));
  if (entry?.walker.sprite.visible) {
    entry.walker.stop();
    entry.walker.setPose(null);
    entry.walker.face(dirTo(entry.walker.tile, here));
    entry.phase = 'interact';
    entry.timer = 2.8;
  }
  platform.audio.play('talk');
  const { day, minute } = game.ask('clock');
  const out = scene.send('market.visit', thing, { shop: 'stall.' + id });
  if (!out.ok) return;
  shell.toast(`${STALLS[id].owner}：“${stallOwnerCall(id, day, minute)}”`);
  return shell.set({
    modal: { kind: 'market', shop: 'stall.' + id, label: undefined, x: thing.x, y: thing.y },
  });
}

export function createStallOwners(scene) {
  if (scene.map.id !== 'market') {
    return {
      sync: () => syncStalls(scene),
      frame() {},
      destroy() {},
      walkers: () => [],
      at: () => null,
      nearPixel: () => null,
      bySpot: () => null,
      interact() {},
    };
  }
  const { game, shell } = scene.deps;
  /** @type {Map<number, any>} */
  const owners = new Map();

  function drop(spot) {
    const e = owners.get(spot);
    if (!e) return;
    e.walker.emote?.destroy();
    e.walker.sprite.destroy();
    e.walker.shadow.destroy();
    owners.delete(spot);
  }

  function occupied(x, y, self) {
    if (scene.player?.tile.x === x && scene.player?.tile.y === y) return true;
    if (scene.villagers?.some(v => v.present && v.tile.x === x && v.tile.y === y)) return true;
    for (const e of owners.values()) {
      if (e !== self && e.walker.sprite.visible && e.walker.tile.x === x && e.walker.tile.y === y)
        return true;
    }
    return false;
  }

  function sync() {
    syncStalls(scene);
    const out = game.ask('stalls');
    const { season, day, minute } = game.ask('clock');
    const hide = isStallNight(minute);
    const wanted = new Map();
    for (const [kind, sx, sy, data] of scene.map.objects) {
      if (kind !== 'stall' || data?.spot === undefined) continue;
      const id = out[data.spot];
      const look = stallOwnerLook(id, season, day);
      if (!look) continue;
      wanted.set(data.spot, { spot: data.spot, id, sx, sy, look });
    }
    for (const [spot, e] of owners) {
      const w = wanted.get(spot);
      if (!w || w.id !== e.stallId || w.look !== e.look) drop(spot);
    }
    for (const [spot, w] of wanted) {
      const cur = owners.get(spot);
      if (cur) {
        if (hide && cur.walker.sprite.visible) {
          cur.walker.stop();
          cur.walker.setPose(null);
        }
        cur.walker.setVisible(!hide);
        continue;
      }
      const slots = stallOwnerSlots(scene.map, w.sx, w.sy);
      if (!slots.length) continue;
      const start = slots.find(p => p.x === w.sx) || slots[0];
      const walker = new Walker(scene, w.look, start.x, start.y, 'up');
      walker.speed = 26;
      walker.setVisible(!hide);
      const stall = STALLS[w.id];
      const entry = {
        spot,
        stallId: w.id,
        sx: w.sx,
        sy: w.sy,
        look: w.look,
        slots,
        walker,
        phase: 'idle',
        timer: rand([0.8, 2.0]),
        thing: null,
      };
      entry.thing = {
        act: 'stall',
        spot,
        x: w.sx,
        y: w.sy,
        label: `${stall.name} · ${stall.owner}：看看摊子上的货`,
        owner: entry,
      };
      owners.set(spot, entry);
    }
  }

  function stepNext(e) {
    const roll = Math.random();
    if (roll < 0.32) {
      const choices = e.slots.filter(p => p.x !== e.walker.tile.x && !occupied(p.x, p.y, e));
      if (choices.length) {
        const goal = pick(choices);
        const walk = (x, y) =>
          walkable(scene.map, x, y) &&
          y === e.sy + 1 &&
          Math.abs(x - e.sx) <= 1 &&
          !occupied(x, y, e);
        const path = findPath(walk, e.walker.tile, goal);
        if (path?.length) {
          e.phase = 'walk';
          e.walker.walk(path, () => {
            e.walker.face('up');
            e.phase = 'idle';
            e.timer = rand([1.4, 2.8]);
          });
          return;
        }
      }
    }
    if (roll < 0.56) {
      e.walker.face(Math.random() < 0.5 ? 'left' : 'right');
      e.phase = 'glance';
      e.timer = rand([0.65, 1.25]);
      return;
    }
    e.walker.face('up');
    e.walker.setPose(Math.random() < 0.5 ? 'raise' : 'strike');
    e.phase = 'work';
    e.timer = rand([0.45, 0.85]);
  }

  function frame(delta) {
    const dt = Math.min(0.05, delta / 1000);
    const hide = isStallNight(game.ask('clock').minute);
    for (const e of owners.values()) {
      if (hide) {
        if (e.walker.sprite.visible) {
          e.walker.stop();
          e.walker.setPose(null);
          e.walker.setVisible(false);
        }
        continue;
      }
      if (!e.walker.sprite.visible) {
        e.walker.setVisible(true);
        e.walker.face('up');
        e.phase = 'idle';
        e.timer = rand([1.0, 2.2]);
      }
      if (shell.paused() || scene.approaching === e.walker) continue;
      const next = e.walker.path[0];
      if (next && scene.player?.tile.x === next.x && scene.player?.tile.y === next.y) {
        e.walker.stop();
        e.walker.face('up');
        e.phase = 'idle';
        e.timer = 1.0;
        continue;
      }
      if (e.walker.follow(dt)) continue;
      e.timer -= dt;
      if (e.timer > 0) continue;
      if (e.phase === 'work') {
        e.walker.setPose(null);
        e.walker.face('up');
        e.phase = 'idle';
        e.timer = rand([1.6, 3.4]);
      } else if (e.phase === 'glance' || e.phase === 'interact') {
        e.walker.face('up');
        e.phase = 'idle';
        e.timer = rand([1.4, 3.0]);
      } else {
        stepNext(e);
      }
    }
  }

  const visible = () => [...owners.values()].filter(e => e.walker.sprite.visible);

  return {
    sync,
    frame,
    destroy() {
      for (const spot of [...owners.keys()]) drop(spot);
    },
    walkers: () => visible().map(e => e.walker),
    at: (x, y) => visible().find(e => e.walker.tile.x === x && e.walker.tile.y === y) || null,
    nearPixel: (wx, wy) =>
      visible().find(
        e => Math.abs(e.walker.px - wx) < 9 && wy < e.walker.py + 3 && wy > e.walker.py - 28,
      ) || null,
    bySpot: spot => visible().find(e => e.spot === spot) || null,
    interact: entry => touchStall(scene, entry.thing),
  };
}
