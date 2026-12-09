// 乡邻此刻在哪儿、在做什么。作息表在 content/people.js（ROUTINES），这里只判断今天是什么情形。
// 人物线、节令要临时改谁去哪儿，接 'resident.positions' 计算管道，不改这张表。
import {
  PEOPLE,
  ON_MAP,
  ROUTINES,
  ROUTINE_DAY,
  DOING,
  RAIN_DOING,
  mapOfPlace,
} from '../../content/people.js';
import { MAPS, spot } from '../../content/maps/index.js';
import { dateOf, isFairDay } from '../../content/calendar.js';

const SLOT_WORDS = ['清晨', '午前', '午后', '傍晚'];

/** 一天里的第几段（0–3）。 */
const slotOf = minute => {
  const slot = ROUTINE_DAY.slots.findLastIndex(from => minute >= from);
  return Math.max(0, slot);
};

/** 按作息表，某人在这种情形下、这一段时间去哪儿。 */
const placeOf = (id, situation, slot) =>
  ROUTINES[id].find(rule => (rule.when || []).every(tag => situation[tag])).go[slot];

export const residents = {
  id: 'sim.residents',
  provides: ['residents'],
  requires: ['queries', 'weather', 'compute'],
  writes: [],
  install(ctx) {
    const { queries, weather, compute } = ctx.services;

    const situationOf = w => ({
      wet: weather.has(w, 'wet'),
      heavy: weather.has(w, 'heavy'),
      fog: weather.has(w, 'fog'),
      winter: dateOf(w.clock.day).season === 3,
      fair: isFairDay(w.clock.day),
    });

    /** 第 slot 段（夜里传 null）各人去哪儿：{人: 地方 | null}。 */
    function placesAt(w, slot) {
      const situation = situationOf(w);
      const places = Object.fromEntries(
        ON_MAP.map(id => [
          id,
          slot === null ? ROUTINE_DAY.stay[id] || null : placeOf(id, situation, slot),
        ]),
      );
      const r = compute.run(
        'resident.positions',
        { w, slot },
        // spots、doing：围观、进院做客的人站到别的站位上、说他在做什么（见 sim/crowd.js）
        { value: places, parts: [], waiting: null, spots: {}, doing: {}, fixed: {} },
      );
      for (const [id, fixed] of Object.entries(r.fixed)) {
        r.value[id] = fixed.place;
        r.spots[id] = fixed.spot;
        r.doing[id] = fixed.doing;
      }
      return r;
    }

    /** 用旧日的日历和留存天色推日程，不回放当天的逐刻行动。 */
    function placesOn(w, day, slot) {
      const i = w.weather.history.length - 1 - (w.clock.day - day);
      const now = w.weather.history[i] ?? w.weather.today;
      const at = {
        ...w,
        clock: { ...w.clock, day, minute: ROUTINE_DAY.slots[slot] },
        weather: { ...w.weather, now },
      };
      return placesAt(at, slot).value;
    }

    /** 一个人今天一天的去处，用他自己的话说：“清晨在田里，午前去樟树茶摊，……”。 */
    function schedule(w, id) {
      return SLOT_WORDS.map((word, slot) => {
        const place = placesAt(w, slot).value[id];
        const name = !place
          ? '家里'
          : place === 'yard'
            ? id === 'gui'
              ? '自己家'
              : '你院子边'
            : place === 'field'
              ? '田里'
              : MAPS[mapOfPlace(place)].name;
        return `${word}${slot === 0 ? '在' : '去'}${name}`;
      }).join('，');
    }

    function positions(w) {
      const minute = w.clock.minute;
      const situation = situationOf(w);
      const night = minute >= ROUTINE_DAY.home;
      const bySlot = new Map();
      return ON_MAP.map(id => {
        const lead = night ? 0 : compute.run('resident.lead', { w, id }, { value: 0 }).value;
        const slot = night ? null : slotOf(minute + lead);
        if (!bySlot.has(slot)) bySlot.set(slot, placesAt(w, slot));
        const r = bySlot.get(slot);
        const place = r.value[id];
        const fixed = r.fixed[id];
        const waiting = r.waiting === id && (!fixed || fixed.place === 'tea');
        if (!place)
          return {
            id,
            name: PEOPLE[id].name,
            map: null,
            place: null,
            x: 0,
            y: 0,
            dir: 'down',
            visible: false,
            doing: '回家了',
          };
        const map = mapOfPlace(place);
        return {
          id,
          name: PEOPLE[id].name,
          map,
          place,
          ...spot(MAPS[map], r.spots[id] || `${id}.${place}`),
          visible: true,
          waiting,
          atDoor: night,
          doing: waiting
            ? '在茶桌边等你赴约'
            : r.doing[id] && !night
              ? r.doing[id]
              : night
                ? '在自家门内应声'
                : w.weather.now === 'snow' && RAIN_DOING[id]?.[place]
                  ? '避着雪，停下来歇脚'
                  : (situation.wet && RAIN_DOING[id]?.[place]) || DOING[id][place],
        };
      });
    }

    queries.define('residents', positions);
    ctx.provide('residents', Object.freeze({ positions, schedule, slotOf, placesOn }));
  },
};
