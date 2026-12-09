// 这层只摆精灵；不把它们放进村民或过客列表，也不替规则发事。
import { Walker } from './actors.js';
import { findPath } from './logic.js';
import { actAt, walkable } from '../content/maps/index.js';
import { isFairDay } from '../content/calendar.js';
import { WAYFOLK, WAYFOLK_RULES as R, WAYFOLK_LOOKS, WAYFOLK_TALK } from '../content/wayfolk.js';

/** @param {number[]} range */
const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const period = minute =>
  minute < R.morningEnd ? 'morning' : minute < R.eveningAt ? 'day' : 'evening';

export function createWayfolk(scene) {
  const spec = WAYFOLK[scene.map.id];
  if (!spec) return { frame() {}, destroy() {} };

  const { game, shell } = scene.deps;
  const walk = (x, y) => walkable(scene.map, x, y) && !actAt(scene.map, x, y)?.to;
  const stops = spec.stops.filter(([x, y]) => walk(x, y)).map(([x, y]) => ({ x, y }));
  const guest = Math.random() < R.guestChance;
  const guestLook = guest ? pick(WAYFOLK_LOOKS.guest) : null;
  const startLook = Math.floor(Math.random() * WAYFOLK_LOOKS.local.length);
  const people = [];
  let chat = rand(R.every);
  let targetCount = 0;
  let weather = null,
    dayAt = null,
    minuteAt = null,
    wet = false;

  function remove(index) {
    const [{ w }] = people.splice(index, 1);
    w.sprite.destroy();
    w.shadow.destroy();
  }

  function fade(delta) {
    // 还没淡完就恢复人数时，沿着当前透明度反向走，不重复生成。
    for (let i = people.length - 1; i >= 0; i--) {
      const { w } = people[i];
      const staying = i < targetCount;
      const alpha = w.sprite.alpha + (staying ? delta : -delta) / R.fade;
      if (!staying && alpha <= 0) remove(i);
      else {
        const shown = Math.max(0, Math.min(1, alpha));
        w.sprite.setAlpha(shown);
        w.shadow.setAlpha(shown);
      }
    }
  }

  function population(day, minute) {
    const index = minute < R.morningEnd ? 0 : minute < R.eveningAt ? 1 : 2;
    const total =
      minute < R.close ? Math.max(0, spec.count[index] - (isFairDay(day) ? R.fairLess : 0)) : 0;
    targetCount = Math.min(stops.length, wet ? Math.floor(total * R.wetScale) : total);
    const occupied = new Set(people.map(p => p.at));
    while (people.length < targetCount) {
      const index = people.length;
      const at = pick(stops.filter(s => !occupied.has(s)));
      const outsider = index === 1 && guest;
      const look = outsider
        ? guestLook
        : WAYFOLK_LOOKS.local[(startLook + index) % WAYFOLK_LOOKS.local.length];
      const w = new Walker(scene, look, at.x, at.y, 'down');
      w.sprite.setName('wayfolk').setAlpha(0);
      w.shadow.setName('wayfolk-shadow').setAlpha(0);
      w.speed = R.speed;
      people.push({ w, at, outsider, wait: rand(R.linger) });
      occupied.add(at);
    }
  }

  function wander(p) {
    const taken = new Set(people.map(other => other.at));
    const next = pick(stops.filter(s => !taken.has(s)));
    if (!next) return;
    const path = findPath(walk, p.w.tile, next);
    if (!path?.length) return;
    p.at = next;
    p.w.walk(path, () => (p.wait = rand(R.linger)));
  }

  function speak(when) {
    const { modal, journal, veil, feastPick, feastStage } = shell.get();
    if (
      !scene.player ||
      modal ||
      journal ||
      shell.paused() ||
      veil ||
      scene.busy ||
      scene.performer?.active ||
      feastPick ||
      feastStage ||
      scene.feast?.quiet?.()
    )
      return;
    if (scene.map.id === 'tea' && game.ask('banquet').open) return;
    const me = scene.player.tile;
    const nearby = people
      .slice(0, targetCount)
      .filter(({ w }) => Math.max(Math.abs(w.tile.x - me.x), Math.abs(w.tile.y - me.y)) <= R.hear);
    if (!nearby.length) return;
    const talk = WAYFOLK_TALK[pick(nearby).outsider ? 'guest' : 'local'];
    shell.toast(`${talk.name}：“${pick(talk[wet ? 'wet' : when])}”`);
  }

  function frame(delta) {
    const { day, minute } = game.ask('clock');
    if (day !== dayAt || minute !== minuteAt || scene.weather !== weather) {
      dayAt = day;
      minuteAt = minute;
      weather = scene.weather;
      wet = (weather ?? game.ask('weather')).tags.includes('wet');
      population(day, minute);
    }
    fade(delta);
    if (!people.length) return;

    const dt = delta / 1000;
    if (!shell.paused()) {
      for (const p of people.slice(0, targetCount)) {
        if (p.w.follow(dt)) continue;
        p.wait -= dt;
        if (p.wait <= 0) {
          p.wait = rand(R.linger);
          wander(p);
        }
      }
    }
    chat -= dt;
    if (chat <= 0) {
      chat = rand(R.every);
      speak(period(minute));
    }
  }

  return {
    frame,
    destroy: () => {
      while (people.length) remove(people.length - 1);
    },
  };
}
