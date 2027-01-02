// 盼头提案槽（#254）：最晚头一天挂出次日要起的盼头，模型只能往未锁的槽里补写一句「具体盼什么」。
// 规则读的 kind / params / why 只能从 content 现成表里选；AI 只写自由文字 want，只供显示。
//   槽位 {id: 'day:who', day, fallback: {who, kind, params, why, want}, ai: null | {want}, locked, force}
//   早间 day.started：锁定当日槽 → 按序接进正式盼头（有合规 ai 用 ai，否则 fallback）→ 清掉当日槽
//   晚间 day.ended：照旧结算揭晓并补位（旧规则），再挂次日槽；planHopeSlots 重复调用不改槽
import { is } from '../kernel/schema.js';
import { refuse } from '../kernel/dispatch.js';
import { HOPES, HOPE_LIFE, HOPE_KINDS } from '../content/hopes.js';
import { STREAM, roll } from './streams.js';
import { whyOf } from './deeds.js';
import {
  IDS,
  KIND_IDS,
  DEBT_WHYS,
  paramsOk,
  hopeText,
  pickNextHope,
  cooldownDays,
} from './hopes-logic.js';
import { wantTextOk, wantOk } from './hope-want.js';

export const slotId = (day, who) => `${day}:${who}`;

const whyOk = why =>
  is.arr(why, 3) && why.every(x => typeof x === 'string' && /^[a-z]+(?:\.[A-Za-z]+)?$/.test(x));

const fallbackOk = f =>
  is.obj(f) &&
  IDS.includes(f.who) &&
  KIND_IDS.includes(f.kind) &&
  paramsOk(f.kind, f.params, f.who) &&
  whyOk(f.why) &&
  wantTextOk(f.want);

const slotOk = s =>
  is.obj(s) &&
  is.obj(s.fallback) &&
  is.int(s.day, 1) &&
  s.id === slotId(s.day, s.fallback.who) &&
  typeof s.locked === 'boolean' &&
  typeof s.force === 'boolean' &&
  fallbackOk(s.fallback) &&
  (s.ai === null ||
    (is.obj(s.ai) &&
      Object.keys(s.ai).length === 1 &&
      Object.hasOwn(s.ai, 'want') &&
      wantOk(s.ai.want)));

/** 存档切片校验：最多六位村民各一槽，不重复。 */
export function hopeSlotsOk(slots) {
  return (
    (is.arr(slots, IDS.length) &&
      slots.every(slotOk) &&
      new Set(slots.map(s => s.id)).size === slots.length) ||
    'hopeSlots'
  );
}

/** 这一槽要起的人和事现在还成立吗（人物还在村里、冷却到了、旧嫌隙还在、揭晓日没撞车）。 */
export function slotFits(w, s, day) {
  if (!slotOk(s) || s.day !== day) return false;
  const f = s.fallback;
  const h = w.hopes[f.who];
  if (!h) return false;
  if (f.kind === 'custom') {
    if (!(h.state === 'idle' && h.round === 0 && day >= HOPES[f.who].start)) return false;
  } else {
    if (h.state !== 'done' && h.state !== 'failed') return false;
    const gap = s.force ? HOPE_LIFE.minCooldown : cooldownDays(w, f.who, h.at);
    if (day - h.at < gap) return false;
    if (f.kind === 'makeUp') {
      const open = w.opinion.notes.some(
        x =>
          x.from === f.who &&
          x.to === f.params.target &&
          x.n < 0 &&
          x.why === f.params.why &&
          !DEBT_WHYS.has(x.why) &&
          (!x.until || x.until > day),
      );
      if (!open) return false;
    }
    if (HOPE_KINDS[f.kind].reveal) {
      if (!(f.params.day > day)) return false;
      let used = 0;
      for (const id of IDS) {
        const o = w.hopes[id];
        if (o.state === 'saving' && o.params.day === f.params.day) used++;
      }
      if (used >= HOPE_LIFE.maxPerRevealDay) return false;
    }
  }
  return !(s.ai !== null && !wantOk(s.ai.want));
}

/** 给某一天预排槽位：不抽规则随机数、不启动盼头；同一天已有槽就不再动。 */
export function planHopeSlots(w, day, api) {
  if (w.hopeSlots.some(s => s.day === day)) return;
  const canRound1 = id => {
    const h = w.hopes[id];
    return h.state === 'idle' && h.round === 0 && day >= HOPES[id].start;
  };
  const cooled = (id, minGap = null) => {
    const h = w.hopes[id];
    if (h.state !== 'done' && h.state !== 'failed') return false;
    const gap = minGap ?? cooldownDays(w, id, h.at);
    return day - h.at >= gap;
  };
  const order = list =>
    list
      .map((id, i) => ({
        id,
        at: w.hopes[id].at,
        r: roll(w, STREAM.hopePick, day, i, 211),
      }))
      .sort((a, b) => a.at - b.at || a.r - b.r)
      .map(x => x.id);
  const add = (id, kind, params, why, force) => {
    const want = hopeText(id, { kind, params }, api.persona.get(w, id)?.tempers || []).want;
    if (!wantTextOk(want)) return;
    w.hopeSlots.push({
      id: slotId(day, id),
      day,
      fallback: { who: id, kind, params, why, want },
      ai: null,
      locked: false,
      force,
    });
  };

  const planned = new Set();
  for (const id of order(IDS.filter(id => canRound1(id) || cooled(id)))) {
    if (canRound1(id)) {
      add(id, 'custom', {}, [], false);
      planned.add(id);
      continue;
    }
    const pick = pickNextHope(w, id, api, false, day);
    if (!pick) continue;
    add(id, pick.kind, pick.params, whyOf(pick.terms), false);
    planned.add(id);
  }

  if (day >= HOPES.shi.start + 2) {
    for (const id of order(IDS.filter(id => canRound1(id) || cooled(id, HOPE_LIFE.minCooldown)))) {
      if (planned.has(id)) continue;
      const pick = pickNextHope(w, id, api, true, day);
      if (!pick) continue;
      add(id, pick.kind, pick.params, whyOf(pick.terms), true);
      planned.add(id);
    }
  }
}

/** 锁定当日槽：不等回包、不再抽签，锁完由 startSlots 接进正式盼头。 */
export function lockHopeSlots(w, day) {
  for (const s of w.hopeSlots) if (s.day === day) s.locked = true;
}

/** 把当日槽按序接进正式盼头，接完清掉当日全部槽（含没用上的）。start 形如 startHope(..., aiWant)。 */
export function startSlots(w, day, emit, start) {
  lockHopeSlots(w, day);
  const started = new Set();
  const today = w.hopeSlots.filter(s => s.day === day);
  let active = IDS.filter(id => w.hopes[id].state === 'saving').length;
  const take = s => {
    if (!slotFits(w, s, day)) return false;
    const f = s.fallback;
    const aiWant = s.ai !== null && wantOk(s.ai.want) ? s.ai.want : null;
    start(w, f.who, f.kind, f.params, f.why, day, emit, aiWant);
    started.add(f.who);
    active++;
    return true;
  };
  for (const s of today.filter(s => !s.force)) {
    if (active >= HOPE_LIFE.maxActive) break;
    take(s);
  }
  if (day >= HOPES.shi.start + 2 && active < HOPE_LIFE.minActive) {
    for (const s of today.filter(s => s.force)) {
      if (active >= HOPE_LIFE.minActive) break;
      take(s);
    }
  }
  w.hopeSlots = w.hopeSlots.filter(s => s.day > day);
  return started;
}

/** 具名命令 hope.describe：模型只能改明天还没锁的槽，只补一句具体的盼头。 */
export function describeHope(w, input) {
  if (!is.obj(input) || typeof input.slot !== 'string') refuse('没有这份明日盼头');
  const s = w.hopeSlots.find(x => x.id === input.slot);
  if (!s || s.locked || s.day !== w.clock.day + 1) refuse('这份盼头槽位已经不收补写');
  if (!slotFits(w, s, s.day)) refuse('这份盼头的人或事已经变了');
  const { slot, type, revision, ...ai } = input;
  if (Object.keys(ai).length !== 1 || !Object.hasOwn(ai, 'want') || !wantOk(ai.want))
    refuse('这份盼头写得不合规矩');
  s.ai = { want: ai.want };
}
