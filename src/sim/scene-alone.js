// 只读局面和当时的处境；写好感、心情和见闻由 scenes 的清早反应负责。
import { SCENES, SCENE_ALONE as A } from '../content/scenes.js';
import { FEASTS } from '../content/almanac.js';
import { ON_MAP, PEOPLE, mapOfPlace } from '../content/people.js';
import { choose, judge, profileOf, situationOf, whyOf } from './deeds.js';
import { STREAM, roll } from './streams.js';

const ids = Object.keys(SCENES);
const name = id => PEOPLE[id]?.name ?? '旁人';
const cold = new Set(['shunned', 'cool', 'sly']);

function candidates(def, e, positions) {
  if (def.kind === 'feast') return [...new Set([e.a, e.b].filter(Boolean))];
  const slots = def.slots.map(slot => positions(e.day, slot));
  const here = ON_MAP.filter(id => slots.some(places => places[id] === def.place));
  return [...new Set([...(def.help ? [] : [e.a]), ...here.filter(id => id !== e.a)])];
}

/**
 * 对每个在场候选打分，含因性情或当天已经办过事而不能选的项。
 * @param {any} w @param {any} e @param {string[]} people @param {Set<string>} busy @param {any} api
 */
export function sceneScores(w, e, people, busy, api) {
  const def = SCENES[e.id];
  return people.flatMap(by => {
    const who = profileOf(api.persona.get(w, by), 'resident');
    const to = by === e.a ? (e.b ?? people.find(id => id !== by) ?? null) : e.a;
    const at = situationOf(w, by, to, api, ['opinion', 'stress']);
    return def.opts.map((opt, i) => {
      const fit = who.tempers.includes(opt.temper);
      const open = !busy.has(by);
      const r = roll(w, STREAM.sceneAlone, w.clock.day, ids.indexOf(e.id), ON_MAP.indexOf(by), i);
      return {
        by,
        to,
        opt,
        eligible: fit && open,
        ...judge(
          { base: 0, at: A.at, strain: A.strain, tags: opt.tags ?? [] },
          who,
          {
            ...at,
            roll: r,
            effort: -A.cost,
            temper: fit ? A.fit : -A.fit,
            free: open ? 0 : -A.busy,
          },
          A.jitter,
        ),
      };
    });
  });
}

function receiving(e, people, top, out) {
  const pairs = new Map();
  for (const [role, reason] of out.like ?? []) {
    const list = role === 'all' ? people : [role === 'a' ? e.a : role === 'b' ? e.b : role];
    for (const id of list) {
      if (id !== top.by && people.includes(id))
        pairs.set(id, cold.has(reason) ? 'sceneCold' : 'sceneHand');
    }
  }
  if (!pairs.size && top.to && out.like?.length)
    pairs.set(top.to, out.like.some(([, r]) => cold.has(r)) ? 'sceneCold' : 'sceneHand');
  return [...pairs];
}

function finish(e, def, people, top, closest) {
  const place = def.place ?? FEASTS[def.feast].place;
  const [by, pick] = top ? [top.by, top.opt.key] : [null, null];
  const out = top ? (top.opt.check?.[A.check[e.id + '/' + pick]] ?? top.opt) : {};
  const line = top
    ? (top.opt.alone ?? out.story ?? out.reply)
        .replaceAll('{by}', name(by))
        .replaceAll('{a}', name(e.a))
        .replaceAll('{b}', name(e.b))
    : A.missed[def.kind];
  const why = whyOf((top ?? closest).terms, Boolean(top));
  return {
    fact: { id: e.id, by, pick, why, line },
    terms: (top ?? closest).terms,
    ties: top ? receiving(e, people, top, out) : [],
    mood: top ? (out.mood ?? top.opt.mood ?? 0) : 0,
    witness: {
      who: by ?? e.a,
      to: top?.to ?? e.b ?? null,
      act: top ? e.id : 'scene.missed.' + def.kind,
      map: mapOfPlace(place),
      place,
      seenBy: [...new Set([e.a, ...people])],
      why,
    },
  };
}

/** 一位乡邻一早至多接一件；不碰只给玩家的局面和盼头。 */
export function settleScenes(w, positions, api) {
  const busy = new Set();
  const result = [];
  for (const e of w.scenes.live) {
    const def = SCENES[e.id];
    if (e.until >= w.clock.day || def.kind === 'hope' || def.playerOnly) continue;
    const people = candidates(def, e, positions);
    const scores = sceneScores(w, e, people, busy, api);
    const eligible = scores.filter(x => x.eligible);
    const top = choose(eligible, A.gate);
    const absent = judge({ at: { present: 1 } }, { ai: {} }, { present: -A.cost }, 0);
    const closest = top ?? choose(eligible.length ? eligible : scores, -Infinity) ?? absent;
    result.push(finish(e, def, people, top, closest));
    if (top) busy.add(top.by);
  }
  return result;
}
