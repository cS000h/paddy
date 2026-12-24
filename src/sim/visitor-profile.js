// 流动过客的档案与明日槽位。只由 visitors 插件在它自己的切片上接线。
import {
  VISITOR_ROLES,
  VISITOR_TRAVEL,
  VISITOR_SPOTS,
  VISITOR_ABOUT,
  VISITOR_SURNAMES,
  VISITOR_GIVEN,
  VISITOR_TRAITS,
  ROLE_IDS,
  STARTER_VISITOR_ID,
  VISITOR_UNKNOWN_NAME,
} from '../content/visitors.js';
import { CALENDAR } from '../content/calendar.js';
import { PEOPLE } from '../content/people.js';
import { PAIRS, TEMPERS } from '../content/traits.js';
import { MAPS } from '../content/maps/index.js';
import { is } from '../kernel/schema.js';
import { refuse } from '../kernel/dispatch.js';
import { visitorAboutEntity } from './voice-check.js';

export const MAX_ACTIVE = 6;
export const MAX_BOOK = 12;
const TARGET = 2;
// 做事的编号中，0 是自己，1–6 是常驻，7 是玩家。过客只在一个存档内编号。
export const FIRST_NO = 8;
const LAST_NO = 0x7fffffff;
export const visitorId = id => typeof id === 'string' && /^v_[1-9][0-9]{0,15}$/.test(id);

export const activeVisitor = (w, id) =>
  w.visitors?.active?.find?.(v => v?.id === id && v.until >= w.clock.day);

export const isVisitor = (w, id) => visitorId(id) || Boolean(activeVisitor(w, id));

export function visitorName(w, id) {
  if (Object.hasOwn(PEOPLE, id)) return PEOPLE[id].name;
  return (
    activeVisitor(w, id)?.name ??
    w.visitors?.book?.find(v => v.id === id)?.name ??
    (isVisitor(w, id) ? VISITOR_UNKNOWN_NAME : id)
  );
}

// 存档的 map/x/y 只记初始落脚处，照旧校验。此刻的位置不依赖玩家在哪儿或画面跑了多少帧。
export function visitorPositions(w) {
  const { day, minute } = w.clock;
  const active = (w.visitors?.active ?? []).filter(v => v.until >= day);
  const slots = Array(MAX_ACTIVE).fill(null);
  // 回访者的编号可能相差六的倍数。按编号先后占位，冲突就顺延，错峰也用同一个位次。
  for (const { no } of [...active].sort((a, b) => a.no - b.no)) {
    let slot = (no - FIRST_NO + day - 1) % MAX_ACTIVE;
    while (slots[slot] !== null) slot = (slot + 1) % MAX_ACTIVE;
    slots[slot] = no;
  }
  return active.map(({ id, role, no }) => {
    const slot = slots.indexOf(no);
    const { stay, stagger } = VISITOR_TRAVEL;
    const step = Math.floor((Math.max(0, minute - CALENDAR.dayStart) + slot * stagger) / stay);
    const route = VISITOR_ROLES[role].route;
    const map = route[step % route.length];
    return { id, map, ...VISITOR_SPOTS[map][slot], place: map, visible: true, atDoor: false };
  });
}

const tempersOk = ts =>
  Array.isArray(ts) &&
  ts.length === 3 &&
  ts.every(t => typeof t === 'string' && Object.hasOwn(TEMPERS, t)) &&
  new Set(ts.map(t => TEMPERS[t].pair)).size === 3;

const aboutOk = about =>
  typeof about === 'string' &&
  [...about].length <= 24 &&
  /^[\p{Script=Han}，。！？、；：…—]*$/u.test(about) &&
  !visitorAboutEntity(about);

const has = (x, k) => Object.hasOwn(x, k);
const proposal = (ai, returning) =>
  is.obj(ai) &&
  (has(ai, 'about') || has(ai, 'tempers')) &&
  Object.keys(ai).every(k => k === 'tempers' || k === 'about') &&
  (!has(ai, 'tempers') || (!returning && tempersOk(ai.tempers))) &&
  (!has(ai, 'about') || aboutOk(ai.about));

const baseOk = v =>
  is.obj(v) &&
  is.str(v.id, 30) &&
  v.id.length > 0 &&
  is.str(v.name, 20) &&
  typeof v.role === 'string' &&
  has(VISITOR_ROLES, v.role) &&
  is.arr(v.traits, 2) &&
  v.traits.every(t => VISITOR_TRAITS.includes(t)) &&
  is.int(v.no, FIRST_NO, LAST_NO) &&
  tempersOk(v.tempers);

const activeOk = v =>
  baseOk(v) &&
  is.str(v.look, 40) &&
  typeof v.map === 'string' &&
  has(MAPS, v.map) &&
  is.int(v.x, 0, 99) &&
  is.int(v.y, 0, 99) &&
  ['up', 'down', 'left', 'right'].includes(v.dir) &&
  is.int(v.until, 1) &&
  is.int(v.rel, 0, 99) &&
  is.int(v.talkedDay, 0) &&
  is.int(v.stress, 0, 100) &&
  aboutOk(v.about) &&
  typeof v.aboutAi === 'boolean' &&
  typeof v.done === 'boolean';

const bookOk = v =>
  baseOk(v) &&
  is.str(v.look, 40) &&
  !has(v, 'about') &&
  !has(v, 'aboutAi') &&
  !has(v, 'stress') &&
  is.int(v.rel, 1, 99) &&
  is.int(v.visits, 1, 99);
const slotId = (day, id) => day + ':' + id;
const slotOk = s =>
  is.obj(s) &&
  is.int(s.day, 1) &&
  activeOk(s.fallback) &&
  s.id === slotId(s.day, s.fallback.id) &&
  s.fallback.until >= s.day &&
  typeof s.fallback.returning === 'boolean' &&
  !s.fallback.aboutAi &&
  typeof s.locked === 'boolean' &&
  (s.ai === null || proposal(s.ai, s.fallback.returning));

const unique = (xs, key) => new Set(xs.map(key)).size === xs.length;
export function visitorsOk(v) {
  if (!is.obj(v) || !is.int(v.day, 1) || !is.int(v.nextNo, FIRST_NO, LAST_NO + 1)) return 'day/no';
  if (!is.arr(v.active, MAX_ACTIVE) || !v.active.every(activeOk) || !unique(v.active, x => x.id))
    return 'active';
  if (!is.arr(v.book, MAX_BOOK) || !v.book.every(bookOk) || !unique(v.book, x => x.id))
    return 'book';
  if (!is.arr(v.slots, MAX_ACTIVE) || !v.slots.every(slotOk) || !unique(v.slots, x => x.id))
    return 'slots';
  const idToNo = new Map(),
    noToId = new Map();
  for (const { id, no } of [...v.active, ...v.book, ...v.slots.map(s => s.fallback)]) {
    if (no >= v.nextNo || (idToNo.has(id) && idToNo.get(id) !== no)) return 'no';
    if (noToId.has(no) && noToId.get(no) !== id) return 'no';
    idToNo.set(id, no);
    noToId.set(no, id);
  }
  return true;
}

function drawTempers(pick) {
  const pairs = Object.values(PAIRS);
  return Array.from({ length: 3 }, () => {
    const pair = pairs.splice(pairs.indexOf(pick(pairs)), 1)[0];
    return pick(pair);
  });
}

function nextVisitorId(w, core) {
  const id = 'v_' + core.nextId(w);
  // 开局过客的身份由规则给定，不占全局计数。新过客不能接走他的见闻。
  return id === STARTER_VISITOR_ID ? 'v_' + core.nextId(w) : id;
}

function draftVisitor(w, day, future, core) {
  const v = w.visitors;
  const pick = list => list[Math.floor(core.random(w) * list.length)];
  const returning = v.book.filter(b => !future.some(x => x.id === b.id));
  const old = returning.length && core.random(w) < 0.6 ? pick(returning) : null;
  if (!old && v.nextNo > LAST_NO) return null;
  const role = old?.role ?? pick(ROLE_IDS);
  const { look, stay, spot: map } = VISITOR_ROLES[role];
  const points = VISITOR_SPOTS[map];
  const pos = points.find(p => !future.some(x => x.map === map && x.x === p.x && x.y === p.y));
  const name = old?.name ?? pick(VISITOR_SURNAMES) + pick(VISITOR_GIVEN);
  const t1 = old?.traits[0] ?? pick(VISITOR_TRAITS);
  let t2 = old?.traits[1] ?? pick(VISITOR_TRAITS);
  if (t2 === t1) t2 = VISITOR_TRAITS[(VISITOR_TRAITS.indexOf(t1) + 1) % VISITOR_TRAITS.length];
  return {
    id: old?.id ?? nextVisitorId(w, core),
    role,
    name,
    look: old?.look ?? look,
    map,
    ...(pos ?? points[0]),
    traits: old ? [...old.traits] : [t1, t2],
    tempers: old ? [...old.tempers] : drawTempers(pick),
    no: old?.no ?? v.nextNo++,
    rel: old?.rel ?? 0,
    stress: 0,
    about: VISITOR_ABOUT[role],
    aboutAi: false,
    until: day + stay,
    talkedDay: 0,
    done: false,
    returning: Boolean(old),
  };
}

/** 已排好的人占名额和站位；重复调用不会改槽位，也不会多抽签。 */
export function planVisitors(w, day, core) {
  const v = w.visitors;
  const staying = v.active.filter(x => x.until >= day);
  const busyDay = day % 5 === 0 || day % 14 === 1;
  if (!busyDay && (staying.length || day % 2)) return;
  const future = [...staying, ...v.slots.filter(s => s.day === day).map(s => s.fallback)];
  while (future.length < TARGET && v.slots.length < MAX_ACTIVE) {
    const fallback = draftVisitor(w, day, future, core);
    if (!fallback) break;
    future.push(fallback);
    v.slots.push({ id: slotId(day, fallback.id), day, fallback, ai: null, locked: false });
  }
}

/** 不等回包、不再抽签；正式档案接走内容后，过期槽位一并清掉。 */
export function lockVisitors(w, day) {
  const v = w.visitors;
  v.day = day;
  v.active = v.active.filter(x => x.until >= day);
  for (const s of v.slots) {
    if (s.day !== day || s.locked || v.active.length >= MAX_ACTIVE) continue;
    const { returning, ...fallback } = s.fallback;
    if (v.active.some(x => x.id === fallback.id)) continue;
    s.locked = true;
    const old = returning && v.book.find(x => x.id === fallback.id);
    if (old) old.visits = Math.min(99, old.visits + 1);
    v.active.push({
      ...fallback,
      ...s.ai,
      rel: old ? old.rel : fallback.rel,
      aboutAi: s.ai !== null && has(s.ai, 'about') && s.ai.about !== '',
    });
  }
  v.slots = v.slots.filter(s => s.day > day);
}

export function describeVisitor(w, input) {
  if (!is.obj(input) || typeof input.slot !== 'string') refuse('没有这位明日过客');
  const s = w.visitors.slots.find(s => s.id === input.slot);
  if (!s || s.locked || s.day !== w.clock.day + 1) refuse('这份明日过客档案已经不收补写');
  if (w.visitors.active.some(v => v.id === s.fallback.id && v.until >= s.day))
    refuse('这位过客明日仍在村里');
  if (s.fallback.returning && !w.visitors.book.some(v => v.id === s.fallback.id))
    refuse('这位熟客已经不在熟人册里');
  const { slot, type, revision, ...ai } = input;
  if (!proposal(ai, s.fallback.returning)) refuse('这份过客性情或来历不合规');
  s.ai = { ...ai, ...(ai.tempers ? { tempers: [...ai.tempers] } : {}) };
}
