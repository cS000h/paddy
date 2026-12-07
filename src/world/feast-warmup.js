// 席前暖场：已坐下的村民见到最爱菜冒 note，fresh/fits 菜循环两帧热气。
import { feastSteam } from '../art/feast-table.js';
import { BANQUET_STAGE } from '../content/feast-stage.js';
import { PEOPLE } from '../content/people.js';
import { DEPTH } from './depth.js';
import { showEmote } from './emotes.js';
import { gridToCanvas } from './textures.js';

/** 纯函数：返回当前帧需要冒出嘴馋记号的落座村民（选盘与放映期间返回空数组）。 */
export function warmupCues({ seats = [], dishes = [], now = 0, last = new Map(), quiet = false }) {
  if (quiet || !seats.length || !dishes.length) return [];
  const cues = [];
  for (const s of seats) {
    const fav = PEOPLE[s.id]?.favorite;
    if (!fav) continue;
    const onTable = dishes.some(d => d.base === fav && (d.left ?? d.portions ?? 1) > 0);
    if (!onTable) continue;
    const prev = last instanceof Map ? last.get(s.id) : last?.[s.id];
    const phase = ((s.seat ?? 0) % 7) * 900;
    if (prev == null ? now >= phase : now - prev >= BANQUET_STAGE.warmupGap) {
      cues.push({ who: s.id, kind: 'note', seat: s.seat });
    }
  }
  return cues;
}

export function createFeastWarmup(scene, scenery) {
  const lastCrave = new Map();
  const steams = new Map();

  function steamKey(phase) {
    const key = 'feast:steam:' + phase;
    if (!scene.textures.exists(key)) scene.textures.addCanvas(key, gridToCanvas(feastSteam(phase)));
    return key;
  }

  function clear() {
    for (const image of steams.values()) image.destroy();
    steams.clear();
  }

  function syncSteam(dishes, breath) {
    const phase = Math.floor(breath / 390) % 2;
    const key = steamKey(phase);
    const active = new Set();
    for (const d of dishes) {
      if (d.common || !(d.fresh || d.fits) || d.left <= 0) continue;
      const pt = scenery.dishPoint?.(d.id);
      if (!pt) continue;
      active.add(d.id);
      let image = steams.get(d.id);
      if (!image) {
        image = scene.add
          .image(Math.round(pt.x), Math.round(pt.y - 11), key)
          .setDepth(DEPTH.emote - 1);
        steams.set(d.id, image);
      } else {
        image.setPosition(Math.round(pt.x), Math.round(pt.y - 11));
        if (image.texture.key !== key) image.setTexture(key);
      }
    }
    for (const [id, image] of steams) {
      if (active.has(id)) continue;
      image.destroy();
      steams.delete(id);
    }
  }

  return {
    frame({ open, seats = [], dishes = [], quiet = false, breath = 0 }) {
      if (!open) return clear();
      syncSteam(dishes, breath);
      if (quiet) return;
      for (const cue of warmupCues({ seats, dishes, now: breath, last: lastCrave, quiet })) {
        const actor = scene.villagers.find(v => v.id === cue.who);
        if (!actor || actor.emote) continue;
        showEmote(scene, actor, cue.kind);
        lastCrave.set(cue.who, breath);
      }
    },
    clear,
    destroy: clear,
  };
}
