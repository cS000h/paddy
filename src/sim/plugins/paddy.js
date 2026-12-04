// 石伯的一整块水田。垄只记割没割；长势、水位和年景都共用一份。
import { is } from '../../kernel/schema.js';
import { dateOf, CALENDAR, termOf } from '../../content/calendar.js';
import { PADDY, RICE_VARIETIES } from '../../content/paddy.js';
import { ITEMS, SOIL } from '../../content/items.js';
import { fineId } from '../../content/quality.js';
import { near } from './people.js';

const { days, stages, strips, map, bucket, mortar, progress } = PADDY;
const varietals = Object.values(RICE_VARIETIES);
const grainOf = item => varietals.find(v => v.grain === item);
const fresh = year => ({
  year,
  cut: strips.map(() => null),
  sheaves: {},
  helped: 0,
  level: progress.baseWater,
  gate: null,
  off: 0,
  dryDays: 0,
  flooded: false,
  cooked: false,
});
const yearDay = ({ season, dayOfSeason }) => season * CALENDAR.seasonDays + dayOfSeason;

function seasonStage(date, cut) {
  const d = yearDay(date);
  if (date.season === 3 || d < days.seedling) return 'fallow';
  if (d >= days.ripe) return cut.every(Boolean) ? 'stubble' : 'ripe';
  if (d >= days.filling) return 'filling';
  if (d >= days.heading) return 'heading';
  if (d >= days.drying) return 'drying';
  if (d >= days.tillering) return 'tillering';
  return 'seedling';
}
const stripAt = ({ x, y }) =>
  is.int(x) && is.int(y, PADDY.north, PADDY.south)
    ? strips.findIndex(s => x >= s.left && x <= s.right)
    : -1;

function nextSheaf(p, id) {
  const s = p.sheaves[id];
  return s?.japonica ? RICE_VARIETIES.japonica : s?.glutinous ? RICE_VARIETIES.glutinous : null;
}

export const paddy = {
  id: 'sim.paddy',
  provides: [],
  requires: [
    'schema',
    'commands',
    'reactions',
    'queries',
    'people',
    'pack',
    'weather',
    'witness',
    'quality',
    'compute',
    'opinion',
  ],
  writes: ['paddy'],
  install(ctx) {
    const {
      schema,
      commands,
      reactions,
      queries,
      people,
      pack,
      weather,
      witness,
      quality,
      compute,
      opinion,
    } = ctx.services;
    schema.slice('paddy', {
      initial: (_env, w) => fresh(dateOf(w.clock.day).year),
      validate: (p, w) =>
        (is.obj(p) &&
          p.year === dateOf(w.clock.day).year &&
          Array.isArray(p.cut) &&
          p.cut.length === strips.length &&
          p.cut.every(id => id === null || Object.hasOwn(w.people, id)) &&
          is.obj(p.sheaves) &&
          Object.entries(p.sheaves).every(
            ([id, count]) =>
              Object.hasOwn(w.packs, id) &&
              is.obj(count) &&
              is.int(count.japonica, 0, 2) &&
              is.int(count.glutinous, 0, 2),
          ) &&
          is.int(p.helped, 0, w.clock.day) &&
          is.int(p.level, 0, SOIL.waterMax) &&
          (p.gate === null || ['open', 'drain', 'close'].includes(p.gate)) &&
          is.int(p.off, 0, 56) &&
          is.int(p.dryDays, 0, 56) &&
          typeof p.flooded === 'boolean' &&
          typeof p.cooked === 'boolean') ||
        'paddy',
    });

    function cutDate(w) {
      return seasonStage(dateOf(w.clock.day), w.paddy.cut);
    }
    // 舂谷会先空出一格。检查寻常、极品两种都放得下，才允许开工。
    function noRoom(w, id, items, used = null) {
      let room = pack.room(w, id);
      if (used && pack.count(w, id, used) === PADDY.grainN) room += ITEMS[used].size;
      for (const item of items) {
        if (pack.count(w, id, item)) continue;
        room -= ITEMS[item].size;
        if (room < 0) return `行囊放不下${ITEMS[item].name}`;
      }
      return null;
    }

    function why(w, act, input, at = people.me(w)) {
      const p = people.me(w);
      if (p.map !== map) return '得去石伯的水田旁';
      const id = people.who(w);
      if (act === 'reap') {
        const i = stripAt(input);
        if (i === -1 || !near(at, input)) return '站到这一垄旁的田埂上';
        if (w.paddy.cut[i]) return '这一垄已经割完了';
        return cutDate(w) === 'ripe' ? null : '稻穗还没黄熟';
      }
      const target = act === 'thresh' ? bucket : mortar;
      if (!near(at, target)) return act === 'thresh' ? '走到稻桶旁' : '走到石臼旁';
      if (act === 'thresh') {
        const variety = nextSheaf(w.paddy, id);
        if (!variety) return '还没有稻把，先去田里割稻';
        return noRoom(w, id, [variety.grain, 'straw']);
      }
      const variety = grainOf(input.item);
      if (!variety || pack.count(w, id, variety.grain) < PADDY.grainN)
        return '要带足三份稻谷或糯谷才能舂';
      return (
        noRoom(w, id, [variety.rice, 'bran'], variety.grain) ||
        noRoom(w, id, [fineId(variety.rice), 'bran'], variety.grain)
      );
    }

    function perform(act, run) {
      return ({ draft, input, fact }) => {
        const w = draft.world;
        people.place(w, input.at);
        const reason = why(w, act, input);
        if (reason) return { ok: false, reason };
        people.spend(w, draft, act, fact);
        run(w, people.who(w), input, fact);
      };
    }

    commands.register(
      'paddy.reap',
      perform('reap', (w, id, input, fact) => {
        const state = w.paddy;
        const i = stripAt(input);
        const { variety } = strips[i];
        state.cut[i] = id;
        const mine = (state.sheaves[id] ??= { japonica: 0, glutinous: 0 });
        mine[variety] += 1;
        if (state.helped !== w.clock.day) {
          state.helped = w.clock.day;
          if (id !== 'shi') opinion.note(w, 'shi', id, 'helped');
          witness.record(w, { who: id, act: 'reap', map, place: 'field' });
        }
        fact('paddy.reaped', {
          who: id,
          strip: i,
          variety,
          line: '割下一把稻，收在樟树旁的稻桶边。',
        });
      }),
    );

    commands.register(
      'paddy.thresh',
      perform('thresh', (w, id, _input, fact) => {
        const variety = nextSheaf(w.paddy, id);
        const key = variety === RICE_VARIETIES.japonica ? 'japonica' : 'glutinous';
        w.paddy.sheaves[id][key] -= 1;
        pack.put(w, id, variety.grain, PADDY.grainN, '掼稻');
        pack.put(w, id, 'straw', 1, '掼稻');
        fact('paddy.threshed', {
          who: id,
          item: variety.grain,
          n: PADDY.grainN,
          line: `谷粒落进桶里，收了三份${ITEMS[variety.grain].name}和一份稻草。`,
        });
      }),
    );

    compute.tap('quality.chance', (r, { kind, paddyOff }) => {
      if (kind === 'farm' && paddyOff > 0)
        compute.part(
          r,
          'paddy.water',
          '今年水位不合宜',
          -Math.min(progress.maxPenalty, paddyOff * progress.missedWaterPenalty),
        );
    });

    commands.register(
      'paddy.pound',
      perform('pound', (w, id, input, fact) => {
        const variety = grainOf(input.item);
        pack.take(w, id, variety.grain, PADDY.grainN, '舂米');
        const got = quality.roll(w, id, 'farm', { paddyOff: w.paddy.off }, variety.rice);
        pack.put(w, id, got.item, PADDY.riceN, '石伯分的米');
        pack.put(w, id, 'bran', 1, '舂米');
        fact('paddy.pounded', {
          who: id,
          ...got,
          n: PADDY.riceN,
          line: `石伯分给你两份${ITEMS[got.item].name}，米糠也收着。`,
        });
      }),
    );

    reactions.on(
      'day.started',
      (s, _event, emit) => {
        const w = s.world;
        const date = dateOf(w.clock.day);
        if (w.paddy.year !== date.year) w.paddy = { ...fresh(date.year), cooked: w.paddy.cooked };
        const p = w.paddy;
        const day = yearDay(date);
        if (date.season === 2 && day >= days.shi) {
          const left = p.cut.indexOf(null);
          if (left !== -1) {
            p.cut[left] = 'shi';
            emit('paddy.reaped', { who: 'shi', strip: left, variety: strips[left].variety });
          }
        }
        const stage = seasonStage(date, p.cut);
        const conditions = weather.view(w);
        p.level = Math.max(0, Math.min(SOIL.waterMax, p.level + conditions.water));
        if (['drying', 'ripe', 'stubble'].includes(stage)) p.level = progress.drainTo;
        const limits = stages[stage].water;
        const dry = !!limits && p.level < limits[0];
        const flooded = !!limits && p.level >= SOIL.flooded && conditions.tags.includes('heavy');
        if (limits && (dry || p.level > limits[1])) p.off += 1;
        p.dryDays = dry ? p.dryDays + 1 : 0;
        if (p.dryDays === progress.dryDays || (flooded && !p.flooded)) {
          const act = flooded ? 'paddyFlood' : 'paddyDry';
          witness.record(w, { who: 'shi', act, map, place: 'field' });
          emit(flooded ? 'paddy.flooded' : 'paddy.dry', { who: 'shi', level: p.level });
        }
        p.flooded = flooded;
      },
      { priority: 20 },
    );

    reactions.on('meal.cooked', (s, e, emit) => {
      const w = s.world;
      if (w.paddy.cooked || !e.data.freshRice) return;
      w.paddy.cooked = true;
      const who = e.data.who;
      witness.record(w, { who, act: 'newRiceCook', map: w.people[who].map });
      emit('paddy.firstCooked', { who });
    });

    queries.define('paddy', (w, at = null, tile = null) => {
      const here = at || people.me(w);
      const id = people.who(w);
      const date = dateOf(w.clock.day);
      const term = termOf(date);
      const stage = cutDate(w);
      const p = w.paddy;
      const preferred = varietals.find(v => pack.count(w, id, v.grain) >= PADDY.grainN);
      return {
        stage,
        label: stages[stage].label,
        term,
        nurseryWindow: PADDY.windows.nursery.includes(term),
        plantingWindow: PADDY.windows.planting.includes(term),
        level: p.level,
        water: p.level,
        off: p.off,
        year: p.year,
        strips: strips.map((strip, i) => ({
          ...strip,
          cutBy: p.cut[i],
          name: RICE_VARIETIES[strip.variety].name,
          canReap: !p.cut[i] && stage === 'ripe',
        })),
        sheaves: { japonica: 0, glutinous: 0, ...p.sheaves[id] },
        reapWhy: tile ? why(w, 'reap', tile, here) : null,
        threshWhy: why(w, 'thresh', {}, here),
        pound: varietals.map(v => ({
          item: v.grain,
          reason: why(w, 'pound', { item: v.grain }, here),
        })),
        poundItem: preferred?.grain ?? null,
      };
    });
  },
};
