// 用校验过的盼头参数展开局面。存档仍只存旧的局面五个字段，不存文案或场地。
import { FEASTS } from '../content/almanac.js';
import { MAPS, walkable } from '../content/maps/index.js';
import { mapOfPlace } from '../content/people.js';
import { HOPE_THINGS, FEAST_GIFTS, FEAST_GIFT_USES } from '../content/hopes-things.js';
import {
  HOPE_SCENES,
  HOPE_SCENE_RULE as R,
  HOPE_SCENE_THINGS,
  HOPE_SCENE_FEAST,
  HOPE_SCENE_FEAST_BITS,
  HOPE_SHOW_SPOTS,
} from '../content/hope-scenes.js';
import { hopeWords } from './hopes-logic.js';
import { feastOn } from './plugins/almanac.js';

export function showSlots(day, place) {
  const f = FEASTS[feastOn(day)];
  return f?.place === place && f.slots.length ? f.slots : R.fairSlots;
}

/** 留住本来的聚人站位；新来的在场地已有的空位里挑，不能顶掉赴约或秋社定点。 */
export function revealSpot(r, who, place) {
  if (r.waiting === who || r.fixed[who]) return null;
  const map = MAPS[mapOfPlace(place)];
  const posKey = id => map.spots[id]?.slice(0, 2).join(',');
  const taken = new Set(
    Object.entries(r.value).flatMap(([id, at]) => {
      if (id === who) return [];
      const fixed = r.fixed[id];
      const here = fixed?.place || at;
      if (mapOfPlace(here) !== map.id) return [];
      return [posKey(fixed?.spot || r.spots[id] || id + '.' + here)];
    }),
  );
  const current = r.value[who] === place ? r.spots[who] : null;
  return (
    [current, who + '.' + place, ...HOPE_SHOW_SPOTS[place]].filter(Boolean).find(id => {
      const pos = map.spots[id];
      return pos && !taken.has(posKey(id)) && walkable(map, pos[0], pos[1]);
    }) || null
  );
}

export function sceneHope(w, e) {
  const def = HOPE_SCENES[e.id];
  const h = w.hopes[e.a];
  if (!def || h?.state !== 'saving' || h.kind !== def.hopeKind) return null;
  const show = def.phase === 'day';
  const day = h.params.day - (show ? 0 : R.ahead);
  return e.day === day && e.until === h.params.day - (show ? 0 : 1) ? h : null;
}

export function readyHopeScenes(w) {
  const day = w.clock.day;
  return Object.entries(w.hopes).flatMap(([a, h]) => {
    if (h.state !== 'saving') return [];
    const phase = day === h.params.day ? 'day' : day === h.params.day - R.ahead ? 'prep' : null;
    const id = 'hope.' + h.kind + '.' + phase;
    if (!Object.hasOwn(HOPE_SCENES, id)) return [];
    const until = h.params.day - (phase === 'day' ? 0 : 1);
    return [{ id, a, b: null, day, until }];
  });
}

export function hopeSceneStage(e, h) {
  const show = HOPE_SCENES[e.id].phase === 'day';
  return {
    place: show ? h.params.place : null,
    slots: show ? showSlots(h.params.day, h.params.place) : null,
    doing: show ? '在这里张罗揭晓的事' : '在备办过几日的事',
  };
}

export function hopeSceneDef(e, h) {
  const def = HOPE_SCENES[e.id];
  const show = def.phase === 'day';
  const { params } = h;
  const thing = HOPE_THINGS[params.thing];
  const feastBits = HOPE_SCENE_FEAST_BITS[params.feast];
  const copy = thing ? HOPE_SCENE_THINGS[thing.cat] : null;
  const [story, says] = copy
    ? copy.slice(show ? 6 : 0)
    : feastBits?.[def.phase] || HOPE_SCENE_FEAST[def.phase];
  const fmt = hopeWords(e.a, h);
  const work = copy?.[2] || feastBits?.work || HOPE_SCENE_FEAST.prep[2];
  const advice = copy?.[4] || feastBits?.advice || HOPE_SCENE_FEAST.prep[4];
  const watch = copy?.[8] || feastBits?.watch || HOPE_SCENE_FEAST.day[2];
  const arrange = copy?.[9] || feastBits?.arrange || HOPE_SCENE_FEAST.day[3];
  const gifts =
    thing?.giftUses ||
    (FEAST_GIFTS[params.feast] || []).map((item, i) => [item, 1, FEAST_GIFT_USES[params.feast][i]]);
  const opts = def.opts.flatMap(o => {
    if (o.gift) {
      return gifts.map(([item, n, label]) => ({
        ...o,
        key: 'give.' + item,
        label: fmt(label),
        cost: { [item]: n },
        hope: R.giftPoints,
        like: [['a', 'helped']],
        reply: '“来得巧，这下手边的东西够用了。”',
      }));
    }
    if (o.key === 'work')
      return [{ ...o, label: work, check: { ...o.check, attr: copy?.[3] || 'chijia' } }];
    if (o.key === 'advice')
      return [{ ...o, label: advice, check: { ...o.check, attr: copy?.[5] || 'xuewen' } }];
    const label = o.key === 'watch' ? watch : o.key === 'arrange' ? arrange : o.label;
    return [{ ...o, label }];
  });
  return {
    ...def,
    ...hopeSceneStage(e, h),
    story: [fmt(story)],
    say: says.map(fmt),
    opts,
  };
}
