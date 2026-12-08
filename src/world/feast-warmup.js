// 席前暖场：已坐下的村民见到最爱菜冒 note，fresh/fits 菜循环两帧热气。
import { feastSteam } from '../art/feast-table.js';
import { BANQUET_STAGE } from '../content/feast-stage.js';
import { PEOPLE } from '../content/people.js';
import { DEPTH } from './depth.js';
import { showEmote } from './emotes.js';
import { gridToCanvas } from './textures.js';
import { TEA_FEAST_SEATS } from '../content/maps/village.js';
import { TILE } from './logic.js';
import { greetLine, lineText } from './banter.js';

const GREET_RANGE = 2 * TILE;
const distanceFrom = (player, seat) => Math.hypot(seat.px - player.px, seat.py - player.py);
const nearTable = player => TEA_FEAST_SEATS.some(seat => distanceFrom(player, seat) <= GREET_RANGE);
const GREET_REST = 30000;

/** @param {{open: boolean, quiet: boolean, sat: boolean, player: {px: number, py: number},
 * seats: Array<{id: string, px: number, py: number}>, hands?: number,
 * minute: number, now: number}} view
 */
export function welcomeCue({ open, quiet, sat, player, seats, hands, minute, now }, state) {
  if (quiet) return { state };
  const near = open && !sat && nearTable(player);
  if (!near || state.near) return { state: { ...state, near } };
  const next = { ...state, near };
  if (!seats.length) return { state };
  if (now - state.last < GREET_REST) return { state: next };
  const speaker = seats.reduce((a, b) =>
    distanceFrom(player, a) <= distanceFrom(player, b) ? a : b,
  );
  const kind = hands ? 'dish' : minute < 13 * 60 ? 'early' : 'late';
  return { state: { near, last: now }, cue: { who: speaker.id, kind } };
}

const visits = new WeakMap();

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
  const { game, shell } = scene.deps;
  const hero = game.ask('hero').id;
  let visit = { near: false, last: -Infinity };
  let day, minute, sat, menu;
  function sync() {
    const clock = game.ask('clock');
    const view = game.ask('banquet');
    day = clock.day;
    minute = clock.minute;
    sat = view.sat;
    menu = view.menu;
    if (visits.get(game)?.day !== day) visits.set(game, { day, last: -Infinity });
    visit.last = visits.get(game).last;
  }
  sync();
  const off = game.onCommit(sync);

  function greet(open, seats, quiet) {
    if (quiet || shell.paused()) return;
    const player = scene.player;
    const at = { open, quiet, sat, player, minute, seats: [], now: scene.game.loop.now };
    if (open && !sat && nearTable(player) && !visit.near) {
      at.hands = game.ask('table').hands.length;
      at.seats = seats.filter(
        s =>
          s.id !== hero &&
          scene.villagers.some(v => v.id === s.id && v.present && scene.feast.seated(v)),
      );
    }
    const { state, cue } = welcomeCue(at, visit);
    visit = state;
    if (!cue) return;
    visits.set(game, { day, last: visit.last });
    const item = greetLine(
      day,
      cue.who,
      cue.kind,
      menu.find(d => d.by === cue.who),
    );
    const { text, ai } = lineText(scene, item);
    shell.toast(text, false, false, cue.who, ai);
  }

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
      greet(open, seats, quiet);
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
    destroy() {
      off();
      clear();
    },
  };
}
