import { refuse } from '../kernel/dispatch.js';
import { FISH } from '../content/fishing.js';
import { LESSON as L, SCOOP } from '../content/fishing-lesson.js';
import { MAPS } from '../content/maps/index.js';
import { MATCH } from '../content/fair-match.js';
import { CALENDAR } from '../content/calendar.js';
import { near } from './plugins/people.js';
import { roll, STREAM } from './streams.js';

export function firstCast(spot, day, windowOf) {
  const dur = windowOf('bleak', FISH.bleak.window);
  const events = [
    ...L.nods.map(at => ({ at, kind: 'nod', dur: L.duration })),
    { at: L.biteAt, kind: 'bite', dur },
  ];
  return {
    spot,
    day,
    fish: 'bleak',
    len: FISH.bleak.len[0],
    phase: 'float',
    bait: false,
    float: { events, end: L.biteAt + dur },
    runs: [],
  };
}

// 只看已经应下的本日比赛。待结算的竿不能再占一格。
export function official(w) {
  const t = w.match.today;
  return (
    t?.day === w.clock.day && t.phase === 'fishing' && !t.pending && t.mine.length < MATCH.casts
  );
}

export function teach(ctx, mine, spotHere) {
  const { people, weather, residents, pack, commands, clock, reactions, growth, compute } =
    ctx.services;
  compute.tap(
    'resident.positions',
    (r, { w }) => {
      const place = w.fishing && mine(w)?.lesson;
      if (place) r.fixed.zhou = { place, spot: 'zhou.lesson', doing: L.tip };
    },
    { priority: 95 },
  );
  const level = w => growth.level(w, 'fishing');
  const available = w =>
    !level(w) && !mine(w).lesson && !mine(w).bout && w.clock.day >= mine(w).later;
  const safe = w => !weather.has(w, 'storm') && w.clock.minute < CALENDAR.dark;
  function visit(w) {
    const day = w.clock.day;
    if (day < L.first || day > L.last || !available(w) || !safe(w) || w.scenes.done['door.fishing'])
      return false;
    if (w.scenes.live.some(e => e.a === 'zhou' || e.id.startsWith('door.'))) return false;
    const all = residents.positions(w);
    return (
      all.some(p => p.id === 'zhou' && p.place === 'river' && !p.waiting) &&
      !all.some(
        p =>
          p.visible &&
          p.place === 'yard' &&
          p.x === MAPS.yard.spots['gate.0'][0] &&
          p.y === MAPS.yard.spots['gate.0'][1],
      )
    );
  }
  const guide = ctx.own((w, at, pick, fact, map) => {
    const me = people.place(w, at);
    const z = residents.positions(w).find(p => p.id === 'zhou');
    if (!available(w) || !z?.visible || me.map !== map || z.place !== map || !near(me, z))
      refuse(L.find);
    const who = people.who(w);
    if (pick === 'later') {
      if (map === 'river') mine(w).later = w.clock.day + L.delay;
      fact('fish.deferred', { who, line: L.later });
      return;
    }
    if (pick !== 'learn' || !safe(w)) refuse(L.find);
    const [, x, y] = MAPS[map].objects.find(([, , , o]) => o?.station === 'fish');
    people.place(w, { x: x - 1, y, dir: 'right' });
    if (spotHere(w) !== map) refuse(L.find);
    mine(w).lesson = map;
    fact('fish.guided', { who, x, y, line: L[map] });
  });
  commands.register('fish.lesson', ({ draft, input, fact }) =>
    guide(draft.world, input.at, input.pick, fact, 'river'),
  );
  // 走出钓点、换图或换日都结束这一次。收竿留在原地还可以马上试。
  reactions.onSettle(({ world: w }) => {
    const p = mine(w);
    if (p.lesson && (level(w) || spotHere(w) !== p.lesson)) {
      p.lesson = null;
      p.bout = null;
    }
  });
  function finish(w, fact, assisted) {
    const who = people.who(w);
    mine(w).lesson = null;
    if (assisted) pack.deliver(w, who, FISH.bleak.item, 1, L.help);
    fact('fish.learned', { who, assisted, line: assisted ? L.help : L.learned });
  }
  function whyScoop(w, at) {
    if (!spotHere(w, at)) return SCOOP.away;
    if (level(w) || mine(w).bout || mine(w).lesson) return SCOOP.busy;
    if (!safe(w)) return SCOOP.unsafe;
    if (people.me(w).energy < SCOOP.energy) return SCOOP.tired;
    if (!pack.fits(w, people.who(w), FISH.bleak.item) && !people.atHome(w, people.who(w), at))
      return SCOOP.full;
    return null;
  }
  commands.register('fish.scoop', ({ draft, input, fact }) => {
    const w = draft.world,
      who = people.who(w);
    people.place(w, input.at);
    const reason = whyScoop(w, null);
    if (reason) refuse(reason);
    const n = roll(w, STREAM.scoop, w.clock.day, w.clock.minute);
    const item =
      n < SCOOP.bleak ? FISH.bleak.item : n < SCOOP.bleak + SCOOP.shrimp ? 'shrimp' : null;
    people.restore(w, who, -SCOOP.energy, SCOOP.label);
    clock.elapse(w, SCOOP.minutes, fact);
    if (item) pack.receive(w, who, item, 1, SCOOP.label);
    fact('fish.scooped', {
      who,
      item,
      line: item === 'shrimp' ? SCOOP.prawn : item ? SCOOP.fish : SCOOP.empty,
    });
  });
  return { visit, guide, finish, whyScoop, level, available, safe };
}
