// 村志：不开画面跑村子。主角什么也不做：每天只是过时辰、睡觉，村里照常过日子。
// 用来调数（content/ 的 purse、deeds、debts、stress、opinion），也看故事是不是自己冒出来了。
// 一局逐日看：谁对谁做了什么、各户的钱和年景、谁心烦、谁对谁的好感怎么变。
//   node tools/village-sim.mjs [天数=30] [种子=1] [--quiet 只打印最后的总账]
// 很多局一起量：按季汇成一张表，查红线和复现，能存成 JSON、和改之前的按种子配对比。
//   node tools/village-sim.mjs --seeds 200 [--days 42] [--from 1]
//                              [--json 出.json] [--against 底.json --focus borrow,dark]
//   子 Issue 先写明看哪几项（--focus 的名字，比如 borrow,dark）。在 main 上为两批种子各存一份底：
//     node tools/village-sim.mjs --seeds 200 --json .cache/底.json
//     node tools/village-sim.mjs --seeds 200 --from 201 --json .cache/底-201.json
//   改数时拿第一批调，最后拿没用过的第二批确认，两张比较表都贴进 PR：
//     node tools/village-sim.mjs --seeds 200 --against .cache/底.json --focus borrow,dark
//     node tools/village-sim.mjs --seeds 200 --from 201 --against .cache/底-201.json --focus 同上
// 测试里 import { simulate } 拿一局的日志，{ measure } 拿多局的数；汇总和比较分别在 village-stats.mjs、village-compare.mjs。
import { sample } from './scene-packs.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createGame } from '../src/port/game.js';
import { visitorId } from '../src/sim/visitor-profile.js';
import { VISITOR_UNKNOWN_NAME } from '../src/content/visitors.js';
import { PEOPLE, ON_MAP } from '../src/content/people.js';
import { DEEDS } from '../src/content/deeds.js';
import { busyJob } from '../src/sim/plugins/favors.js';
import { ROUTINE_DAY } from '../src/content/people.js';
import { mention } from '../src/content/favors.js';
import { HOUSES } from '../src/content/purse.js';
import { CALENDAR } from '../src/content/calendar.js';
import { WEATHER_TYPES } from '../src/content/weather.js';
import {
  FIELDS,
  tally,
  redLines,
  staleBase,
  formatSummary,
  formatHopesCompare,
} from './village-stats.mjs';
import { expandFocus, compare, formatCompare } from './village-compare.mjs';
import { narrationEvalRow } from '../src/sim/narration.js';
import { createSim, PLUGINS } from '../src/sim/index.js';

const name = id =>
  id === 'hero'
    ? '你'
    : PEOPLE[id]?.name || HOUSES[id]?.name || (visitorId(id) ? VISITOR_UNKNOWN_NAME : id);

// 单局日志里缘由怎么说。性情打分值看是往高推还是往低推（动作里权重的正负），处境直接说。
// prettier-ignore
const WHY_WORDS = {
  greed: ['大方', '贪'], honor: ['不守规矩', '守规矩'], social: ['不爱来往', '爱来往'], bold: ['胆小', '大胆'],
  vengeful: ['不记仇', '记仇'], energy: ['不爱折腾', '爱折腾'], trust: ['不信人', '信人'], ambition: ['知足', '图多'],
  opinion: '处得来', stress: '心烦', coins: '手里宽', short: '自家缺钱', needy: '那户缺钱', secrets: '知道秘密',
};
/**
 * 一件事的缘由排成字：['ai.greed', 'at.needy'] → （大方、那户缺钱）；没有缘由是空串。
 * 见闻不是做的人开头的（借钱写的是借的那位、不留名的接济），写明是谁的缘由：（桂嫂：大方）。
 */
function whyWords(d) {
  const words = d.why.map(k => {
    const [kind, key] = k.split('.');
    if (kind === 'ai') return WHY_WORDS[key][DEEDS[d.id].ai[key] > 0 ? 1 : 0];
    if (kind === 'at') return WHY_WORDS[key];
    return k === 'strain' ? '顺性子' : '碰巧';
  });
  if (!words.length) return '';
  const lead = d.line.startsWith(name(d.who)) ? '' : `${name(d.who)}：`;
  return `（${lead}${words.join('、')}）`;
}

// 村志两条入口用同一张合法的落脚单；不能用同一对性子让命令悄悄被拒。
const sheet = (own = 'shy') => ({
  origin: 'uncle-field',
  family: own === 'calm' || own === 'hasty' ? 'diligent' : 'calm',
  own,
});

function settle(seed, own) {
  const game = createGame({ seed });
  const out = game.dispatch('origin.settle', sheet(own));
  if (!out.ok) throw Error('落脚失败：' + out.reason);
  return game;
}

/** 一个钟头一个钟头地过，过到晚上八点（时间停住也停）。 */
function toEvening(game, afterHour = () => {}) {
  while (!game.ask('clock').stopped && game.ask('clock').minute < 20 * 60) {
    game.dispatch('clock.advance', { minutes: CALENDAR.tickMinutes * 6 });
    afterHour();
  }
}

/**
 * 跑 days 天，返回 {days: [{day, date, weather, lines}], totals}。
 * 工具读存档里的世界是为了看全貌（钱数、心烦），画面一侧不许这样做。
 */
export function simulate({ days = 30, seed = 1 } = {}) {
  const game = settle(seed);
  const out = [];
  const totals = { deeds: {}, spent: 0, short: 0, snapped: 0, coped: 0 };
  let lines = [];
  game.onCommit(facts => {
    for (const f of facts) {
      const d = f.data;
      if (f.type === 'deed.done') {
        lines.push(`  ${d.line}${whyWords(d)}`);
        totals.deeds[d.id] = (totals.deeds[d.id] || 0) + 1;
      } else if (f.type === 'purse.spent') {
        totals.spent++;
        if (d.short) totals.short++;
        lines.push(
          `  【开销】${name(d.house)}：${d.title}，要 ${d.n} 文` +
            (d.short ? `，还差 ${d.short} 文` : ''),
        );
      } else if (f.type === 'purse.fortune') lines.push(`  【换季】${name(d.house)}${d.word}`);
    }
  });
  const world = () => game.save().state.world;
  const witnessSeen = new Set();
  for (let i = 0; i < days; i++) {
    const c = game.ask('clock');
    const head = `第${c.day}天 ${c.year}年${c.seasonName}季第${c.dayOfSeason}日 ${game.ask('weather').name}`;
    toEvening(game);
    const w = world();
    for (const x of w.witness.list)
      if (!witnessSeen.has(x.id) && ['snap', 'cope'].includes(x.act)) {
        witnessSeen.add(x.id);
        totals[x.act === 'snap' ? 'snapped' : 'coped']++;
      }
    const purses = Object.entries(w.purses.houses)
      .map(([id, h]) => `${name(id)}${h.coins}${h.short ? `(欠${h.short.n})` : ''}`)
      .join(' ');
    const vexed = ON_MAP.map(id => [id, w.persona[id].stress])
      .filter(([, n]) => n > 0)
      .map(([id, n]) => `${name(id)}${n}`)
      .join(' ');
    out.push({
      day: c.day,
      head,
      lines,
      purses,
      vexed,
      paddy: game.ask('paddy'),
    });
    lines = [];
    game.dispatch('sleep', {});
  }
  const w = world();
  const ties = [];
  for (const a of ON_MAP)
    for (const b of ON_MAP)
      if (a !== b) {
        const o = game.ask('opinion', a, b);
        if (o && Math.abs(o.value) >= 15) ties.push(`${name(a)}→${name(b)} ${o.value}`);
      }
  totals.ties = ties;
  totals.coping = ON_MAP.filter(id => w.persona[id].coping.length).map(
    id => `${name(id)}：${w.persona[id].coping.join('、')}`,
  );
  return { days: out, totals };
}

/** 把日志排成给人看的字。 */
export function printLog({ days, totals }, quiet = false) {
  const rows = [];
  if (!quiet)
    for (const d of days) {
      rows.push(d.head);
      rows.push(...d.lines);
      rows.push(`  钱：${d.purses}`);
      if (d.vexed) rows.push(`  心烦：${d.vexed}`);
      if (d.paddy && d.paddy.stage !== 'fallow')
        rows.push(
          `  水田：${d.paddy.label}，水位 ${d.paddy.level}，已割 ${d.paddy.strips.filter(s => s.cutBy).length} 垄`,
        );
    }
  const n = Object.entries(totals.deeds)
    .map(([k, v]) => `${k} ${v}`)
    .join('，');
  rows.push(`——总账：做事 ${n || '无'}；大开销 ${totals.spent} 笔（钱不够 ${totals.short} 笔）`);
  rows.push(`  憋不住 ${totals.snapped} 回，用毛病解闷 ${totals.coped} 回`);
  rows.push(`  好感过 15 的：${totals.ties.join('，') || '无'}`);
  rows.push(`  染上的毛病：${totals.coping.join('；') || '无'}`);
  return rows.join('\n');
}

// 见闻里的一件事记到哪一格：[做的人, 对着的人]。
const ACT_FIELDS = {
  chat: ['chat'],
  treat: ['treat'],
  withdraw: ['withdraw'],
  borrow: ['borrow', 'lend'],
  repay: ['repay'],
  welsh: ['welsh', 'welshed'],
  relief: ['relief', 'reliefGot'],
  reliefQuiet: ['relief', 'reliefGot'],
  take: ['take'],
  snap: ['snap'],
  cope: ['cope'],
};
// 事实记到哪一格（事实落在哪天，就记进哪一季）。
const FACT_FIELDS = {
  'hope.started': 'hopeStarted',
  'hope.stage': 'hopeStage',
  'hope.done': 'hopeDone',
  'hope.failed': 'hopeFailed',
  'debt.asked': 'asked',
};

/**
 * 跑一局，按季记下每位村民的数，和查红线要看的东西。两类「有事」、红线怎么判在 village-stats.mjs。
 * 见闻每小时翻一遍，免得漏掉当天就传开的闲话；新增的知情人按传开的日子计数。
 */
export function runSeed(seed, days, { observe = () => {}, own } = {}) {
  const game = settle(seed, own);
  const span = CALENDAR.seasonDays,
    count = Math.ceil(days / span);
  const seasonOf = day => Math.floor((day - 1) / span);
  const rows = [],
    seasons = [];
  for (let s = 0; s < count; s++) {
    seasons.push({ season: s, wetDays: 0, chats: {}, opinions: [], scenes: {} });
    for (const who of ON_MAP)
      rows.push({
        seed,
        season: s,
        who,
        ...Object.fromEntries(FIELDS.map(f => [f, 0])),
        maxStress: 0,
        days30: 0,
        days60: 0,
        coinsEnd: 0,
        coinsMin: Infinity,
      });
  }
  const rowOf = (s, who) => rows[s * ON_MAP.length + ON_MAP.indexOf(who)];
  const bump = (day, who, f, n = 1) => {
    if (ON_MAP.includes(who) && seasonOf(day) < count) rowOf(seasonOf(day), who)[f] += n;
  };
  const watch = {
    honest: [],
    asks: [],
    coins: { n: Infinity, house: '', day: 0 },
    stress: { lo: Infinity, hi: -Infinity },
  };
  const hopes = { started: 0, done: 0, failed: 0, gaveUp: 0, byKind: {}, activeAt: {} };
  const bumpKind = (kind, key) => {
    const k = (hopes.byKind[kind] ||= { started: 0, done: 0, failed: 0, gaveUp: 0 });
    k[key]++;
    hopes[key]++;
  };
  // 局面清早了结：事实里只写谁接的，当事的甲、乙要从昨晚的村子里找，对着谁做的看刚记下的见闻。
  const settled = (day, { id, by }) => {
    if (seasonOf(day) >= count) return;
    const n = (seasons[seasonOf(day)].scenes[id] ||= [0, 0]);
    n[by ? 0 : 1]++;
    if (!by) return;
    const e = w.scenes.live.find(x => x.id === id);
    const seen = game
      .save()
      .state.world.witness.list.findLast(x => x.act === id && x.who === by && x.day === day);
    bump(day, by, 'sceneTook');
    for (const other of new Set([e?.a, e?.b, seen?.to]))
      if (other && other !== by) bump(day, other, 'sceneWith');
  };
  const hash = createHash('sha256');
  game.onCommit(facts => {
    const day = game.ask('clock').day;
    for (const f of facts) {
      observe(f, day);
      hash.update(f.type + JSON.stringify(f.data) + '\n');
      const d = f.data;
      if (f.type === 'purse.spent') {
        bump(day, d.house, 'spent');
        if (d.short) bump(day, d.house, 'short');
      } else if (Object.hasOwn(FACT_FIELDS, f.type)) bump(day, d.who, FACT_FIELDS[f.type]);
      if (f.type === 'hope.started') bumpKind(d.kind, 'started');
      if (f.type === 'hope.done') bumpKind(d.kind, 'done');
      if (f.type === 'hope.failed') {
        bumpKind(d.kind, 'failed');
        if (d.gaveUp) bumpKind(d.kind, 'gaveUp');
      }
      if (f.type === 'debt.asked') watch.asks.push(day);
      if (f.type === 'scene.settled') settled(day, d);
    }
  });
  const seen = new Map(); // 见闻编号 → 上回翻到时，哪些人知道
  const scan = w => {
    for (const x of w.witness.list) {
      if (!seen.has(x.id)) {
        seen.set(x.id, new Set(x.knows));
        const [mine, theirs] = Object.hasOwn(ACT_FIELDS, x.act) ? ACT_FIELDS[x.act] : [];
        if (mine) bump(x.day, x.who, mine);
        if (theirs) bump(x.day, x.to, theirs);
        if (
          x.act === 'chat' &&
          ON_MAP.includes(x.who) &&
          ON_MAP.includes(x.to) &&
          seasonOf(x.day) < count
        ) {
          const chats = seasons[seasonOf(x.day)].chats,
            pair = [x.who, x.to].sort().join('-');
          chats[pair] = (chats[pair] || 0) + 1;
        }
      } else {
        const previous = seen.get(x.id);
        const grown = x.knows.filter(id => !previous.has(id) && ON_MAP.includes(id));
        seen.set(x.id, new Set(x.knows));
        for (const k of grown) bump(w.clock.day, k, 'heard');
        if (grown.length) bump(w.clock.day, x.who, 'spreadAbout', grown.length);
      }
    }
  };
  let w;
  const scanHour = () => {
    w = game.save().state.world;
    scan(w);
    observe(null, w.clock.day, w.witness);
  };
  for (let i = 0; i < days; i++) {
    scanHour();
    toEvening(game, scanHour);
    const day = w.clock.day,
      s = seasonOf(day);
    if (WEATHER_TYPES[w.weather.now]?.tags.includes('wet')) seasons[s].wetDays++;
    for (const id of ON_MAP) {
      const r = rowOf(s, id),
        stress = w.persona[id].stress,
        coins = w.purses.houses[id].coins;
      r.maxStress = Math.max(r.maxStress, stress);
      if (stress >= 30) r.days30++;
      if (stress >= 60) r.days60++;
      r.coinsEnd = coins;
      r.coinsMin = Math.min(r.coinsMin, coins);
    }
    for (const [house, h] of Object.entries(w.purses.houses))
      if (h.coins < watch.coins.n) watch.coins = { n: h.coins, house, day };
    for (const p of Object.values(w.persona)) {
      watch.stress.lo = Math.min(watch.stress.lo, p.stress);
      watch.stress.hi = Math.max(watch.stress.hi, p.stress);
    }
    if ((i + 1) % span === 0 || i === days - 1)
      for (const a of ON_MAP)
        for (const b of ON_MAP)
          if (a !== b) seasons[s].opinions.push(game.ask('opinion', a, b).value);
    if (day === 30 || day === 60 || day === 90)
      hopes.activeAt[day] = game.ask('hopes').filter(h => h.state === 'saving').length;
    const slept = game.dispatch('sleep', {});
    if (own && !slept.ok) throw Error(`种子 ${seed} 第 ${day} 天过夜失败：${slept.reason}`);
  }
  watch.honest = ON_MAP.filter(id => w.persona[id].tempers.includes('honest'));
  return { seed, rows, seasons, watch, hopes, hash: hash.digest('hex').slice(0, 16) };
}

function mergeHopes(list, seeds) {
  const out = {
    seeds,
    started: 0,
    done: 0,
    failed: 0,
    gaveUp: 0,
    byKind: {},
    activeAt: { 30: [], 60: [], 90: [] },
  };
  for (const h of list) {
    out.started += h.started;
    out.done += h.done;
    out.failed += h.failed;
    out.gaveUp += h.gaveUp;
    for (const [k, v] of Object.entries(h.byKind)) {
      const dst = (out.byKind[k] ||= { started: 0, done: 0, failed: 0, gaveUp: 0 });
      dst.started += v.started;
      dst.done += v.done;
      dst.failed += v.failed;
      dst.gaveUp += v.gaveUp;
    }
    for (const d of [30, 60, 90])
      if (h.activeAt[d] !== undefined) out.activeAt[d].push(h.activeAt[d]);
  }
  return out;
}

/**
 * 很多局一起量：每个种子跑一局，查红线；头一个种子再跑一遍，全部事实的摘要要一样。
 * 返回的就是 --json 写出去的那份（耗时 ms 由命令行补上，这里同样的参数每回一样）。
 */
export function measure({ seeds = 200, days = 42, from = 1, onSeed = () => {} } = {}) {
  const data = {
    meta: { seeds, from, days, seasonDays: CALENDAR.seasonDays, again: true },
    rows: [],
    seasons: [],
    hashes: {},
    problems: [],
  };
  const hopeList = [];
  for (let seed = from; seed < from + seeds; seed++) {
    const raw = runSeed(seed, days);
    const t = tally(raw);
    data.rows.push(...t.rows);
    data.seasons.push(...t.seasons);
    data.hashes[seed] = raw.hash;
    data.problems.push(...redLines(raw));
    hopeList.push(raw.hopes);
    onSeed(seed - from + 1);
  }
  data.hopes = mergeHopes(hopeList, seeds);
  data.meta.again = runSeed(from, days).hash === data.hashes[from];
  if (!data.meta.again) data.problems.push(`种子 ${from} 跑两遍，事实不一样`);
  return data;
}

/** 与批量统计分开跑；提前收集见闻，避免睡醒时过期的事从样本里消失。 */
export function exportNarrationRequests({ seeds = 1, days = 42, from = 1 } = {}) {
  const rows = [];
  for (let seed = from; seed < from + seeds; seed++) {
    const game = settle(seed);
    for (let i = 0; i < days; i++) {
      toEvening(game);
      const {
        state: { world },
      } = game.save();
      const player = world.player.controls;
      const out = game.dispatch('sleep', {});
      if (!out.ok) throw new Error(out.reason);
      const latest = game.save().state.world.witness.list;
      const events = [
        ...new Map([...world.witness.list, ...latest].map(x => [x.id, x])).values(),
        ...world.narrate.mine,
      ];
      for (const item of game.ask('narrate.requests'))
        rows.push(narrationEvalRow(item, events, player, seed));
    }
  }
  return rows;
}

const USAGE =
  '用法：node tools/village-sim.mjs --seeds 200 [--days 42] [--from 1]' +
  ' [--json 出.json] [--against 底.json --focus borrow,dark] [--requests 请求.json]' +
  ' [--scene-packs 村况.json] [--hopes [--only-sleep]]';

export const scenePacks = () => sample(settle, toEvening);

const pushHelper = {
  id: 'tool.hopePush',
  requires: ['commands', 'hopes'],
  install(ctx) {
    ctx.services.commands.register('tool.hopePush', ({ draft, input }) => {
      ctx.services.hopes.push(draft.world, input.who, input.n);
    });
  },
};

/** 单局盼头对照：help 为假时不管；为真时每起一桩用 hopes.push 推一把（+30，照常受 50% 上限）。 */
export function hopeRun(seed, help, days = 90, { onlySleep = false } = {}) {
  const pushQueue = [];
  const hopes = { started: 0, done: 0, failed: 0, gaveUp: 0, byKind: {}, activeAt: {} };
  const bumpKind = (kind, key) => {
    const k = (hopes.byKind[kind] ||= { started: 0, done: 0, failed: 0, gaveUp: 0 });
    k[key]++;
    hopes[key]++;
  };
  const track = facts => {
    for (const f of facts) {
      const d = f.data;
      if (f.type === 'hope.started') {
        bumpKind(d.kind, 'started');
        if (help) pushQueue.push(d.who);
      } else if (f.type === 'hope.done') bumpKind(d.kind, 'done');
      else if (f.type === 'hope.failed') {
        bumpKind(d.kind, 'failed');
        if (d.gaveUp) bumpKind(d.kind, 'gaveUp');
      }
    }
  };
  const sim = createSim({
    seed,
    plugins: [...PLUGINS, ...(help ? [pushHelper] : [])],
    onCommit: outcome => track(outcome.facts),
  });
  const run = (type, input = {}) =>
    sim.dispatcher.dispatch({ ...input, type, revision: sim.dispatcher.snapshot().revision });
  const ask = (name, ...args) => sim.queries.run(name, sim.dispatcher.snapshot().world, ...args);
  const settled = run('origin.settle', sheet());
  if (!settled.ok) throw Error('落脚失败：' + settled.reason);
  for (let d = 1; d <= days; d++) {
    if (!onlySleep) {
      while (!ask('clock').stopped && ask('clock').minute < 20 * 60) {
        run('clock.advance', { minutes: CALENDAR.tickMinutes * 6 });
      }
    }
    while (pushQueue.length) run('tool.hopePush', { who: pushQueue.shift(), n: 30 });
    if (d === 30 || d === 60 || d === 90)
      hopes.activeAt[d] = ask('hopes').filter(h => h.state === 'saving').length;
    run('sleep', {});
  }
  return hopes;
}

/** 跑两组同种子盼头对照：玩家不管 vs 每桩帮一次。 */
export function measureHopes({
  seeds = 200,
  days = 90,
  from = 1,
  onlySleep = false,
  onSeed = () => {},
} = {}) {
  const off = [],
    on = [];
  for (let seed = from; seed < from + seeds; seed++) {
    off.push(hopeRun(seed, false, days, { onlySleep }));
    on.push(hopeRun(seed, true, days, { onlySleep }));
    onSeed(seed - from + 1);
  }
  return { off: mergeHopes(off, seeds), on: mergeHopes(on, seeds) };
}

/** 多种子的命令行。返回退出码：红线没守住、复现不了是 1，参数不对是 2。 */
function main(argv) {
  if (argv.includes('--scene-packs')) {
    const file = argv[argv.indexOf('--scene-packs') + 1] ?? '.cache/scene-trial/packs.json';
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(scenePacks(), null, 2));
    return 0;
  }
  const opt = (key, fallback) => {
    const i = argv.indexOf('--' + key);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  const exporting = argv.includes('--requests');
  const hoping = argv.includes('--hopes');
  const [seeds, days, from] = [
    opt('seeds', exporting ? 1 : hoping ? 200 : undefined),
    opt('days', hoping ? 90 : 42),
    opt('from', 1),
  ].map(Number);
  if (![seeds, days, from].every(n => Number.isInteger(n) && n >= 1)) {
    console.error(USAGE);
    return 2;
  }
  if (hoping) {
    const onlySleep = argv.includes('--only-sleep');
    const res = measureHopes({
      seeds,
      days,
      from,
      onlySleep,
      onSeed: n => process.stderr.write(`\r已跑 ${n}/${seeds} 局`),
    });
    process.stderr.write('\n');
    console.log(formatHopesCompare(res.off, res.on, days).join('\n'));
    return 0;
  }
  if (exporting) {
    const file = opt('requests');
    if (!file || file.startsWith('--')) {
      console.error(USAGE);
      return 2;
    }
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    writeFileSync(file, JSON.stringify(exportNarrationRequests({ seeds, days, from }), null, 2));
    return 0;
  }
  const against = opt('against');
  let focus = [];
  if (argv.includes('--focus')) {
    if (!against) {
      console.error('--focus 需要 --against');
      return 2;
    }
    try {
      focus = expandFocus(opt('focus') ?? '', { days, seasonDays: CALENDAR.seasonDays });
    } catch (error) {
      console.error(error.message);
      return 2;
    }
  }
  const base = against && JSON.parse(readFileSync(against, 'utf8'));
  if (base && (base.meta.days !== days || base.meta.seasonDays !== CALENDAR.seasonDays)) {
    console.error(
      `${against} 跑的是 ${base.meta.days} 天（一季 ${base.meta.seasonDays} 天），对不上`,
    );
    return 2;
  }
  if (base && staleBase(base)) {
    console.error(
      `${against} 是旧底，没记村民了结的局面，不能当成 0 来比。请在 main 上重量一份底数。`,
    );
    return 2;
  }
  const t0 = Date.now();
  const data = measure({
    seeds,
    days,
    from,
    onSeed: n => process.stderr.write(`\r已跑 ${n}/${seeds} 局`),
  });
  process.stderr.write('\n');
  data.meta.ms = Date.now() - t0;
  console.log(formatSummary(data).join('\n'));
  const out = opt('json');
  if (out) {
    mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    writeFileSync(out, JSON.stringify(data));
  }
  if (base) console.log('\n' + formatCompare(compare(base, data, { focus }), against).join('\n'));
  return data.problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  if (
    argv.some(arg => ['--seeds', '--focus', '--requests', '--scene-packs', '--hopes'].includes(arg))
  )
    process.exitCode = main(argv);
  else {
    const args = argv.filter(a => !a.startsWith('--'));
    const quiet = argv.includes('--quiet');
    const days = Number(args[0] || 30),
      seed = Number(args[1] || 1);
    console.log(printLog(simulate({ days, seed }), quiet));
  }
}

// 两组同种子、同作息。主动组每天轮换一个时段拜访六人，先打招呼，有活就帮。
export function favorRun(seed, active, days = 42) {
  const game = settle(seed);
  const stats = Object.fromEntries(
    ON_MAP.map(id => [id, { busy: 0, shown: 0, help: 0, news: 0, returns: 0, loans: 0, value: 0 }]),
  );
  game.onCommit(facts => {
    for (const { type, data } of facts) {
      if (type === 'gift.returned') stats[data.from].returns++;
      if (type === 'debt.asked') stats[data.who].loans++;
    }
  });
  const go = to => game.ask('hero').map === to || game.dispatch('travel.to', { to }).ok;
  for (let day = 1; day <= days; day++) {
    const start = ROUTINE_DAY.slots[(day + seed) % 4];
    while (game.ask('clock').minute < start && !game.ask('clock').stopped) {
      if (!game.dispatch('clock.advance', { minutes: 60 }).ok) throw Error('走时失败');
    }
    if (active)
      for (const id of ON_MAP) {
        const find = () => game.ask('residents').find(p => p.id === id);
        if (!find()?.visible || !go(find().map)) continue;
        const p = find();
        if (!p.visible || p.map !== game.ask('hero').map) continue;
        const row = stats[id];
        const options = game.ask('interaction.options', id);
        if (busyJob(p, game.ask('clock').minute)) row.busy++;
        const help = options.find(o => o.command === 'favor.help');
        if (help) row.shown++;
        const greeting = game.ask('resident.greeting', id);
        if (
          game.dispatch('talk', { to: id, reply: true }).ok &&
          ON_MAP.some(other => greeting === mention(PEOPLE[other].name))
        )
          row.news++;
        if (help && !help.reason && game.dispatch('favor.help', help.input).ok) row.help++;
      }
    if (active) go('yard');
    toEvening(game);
    if (day === days) for (const id of ON_MAP) stats[id].value = game.ask('opinion', id).value;
    else if (!game.dispatch('sleep', {}).ok) throw Error('过夜失败');
  }
  return stats;
}
