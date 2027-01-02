// 盼头规则的纯计算部分：#88 打分选种、揭晓日挑选、槽位模板拼字、对口送礼与进度封顶计算。
import { is } from '../kernel/schema.js';
import { ON_MAP, PEOPLE } from '../content/people.js';
import { PLACE_WORDS } from '../content/deeds.js';
import { WHY } from '../content/opinion.js';
import { FEASTS } from '../content/almanac.js';
import { CALENDAR, dateOf, isFairDay } from '../content/calendar.js';
import { kindOf } from '../content/pantry.js';
import {
  HOPES,
  HOPE_PACE,
  HOPE_LIFE,
  HOPE_CATEGORIES,
  HOPE_THINGS,
  FEAST_TASKS,
  FEAST_GIFTS,
  MAKEUP_REASONS,
  HOPE_KINDS,
} from '../content/hopes.js';
import { judge, profileOf, choose } from './deeds.js';
import { STREAM, roll } from './streams.js';
import { feastOn } from './plugins/almanac.js';
import { wantOk } from './hope-want.js';

export const IDS = Object.keys(HOPES);
export const STATES = Object.freeze(['idle', 'saving', 'done', 'failed']);
export const STAGE_WORDS = Object.freeze(['刚起念头', '攒到一半', '差最后一点']);
export const KIND_IDS = Object.freeze(['custom', ...Object.keys(HOPE_KINDS)]);
const CAP_KEYS = Object.freeze(['env', 'deed', 'pair', 'settled']);
export const DEBT_WHYS = new Set(['welshed', 'overdue', 'refused', 'dunned']);

const FEAST_FALLBACK_PLACE = Object.freeze({
  qixi: 'market',
  qingming: 'hill',
  chongyang: 'hill',
  liqiu: 'tea',
  laba: 'tea',
});

export const freshHope = () => ({
  state: 'idle',
  kind: 'custom',
  params: {},
  round: 0,
  n: 0,
  stage: 0,
  told: -1,
  side: false,
  since: 0,
  at: 0,
  playerN: 0,
  gifted: false,
  capDay: 0,
  caps: {},
  mark: 0,
  aiWant: null,
});

export function paramsOk(kind, p, id) {
  if (!is.obj(p)) return false;
  const keys = Object.keys(p);
  if (kind === 'custom') return keys.length === 0;
  if (['gear', 'mend', 'craft', 'rest'].includes(kind)) {
    return (
      keys.length === 1 &&
      Object.hasOwn(p, 'thing') &&
      Object.hasOwn(HOPE_THINGS, p.thing) &&
      HOPE_THINGS[p.thing].kinds.includes(kind)
    );
  }
  if (kind === 'makeUp') {
    return (
      keys.length === 2 &&
      Object.hasOwn(p, 'target') &&
      Object.hasOwn(p, 'why') &&
      ON_MAP.includes(p.target) &&
      p.target !== id &&
      Object.hasOwn(WHY, p.why) &&
      WHY[p.why].n < 0 &&
      !DEBT_WHYS.has(p.why)
    );
  }
  if (kind === 'fame') {
    return (
      keys.length === 3 &&
      Object.hasOwn(p, 'thing') &&
      Object.hasOwn(p, 'day') &&
      Object.hasOwn(p, 'place') &&
      Object.hasOwn(HOPE_THINGS, p.thing) &&
      HOPE_THINGS[p.thing].kinds.includes('fame') &&
      is.int(p.day, 1) &&
      Object.hasOwn(PLACE_WORDS, p.place)
    );
  }
  if (kind === 'feastPrep') {
    return (
      keys.length === 3 &&
      Object.hasOwn(p, 'feast') &&
      Object.hasOwn(p, 'day') &&
      Object.hasOwn(p, 'place') &&
      Object.hasOwn(FEASTS, p.feast) &&
      is.int(p.day, 1) &&
      Object.hasOwn(PLACE_WORDS, p.place)
    );
  }
  return false;
}

export const hopeOk = (h, id) =>
  is.obj(h) &&
  STATES.includes(h.state) &&
  KIND_IDS.includes(h.kind) &&
  paramsOk(h.kind, h.params, id) &&
  is.int(h.round, 0, 999) &&
  is.int(h.n, 0, 999) &&
  is.int(h.stage, 0, 2) &&
  is.int(h.told, -1, 2) &&
  typeof h.side === 'boolean' &&
  is.int(h.since, 0) &&
  is.int(h.at, 0) &&
  is.int(h.playerN, 0, 999) &&
  typeof h.gifted === 'boolean' &&
  is.int(h.capDay, 0) &&
  is.obj(h.caps) &&
  Object.entries(h.caps).every(([k, v]) => CAP_KEYS.includes(k) && is.int(v, 1, 99)) &&
  is.int(h.mark, 0, 100) &&
  (h.aiWant === null || wantOk(h.aiWant));

export const needOf = (id, h) => (h.kind === 'custom' ? HOPES[id].need : HOPE_KINDS[h.kind].need);
export const sourcesOf = (id, h) =>
  h.kind === 'custom' ? HOPES[id].sources : HOPE_KINDS[h.kind].sources;
export const stageOf = (n, need) => HOPE_PACE.stages.filter(r => n >= Math.ceil(need * r)).length;

/** 过了期限一半、进度还不到两成，当天就自己说一句算了并腾出名额。 */
export function shouldAbandonEarly(id, h, day) {
  if (h.state !== 'saving') return false;
  const need = needOf(id, h);
  const span =
    h.kind === 'custom'
      ? HOPES[id].days
      : HOPE_KINDS[h.kind].reveal
        ? Math.max(1, h.params.day - h.since)
        : HOPE_KINDS[h.kind].days;
  return day - h.since > span / 2 && h.n < need * HOPE_LIFE.giveUpRate;
}

/** 按性情挑说辞（热络/急躁/要强/勇敢偏张扬，怕生/沉稳/勤勉/知足偏收着说）。 */
export function toneOf(tempers = []) {
  let loud = 0;
  let quiet = 0;
  for (const t of tempers) {
    if (HOPE_LIFE.tone.loud.includes(t)) loud++;
    if (HOPE_LIFE.tone.quiet.includes(t)) quiet++;
  }
  return loud > quiet ? 'loud' : 'quiet';
}

function tokensFor(id, h) {
  const p = h.params || {};
  const thing = p.thing ? HOPE_THINGS[p.thing] : null;
  const cat = thing ? HOPE_CATEGORIES[thing.cat] : HOPE_CATEGORIES.tool;
  const feastId = p.day ? feastOn(p.day) : p.feast || null;
  const feastName = feastId ? FEASTS[feastId].name : p.feast ? FEASTS[p.feast].name : '';
  const dayLabel = p.day ? (feastId ? FEASTS[feastId].name : '大集') : '';
  const whyLabel = p.why ? MAKEUP_REASONS[p.why] || WHY[p.why]?.label || '' : '';
  const verb = thing?.verb || cat.verb;
  return {
    人名: PEOPLE[id].name,
    物件: thing ? thing.name : '',
    对方: p.target ? PEOPLE[p.target].name : '',
    节令: feastName,
    节事: p.feast ? FEAST_TASKS[p.feast] || '' : '',
    日子: dayLabel,
    地点: p.place ? PLACE_WORDS[p.place] : '',
    缘由: whyLabel,
    verb,
    动词: verb,
    摆法: cat.show,
    看法: cat.judge,
    夸法: cat.praise,
    差法: cat.miss,
  };
}

/** 把模板里的槽位替换成这一桩真实的人名、物件、对方与类别动词。 */
export function hopeWords(id, h) {
  const tok = tokensFor(id, h);
  return s =>
    s.replace(/\{([^{}]+)\}/g, (whole, key) => (Object.hasOwn(tok, key) ? tok[key] : whole));
}
export function hopeText(id, h, tempers = []) {
  if (h.kind === 'custom') {
    const def = HOPES[id];
    return {
      brief: def.brief,
      want: def.want,
      stages: def.stages,
      preview: null,
      done: def.done,
      fail: {
        ...def.fail,
        giveUp: `${PEOPLE[id].name}望着案头摇了摇头，这一阵没凑动，{brief}的事先算了。`.replace(
          '{brief}',
          def.brief,
        ),
        giveUpSay: '“算了……这阵子一直没攒动，先放放吧。”',
      },
    };
  }
  const def = HOPE_KINDS[h.kind];
  const tone = toneOf(tempers);
  const put = hopeWords(id, h);
  return {
    brief: put(def.brief),
    want: put(def.want),
    stages: def.stages.map(st => st[tone].map(put)),
    preview: def.preview ? put(def.preview) : null,
    done: {
      story: put(def.done.story),
      say: put(def.done.say[tone]),
      reacts: [],
      after: put(def.done.after),
    },
    fail: {
      story: put(def.fail.story),
      say: put(def.fail.say[tone]),
      giveUp: put(def.fail.giveUp),
      giveUpSay: put(def.fail.giveUpSay[tone]),
    },
  };
}

/** 判断这件礼物是不是正对这桩盼头的胃口（只认 params 里物件那 1–2 样对口物）。 */
export function giftMatches(id, h, data) {
  if (h.kind === 'custom') return Boolean(data.item && HOPES[id].gifts.includes(kindOf(data.item)));
  if (h.kind === 'makeUp')
    return Boolean(data.item && HOPE_KINDS.makeUp.sources.gifts.includes(kindOf(data.item)));
  if (h.kind === 'feastPrep') {
    if (data.dish) return true;
    const list = FEAST_GIFTS[h.params.feast] || [];
    return Boolean(data.item && list.includes(kindOf(data.item)));
  }
  const t = HOPE_THINGS[h.params.thing];
  if (!t) return false;
  if (h.kind === 'fame' && t.cat === 'food' && data.dish) return true;
  return Boolean(data.item && t.gifts.includes(kindOf(data.item)));
}

function revealUsed(w, d) {
  let n = 0;
  for (const id of IDS) {
    const h = w.hopes[id];
    if (h.state === 'saving' && h.params.day === d) n++;
  }
  return n;
}

function findFameReveal(w, id, thingId, day) {
  const { min, max, minSearch, maxSearch } = HOPE_LIFE.revealWindow;
  const ok = d => revealUsed(w, d) < HOPE_LIFE.maxPerRevealDay;
  let fairPick = null;
  for (let d = day + minSearch; d <= day + maxSearch; d++) {
    if (!ok(d)) continue;
    const fid = feastOn(d);
    if (fid && FEASTS[fid].big) {
      return {
        day: d,
        place: FEASTS[fid].place || 'tea',
        weight: d - day <= max && d - day >= min ? 1 : 0.4,
      };
    }
    if (!fairPick && isFairDay(d)) {
      const cat = HOPE_THINGS[thingId].cat;
      const place = cat === 'fish' ? 'river' : id === 'shi' ? 'tea' : 'market';
      fairPick = { day: d, place, weight: d - day <= max && d - day >= min ? 0.25 : 0.1 };
    }
  }
  return fairPick;
}

function findFeastReveal(w, day) {
  const { min, max } = HOPE_LIFE.revealWindow;
  const ok = d => revealUsed(w, d) < HOPE_LIFE.maxPerRevealDay;
  let smallPick = null;
  for (let d = day + min; d <= day + 32; d++) {
    if (!ok(d)) continue;
    const fid = feastOn(d);
    if (!fid) continue;
    const f = FEASTS[fid];
    const place = f.place || FEAST_FALLBACK_PLACE[fid] || 'tea';
    if (f.big && d - day <= 26)
      return { feast: fid, day: d, place, weight: d - day <= max ? 1 : 0.3 };
    if (!smallPick && d - day <= 24)
      smallPick = { feast: fid, day: d, place, weight: d - day <= max ? 0.2 : 0.1 };
  }
  return smallPick;
}

function findMakeUpTarget(w, id, api, day, idx) {
  const notes = w.opinion.notes.filter(
    x =>
      x.from === id &&
      ON_MAP.includes(x.to) &&
      x.to !== id &&
      x.n < 0 &&
      !DEBT_WHYS.has(x.why) &&
      (!x.until || x.until > day),
  );
  if (!notes.length) return null;
  // 按对方好感最低，再挑最重的一条真实缘由
  const scored = notes
    .map((x, k) => ({
      target: x.to,
      why: x.why,
      op: api.opinion.of(w, id, x.to).value,
      n: x.n,
      r: roll(w, STREAM.hopePick, day, idx, 50 + k),
    }))
    .sort((a, b) => a.op - b.op || a.n - b.n || a.r - b.r);
  return scored[0];
}

function thingSeasonOk(t, day) {
  const d = dateOf(day);
  if (t.seasons && !t.seasons.includes(d.season)) return false;
  if (t.fromFeast) {
    const f = FEASTS[t.fromFeast];
    const order = d.season * CALENDAR.seasonDays + d.dayOfSeason;
    const minOrder = f.season * CALENDAR.seasonDays + f.day;
    if (order < minOrder) return false;
  }
  return true;
}

function pickThing(w, id, kind, day, idx) {
  const pool = Object.entries(HOPE_THINGS).filter(
    ([, t]) => t.kinds.includes(kind) && thingSeasonOk(t, day) && t.who.includes(id),
  );
  const list = pool.length
    ? pool
    : Object.entries(HOPE_THINGS).filter(
        ([, t]) => t.kinds.includes(kind) && thingSeasonOk(t, day),
      );
  if (!list.length) return null;
  const r = roll(w, STREAM.hopePick, day, idx, 77);
  return list[Math.floor(r * list.length)][0];
}

/** 按 #88 打分给某位村民挑选下一桩盼头（不重复刚结束的那一种）。 */
export function pickNextHope(w, id, api, force = false, day = w.clock.day) {
  const idx = IDS.indexOf(id);
  const h = w.hopes[id];
  const lastKind = h.kind;
  const who = profileOf(api.persona.get(w, id), 'resident');
  const house = api.purse.houseOf(id);
  const fortune = house ? api.purse.fortune(w, house) : 0;
  const coins = house ? api.purse.coins(w, house) : 0;
  const short = house && api.purse.short(w, house) ? api.purse.short(w, house).n : 0;
  const stress = api.persona.get(w, id).stress;
  const recentSpent = w.purses.spent.some(x => x.house === house && day - x.day <= 14) ? 1 : 0;
  const prevDone = h.state === 'done' ? 1 : 0;
  const prevFail = h.state === 'failed' ? 1 : 0;

  const list = [];
  for (const [k, kind] of Object.keys(HOPE_KINDS).entries()) {
    if (kind === lastKind) continue;
    const def = HOPE_KINDS[kind];
    let params = null;
    let lowOpinion = 0;
    let revealWindow = 0;
    let feastWindow = 0;

    if (kind === 'gear') {
      if (short > 0 || coins < 15) continue;
      const thing = pickThing(w, id, kind, day, idx);
      if (!thing) continue;
      params = { thing };
    } else if (kind === 'mend') {
      if (!recentSpent && fortune > 0 && stress < 15) continue;
      const thing = pickThing(w, id, kind, day, idx);
      if (!thing) continue;
      params = { thing };
    } else if (kind === 'craft') {
      if (who.tempers.includes('lazy')) continue;
      const thing = pickThing(w, id, kind, day, idx);
      if (!thing) continue;
      params = { thing };
    } else if (kind === 'makeUp') {
      const m = findMakeUpTarget(w, id, api, day, idx);
      if (!m) continue;
      params = { target: m.target, why: m.why };
      lowOpinion = Math.max(0, 15 - m.op);
    } else if (kind === 'fame') {
      if (who.tempers.includes('craven') || fortune < -1) continue;
      const thing = pickThing(w, id, kind, day, idx);
      if (!thing) continue;
      const rev = findFameReveal(w, id, thing, day);
      if (!rev) continue;
      params = { thing, day: rev.day, place: rev.place };
      revealWindow = rev.weight;
    } else if (kind === 'feastPrep') {
      const rev = findFeastReveal(w, day);
      if (!rev) continue;
      params = { feast: rev.feast, day: rev.day, place: rev.place };
      feastWindow = rev.weight;
    } else if (kind === 'rest') {
      if (stress < 15 && who.ai.social >= 0) continue;
      const thing = pickThing(w, id, kind, day, idx);
      if (!thing) continue;
      params = { thing };
    }

    const r = roll(w, STREAM.hopePick, day, idx, k);
    const at = {
      fortune,
      coins,
      short,
      stress,
      recentSpent,
      prevDone,
      prevFail,
      lowOpinion,
      revealWindow,
      feastWindow,
      roll: r,
    };
    list.push({ kind, params, ...judge(def, who, at, HOPE_LIFE.pickJitter) });
  }
  const picked = choose(list, HOPE_LIFE.pickThreshold);
  return picked || (force ? choose(list, -Infinity) : null);
}

/** 这一桩结束后要等几天再起下一桩（7–14 天）。 */
export function cooldownDays(w, id, endedDay) {
  const { min, jitter } = HOPE_LIFE.cooldown;
  const r = roll(w, STREAM.hopePick, endedDay, IDS.indexOf(id), 199);
  return min + Math.floor(r * (jitter + 1));
}
