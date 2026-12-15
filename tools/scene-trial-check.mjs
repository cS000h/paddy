import { ITEMS } from '../src/content/items.js';
import { WHY } from '../src/content/opinion.js';
import { ATTRS, TAGS, TEMPERS } from '../src/content/traits.js';
import { ON_MAP, PEOPLE, ROUTINE_DAY } from '../src/content/people.js';
import { FEASTS } from '../src/content/almanac.js';
import { PLACE_WORDS } from '../src/content/deeds.js';
import { PASSERS } from '../src/content/passers.js';
import { VISITOR_SURNAMES, VISITOR_GIVEN } from '../src/content/visitors.js';
import { ACTIONS } from '../src/content/actions.js';
import { SCENE_ACTION } from '../src/content/scenes.js';
import { checkNarration } from '../src/sim/voice-check.js';

// 盼头以十点为一档，原稿帮修船成功推进三十点。
export const limits = {
  gain: 2,
  cost: 3,
  pay: 30,
  earn: 20,
  energy: 15,
  mood: 8,
  like: 15,
  total: 30,
  hope: 3,
};
export const budget =
  '所得共2件，耗材共3件，支出30文，收入20文，体力15，心情±8，单人好感绝对值15，全村绝对值合计30，盼头±3档（原值±30）。';
const names = [
  ...ON_MAP.map(id => PEOPLE[id].name),
  ...Object.values(PASSERS).map(x => x.name),
  ...VISITOR_SURNAMES.flatMap(a => VISITOR_GIVEN.map(b => a + b)),
];
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const str = x => typeof x === 'string' && !!x.trim();
const has = (t, k) => str(k) && Object.hasOwn(t, k);
const int = Number.isSafeInteger;
const list = (x, f) => Array.isArray(x) && x.length > 0 && x.every(f);
const pair = (x, f, g) => Array.isArray(x) && x.length === 2 && f(x[0]) && g(x[1]);
const qty = n => int(n) && n > 0;
export const branches = o => (o.check ? [o.check.ok, o.check.bad].map(b => ({ ...o, ...b })) : [o]);
export const resolve = (s, id) => (id === 'a' ? s.a : id === 'b' ? s.b : id);

export function checkScene(s, people = ON_MAP.map(id => ({ id, name: PEOPLE[id].name }))) {
  const errors = [];
  const fail = (kind, why) => errors.push(kind + '：' + why);
  function need(ok, why) {
    if (!ok) fail('字段', why);
  }
  function fields(x, keys, path) {
    if (!obj(x)) {
      fail('字段', path);
      return false;
    }
    for (const key of Object.keys(x))
      if (!keys.split(' ').includes(key)) fail('字段', path + '.' + key);
    return true;
  }
  const allowed = people.map(x => x.name);
  // 只让口吻检查器判实体，避免整幕被单句长度规则误杀。
  const raw = JSON.stringify(s) ?? '';
  for (const name of new Set(names))
    if (name && raw.includes(name)) {
      const r = checkNarration({ genre: 'rumorHeadline', limit: 24, allowed }, name, names);
      if (r.reason === 'entity') fail('人名', name);
    }
  const hit = raw
    .replace(/[\s，。、“”]/gu, '')
    .match(
      /借.{0,4}[钱文银款]|借贷|赖账|赖帐|催债|讨债|欠债|垫.{0,3}[钱文款]|催账|还债|赊账|欠.{0,6}钱|借.{0,3}铜板|垫.{0,3}铜板/,
    );
  if (hit) fail('题材', hit[0]);
  if (
    !fields(
      s,
      'kind a b playerOnly place spot slots doing say bsay story opts echo feast help gossip',
      '局面',
    )
  )
    return errors;
  const actor = id => ON_MAP.includes(id) && people.some(p => p.id === id);
  const who = k => actor(resolve(s, k));
  const text = x =>
    str(x) &&
    !/[<>\r\n]|手写样例|模型生成/.test(x) &&
    !/[{}]/.test(
      x
        .replaceAll('{a}', '')
        .replaceAll('{by}', '')
        .replaceAll(s.b ? '{b}' : '{a}', ''),
    );
  if (!actor(s.a) || ('b' in s && (!actor(s.b) || s.a === s.b)))
    fail('人名', '当事人 ' + s.a + ' / ' + s.b);
  need(['year', 'door', 'hope', 'feast'].includes(s.kind), 'kind');
  if (s.kind === 'feast' || 'feast' in s)
    need(has(FEASTS, s.feast) && FEASTS[s.feast].big, 'feast');
  if ('place' in s || 'slots' in s)
    need(
      has(PLACE_WORDS, s.place) &&
        list(s.slots, n => int(n) && n >= 0 && n < ROUTINE_DAY.slots.length),
      'place / slots',
    );
  if ('spot' in s) need(s.place === 'yard' && s.spot === 'gate.0', 'spot');
  for (const k of ['help', 'playerOnly']) if (k in s) need(typeof s[k] === 'boolean', k);
  for (const k of ['say', 'story', 'gossip']) if (k in s) need(list(s[k], text), k);
  need(s.say || s.story, 'say 或 story');
  if ('doing' in s) need(text(s.doing), 'doing');
  if ('bsay' in s) need(s.b && text(s.bsay), 'bsay');
  if ('echo' in s) need(pair(s.echo, who, text), 'echo');
  if (!Array.isArray(s.opts) || s.opts.length < 2) return [...errors, '字段：opts'];
  const keys = new Set();
  const effect = 'temper tags cost coins gain energy mood like seen news hope reply story gossip';
  function inspect(x, path, base) {
    if (!fields(x, effect + (base ? ' key label alone check' : ''), path)) return;
    const test = (k, f) => {
      if (k in x) need(f(x[k]), path + '.' + k);
    };
    test('temper', v => has(TEMPERS, v));
    test('tags', v => list(v, k => has(TAGS, k)));
    for (const k of ['mood', 'coins', 'hope']) test(k, int);
    for (const k of ['energy', 'news', 'gossip']) test(k, v => typeof v === 'boolean');
    if (!base && 'energy' in x) need(false, path + '.energy 必须在检定前确定');
    if (x.gossip) need(s.gossip, 'gossip');
    for (const k of ['reply', 'story', 'alone']) test(k, text);
    test('seen', v => pair(v, who, text));
    test('cost', v => obj(v) && Object.entries(v).every(([id, n]) => has(ITEMS, id) && qty(n)));
    test('gain', v => pair(v, id => has(ITEMS, id), qty));
    test('like', v =>
      list(v, t =>
        pair(
          t,
          k => k === 'all' || who(k),
          r => has(WHY, r),
        ),
      ));
  }
  for (const [i, o] of s.opts.entries()) {
    const path = 'opts.' + i;
    const start = errors.length;
    inspect(o, path, true);
    if (!obj(o)) continue;
    need(
      str(o.key) && !keys.has(o.key) && text(o.label) && o.label.length <= 10,
      path + ' 按钮或重复编号',
    );
    keys.add(o.key);
    if ('check' in o && fields(o.check, 'attr near ok bad', path + '.check')) {
      need(has(ATTRS, o.check.attr) && text(o.check.near), path + '.check');
      for (const k of ['ok', 'bad']) inspect(o.check[k], path + '.' + k, false);
    }
    if (errors.length !== start) continue;
    for (const b of [o, ...branches(o)]) {
      const sums = Object.fromEntries(ON_MAP.map(id => [id, 0]));
      for (const [k, r] of b.like ?? [])
        for (const id of k === 'all' ? ON_MAP : [resolve(s, k)]) sums[id] += Math.abs(WHY[r].n);
      const sum = v => Object.values(v).reduce((a, n) => a + n, 0);
      const use = {
        gain: b.gain?.[1] ?? 0,
        cost: sum(b.cost ?? {}),
        pay: -b.coins,
        earn: b.coins,
        energy: o.energy ? ACTIONS[SCENE_ACTION].energy : 0,
        mood: Math.abs(b.mood),
        like: Math.max(...Object.values(sums)),
        total: sum(sums),
        hope: Math.abs(b.hope) / 10,
      };
      for (const [k, n] of Object.entries(use))
        if (n > limits[k]) fail('预算', path + ' ' + k + ' ' + n + ' > ' + limits[k]);
    }
  }
  return [...new Set(errors)];
}
