// 只摆画面：不登记成可交互的人，不发命令，不进存档。
import { wareArt } from '../art/index.js';
import { actAt, walkable } from '../content/maps/index.js';
import { isFairDay } from '../content/calendar.js';
import {
  WAYFOLK,
  WAYFOLK_RULES as R,
  WAYFOLK_LOOKS,
  WAYFOLK_TALK,
  WAYFOLK_WEIGHTS,
} from '../content/wayfolk.js';
import { Walker } from './actors.js';
import { createCarryLayers } from './carry-actors.js';
import { findPath } from './logic.js';
import { gridToCanvas } from './textures.js';

/** @param {number[]} range */
const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const period = minute =>
  minute < R.morningEnd ? 'morning' : minute < R.eveningAt ? 'day' : 'evening';

function weighted(stops, weights) {
  let n = Math.random() * stops.reduce((sum, stop) => sum + weights[stop.reason], 0);
  return stops.find(stop => (n -= weights[stop.reason]) < 0) ?? stops.at(-1);
}

export function createWayfolk(scene) {
  const spec = WAYFOLK[scene.map.id];
  if (!spec) return { walkers: () => [], frame() {}, destroy() {} };

  const { game, shell } = scene.deps;
  const occupied = at =>
    scene.extras
      ?.allWalkers?.()
      .some(w => [w.tile, w.path?.[0]].some(t => t?.x === at.x && t.y === at.y));
  const walk = (x, y) => walkable(scene.map, x, y) && !actAt(scene.map, x, y)?.to;
  const route = (from, to) => findPath(walk, from, to);
  const people = [];
  let targetCount = 0;
  let hour = period(0);
  const guestLook = Math.random() < R.guestChance ? pick(WAYFOLK_LOOKS.guest) : null;
  let lookIndex = Math.floor(Math.random() * WAYFOLK_LOOKS.local.length);
  let arrivalsIn = 0;
  let chat = rand(R.every);
  let weather = null;
  let dayAt = null;
  let minuteAt = null;
  let wet = false;

  function phase(person, key) {
    person.phase = key;
    person.w.sprite.setData('wayfolkPhase', key);
  }

  function dropWare(person) {
    const { w, carry } = person;
    if (!carry) return;
    if (w.sprite.scene) carry.layers.destroy(w);
    carry.ware.destroy();
    person.carry = null;
  }

  function remove(person) {
    people.splice(people.indexOf(person), 1);
    dropWare(person);
    person.w.sprite.destroy();
    person.w.shadow.destroy();
  }

  function showWare(person) {
    const { w, stop } = person;
    if (!stop.ware) return;
    const key = 'held:' + stop.ware;
    if (!scene.textures.exists(key))
      scene.textures.addCanvas(key, gridToCanvas(wareArt(stop.ware).grid));
    const ware = scene.add.image(0, 0, key);
    person.carry = { ware, layers: createCarryLayers(scene, ware) };
    person.carry.layers.show(w);
  }

  function arrive(person) {
    const { w, stop } = person;
    phase(person, 'stop');
    w.face(stop.dir);
    w.setPose(stop.pose);
    person.wait = rand(stop.seconds) * (wet ? R.wetStay : 1);
    showWare(person);
  }

  function leave(person, nearest = false) {
    const { w, gate } = person;
    // 正常办完从另一端走；减员时按实际步数找近出口，可原路返回。
    const paths = spec.gates
      .filter(exit => nearest || exit !== gate)
      .map(exit => route(w.tile, exit))
      .filter(path => path !== null)
      .sort((a, b) => a.length - b.length);
    if (!paths.length) return;
    dropWare(person);
    w.setPose(null);
    phase(person, 'leave');
    w.walk(paths[0], () => phase(person, 'fade'));
  }

  function spawn() {
    const used = new Set(people.filter(p => ['enter', 'stop'].includes(p.phase)).map(p => p.stop));
    const available = spec.stops.filter(s => s.hours.includes(hour) && !used.has(s));
    const sheltered = wet ? available.filter(s => s.cover) : [];
    const candidates = sheltered.length ? sheltered : available;
    const stop = weighted(candidates, WAYFOLK_WEIGHTS[hour]);
    if (!stop) return;
    const gate = pick(spec.gates);
    if (occupied(gate)) return;
    const path = route(gate, stop);
    if (!path?.length) return;

    const outsider = !!guestLook && people.length === 1 && !people.some(p => p.outsider);
    const look = outsider
      ? guestLook
      : WAYFOLK_LOOKS.local[lookIndex++ % WAYFOLK_LOOKS.local.length];
    const w = new Walker(scene, look, gate.x, gate.y);
    w.sprite.setName('wayfolk').setAlpha(0).setData('wayfolkGate', gate);
    w.shadow.setName('wayfolk-shadow').setAlpha(0);
    w.speed = R.speed;
    const person = { w, gate, stop, outsider, phase: 'enter', wait: 0, alpha: 0, carry: null };
    phase(person, 'enter');
    people.push(person);
    w.walk(path, () => arrive(person));
  }

  function refresh(day, minute) {
    hour = period(minute);
    const index = hour === 'morning' ? 0 : hour === 'day' ? 1 : 2;
    const total =
      minute < R.close ? Math.max(0, spec.count[index] - (isFairDay(day) ? R.fairLess : 0)) : 0;
    const before = targetCount;
    targetCount = wet ? Math.floor(total * R.wetScale) : total;
    if (targetCount >= before) return;
    const active = people.filter(p => ['enter', 'stop'].includes(p.phase));
    for (const p of active.slice(targetCount)) leave(p, true);
  }

  function speak() {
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
    const nearby = people.filter(
      ({ w, alpha, phase }) =>
        phase !== 'fade' &&
        alpha === 1 &&
        Math.max(Math.abs(w.tile.x - me.x), Math.abs(w.tile.y - me.y)) <= R.hear,
    );
    if (!nearby.length) return;
    const p = pick(nearby);
    const name = WAYFOLK_TALK[p.outsider ? 'guest' : 'local'];
    const reason = wet ? 'shelter' : p.stop.reason;
    shell.toast(`${name}：“${pick(WAYFOLK_TALK[reason])}”`);
  }

  function frame(delta) {
    const { day, minute } = game.ask('clock');
    if (day !== dayAt || minute !== minuteAt || scene.weather !== weather) {
      dayAt = day;
      minuteAt = minute;
      weather = scene.weather;
      const nextWet = (weather ?? game.ask('weather')).tags.includes('wet');
      if (nextWet && !wet) for (const p of people) if (p.phase === 'stop') p.wait *= R.wetStay;
      wet = nextWet;
      refresh(day, minute);
    }
    if (shell.paused()) return;

    const dt = delta / 1000;
    arrivalsIn = Math.max(0, arrivalsIn - delta);
    if (people.length < targetCount && arrivalsIn === 0) {
      spawn();
      arrivalsIn = R.betweenArrivals;
    }
    for (const p of [...people]) {
      const leaving = p.phase === 'fade';
      const step = delta / R.fade;
      p.alpha = leaving ? Math.max(0, p.alpha - step) : Math.min(1, p.alpha + step);
      if (leaving && p.alpha === 0) {
        remove(p);
        continue;
      }
      if (!p.carry) p.w.sprite.setAlpha(p.alpha);
      p.w.shadow.setAlpha(p.alpha);
      if (p.phase === 'enter' || p.phase === 'leave') {
        const next = p.w.path[0];
        if (next && occupied(next)) {
          const path = findPath(
            (x, y) => walk(x, y) && !occupied({ x, y }),
            p.w.tile,
            p.w.path.at(-1),
          );
          if (path?.length) p.w.walk(path, p.w.onArrive);
          continue;
        }
        p.w.follow(dt);
      } else if (p.phase === 'stop' && (p.wait -= dt) <= 0) leave(p);
    }
    chat -= dt;
    if (chat <= 0) {
      chat = rand(R.every);
      speak();
    }
  }

  return {
    walkers: () => people.map(p => p.w),
    frame,
    destroy: () => {
      while (people.length) remove(people.at(-1));
    },
  };
}
