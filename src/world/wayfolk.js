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
  const app = scene.game.canvas.closest('#app');
  const walk = (x, y) => walkable(scene.map, x, y) && !actAt(scene.map, x, y)?.to;
  const stops = spec.stops.filter(([x, y]) => walk(x, y)).map(([x, y]) => ({ x, y }));
  const guest = Math.random() < R.guestChance;
  const guestLook = guest ? pick(WAYFOLK_LOOKS.guest) : null;
  const startLook = Math.floor(Math.random() * WAYFOLK_LOOKS.local.length);
  const people = [];
  let chat = rand(R.every);
  let weather = null,
    dayAt = null,
    minuteAt = null,
    wet = false;

  function remove() {
    const { w } = people.pop();
    w.stop();
    w.sprite.destroy();
    w.shadow.destroy();
  }

  function population(day, minute) {
    const index = minute < R.morningEnd ? 0 : minute < R.eveningAt ? 1 : 2;
    const total =
      minute < R.close ? Math.max(0, spec.count[index] - (isFairDay(day) ? R.fairLess : 0)) : 0;
    const count = Math.min(stops.length, wet ? Math.floor(total * R.wetScale) : total);
    while (people.length > count) remove();
    const occupied = new Set(people.map(p => p.at));
    while (people.length < count) {
      const index = people.length;
      const at = pick(stops.filter(s => !occupied.has(s)));
      const outsider = index === 1 && guest;
      const look = outsider
        ? guestLook
        : WAYFOLK_LOOKS.local[(startLook + index) % WAYFOLK_LOOKS.local.length];
      const w = new Walker(scene, look, at.x, at.y, 'down');
      w.sprite.setName('wayfolk');
      w.shadow.setName('wayfolk-shadow');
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
    const { modal, veil, feastPick, feastStage } = shell.get();
    if (
      !scene.player ||
      modal ||
      shell.paused() ||
      veil ||
      scene.busy ||
      scene.performer?.active ||
      feastPick ||
      feastStage ||
      scene.feast?.quiet?.() ||
      app?.querySelector('[data-id="journal"]:not([hidden]), .captions .caption')
    )
      return;
    if (scene.map.id === 'tea' && game.ask('banquet').open) return;
    const me = scene.player.tile;
    const nearby = people.filter(
      ({ w }) => Math.max(Math.abs(w.tile.x - me.x), Math.abs(w.tile.y - me.y)) <= R.hear,
    );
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
    if (!people.length) return;

    const dt = delta / 1000;
    if (!shell.paused()) {
      for (const p of people) {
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
      while (people.length) remove();
    },
  };
}
