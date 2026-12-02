// 村志的算数部分：「有事」两类的清单、红线、分位数、汇总成表、改前改后按种子配对比。
// 不跑游戏，只吃 tools/village-sim.mjs 记下的数，测试直接拿来核。
// 数的样子（--json 写出去、--against 读回来的都是它）：
//   meta     {seeds, from, days, seasonDays, again 头一个种子跑两遍一样不一样, ms}
//   rows     每局每季每位村民一行：FIELDS 各一格，加心烦、钱，和两类「有事」各自的合计 warm、hard
//   seasons  每局每季一行：雨天，六人是不是都有两类的事，闲聊集中度，好感过 15、过 30 的对数
//   hashes   每个种子全部事实的摘要；problems 没守住的红线
import { PEOPLE, ON_MAP } from '../src/content/people.js';
import { HOUSES } from '../src/content/purse.js';

/** 每人每季记的数和它们的叫法，次序就是 JSON 里的次序。 */
export const LABELS = {
  chat: '闲聊',
  treat: '送吃的',
  withdraw: '躲清静',
  borrow: '借进',
  lend: '借出',
  repay: '还钱',
  welsh: '赖账',
  welshed: '被赖',
  relief: '接济',
  reliefGot: '受接济',
  take: '顺手拿',
  snap: '憋不住',
  cope: '用毛病解闷',
  spent: '大开销',
  short: '钱不够',
  hopeStage: '盼头进一段',
  hopeDone: '盼头办成',
  hopeFailed: '盼头办不成',
  asked: '上门找你借',
  heard: '听来的闲话',
  spreadAbout: '被传的闲话',
};
export const FIELDS = Object.keys(LABELS);

// 「有事」分两类，碰上一样就算（#71，12-02 定的）。两张清单只写在这一处。
// 闲聊、送吃的、躲清静天天都有，盼头进一段和闲话另外记，两类都不算。
// 第 4 步接进乡村局面以后，只往烟火人情类里加。
/** 烟火人情类：「六人各有事」靠它撑。 */
export const WARM = ['relief', 'reliefGot', 'hopeDone', 'hopeFailed'];
/** 拮据摩擦类：少见的暗线，只设上限，不拿来凑「六人各有事」。 */
export const HARD = [
  'borrow',
  'lend',
  'repay',
  'welsh',
  'welshed',
  'take',
  'snap',
  'cope',
  'short',
  'asked',
];
/** 暗线：整局里出过其中一样的局占几成。 */
export const DARK = ['welsh', 'take', 'snap'];
const KIND = { warm: '烟火人情类', hard: '拮据摩擦类' };
/** 红线：上门找你借钱，全村相邻两回至少隔这么多天（11-27 定的）。写死在这里，内容改了也查得出。 */
export const ASK_GAP = 7;

const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
const mean = (/** @type {number[]} */ a) => sum(a) / (a.length || 1);
const who = id => PEOPLE[id]?.name || id;
const houseName = id => HOUSES[id]?.name || who(id);
const seasonCount = meta => Math.ceil(meta.days / meta.seasonDays);
/** 第 s 季（从 0 数）实际跑了几天：最后一季可能不满。 */
const daysIn = (meta, s) => Math.min(meta.seasonDays, meta.days - s * meta.seasonDays);

/** 分位数：排好序后取第 ⌊p·n⌋ 个（从 0 数，最多取到最后一个）。底数的 p10、p50、p90 也这么取。 */
export function quantile(values, p) {
  const s = [...values].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/**
 * 一局的原始数收成两张表，两类「有事」在这里算。raw 来自村志：
 * {seed, rows, seasons: [{season, wetDays, chats: {一对: 闲聊几回}, opinions: 季末 30 对好感}]}
 */
export function tally({ seed, rows, seasons }) {
  const out = rows.map(r => ({ ...r, warm: rowSum(r, WARM), hard: rowSum(r, HARD) }));
  const per = seasons.map(p => {
    const mine = out.filter(r => r.season === p.season);
    const each = kind => ON_MAP.every(id => mine.some(r => r.who === id && r[kind] > 0));
    const chats = Object.values(p.chats);
    const n = sum(chats) || 1;
    return {
      seed,
      season: p.season,
      wetDays: p.wetDays,
      allSixWarm: each('warm'),
      allSixHard: each('hard'),
      chatPairs: chats.length,
      chatHHI: +sum(chats.map(c => (c / n) ** 2)).toFixed(3),
      ties15: p.opinions.filter(v => Math.abs(v) >= 15).length,
      ties30: p.opinions.filter(v => Math.abs(v) >= 30).length,
    };
  });
  return { rows: out, seasons: per };
}
/** 一行里几样数的合计。 */
const rowSum = (r, list) => sum(list.map(f => r[f]));

/**
 * 红线，每局都查：厚道的人不顺手拿；上门找你借钱，全村相邻两回隔 ASK_GAP 天以上；
 * 各户的钱不出负数；心烦在 0–100。watch 由村志逐日记下：
 *   honest 厚道的村民；asks 每回上门借钱是第几天；
 *   coins {n, house, day} 钱最少的那一回；stress {lo, hi} 心烦最低、最高。
 * 返回没守住的那几条，守住了是空的。
 */
export function redLines({ seed, rows, watch }) {
  const out = [];
  for (const id of watch.honest) {
    const n = sum(rows.filter(r => r.who === id).map(r => r.take));
    if (n) out.push(`种子 ${seed}：厚道的${who(id)}顺手拿了 ${n} 回`);
  }
  watch.asks.forEach((day, i) => {
    const last = watch.asks[i - 1];
    if (i && day - last < ASK_GAP)
      out.push(
        `种子 ${seed}：第 ${last} 天和第 ${day} 天都有人上门找你借钱，只隔 ${day - last} 天`,
      );
  });
  const c = watch.coins;
  if (c.n < 0) out.push(`种子 ${seed}：第 ${c.day} 天${houseName(c.house)}的钱是 ${c.n} 文`);
  const { lo, hi } = watch.stress;
  if (lo < 0 || hi > 100) out.push(`种子 ${seed}：心烦出了 0–100（最低 ${lo}，最高 ${hi}）`);
  return out;
}

/**
 * 每局一个数的那些量，汇总和比较都按它们来。key 不变，--against 就按 key 对上；
 * share 为真的是「占几成」，digits 是打印几位小数；values 是「种子 → 这一局的数」。
 */
export function measures({ meta, rows, seasons }) {
  const seeds = [...new Set(seasons.map(x => x.seed))];
  const rowsAt = new Map(),
    seasonAt = new Map(seasons.map(x => [`${x.seed}:${x.season}`, x]));
  for (const r of rows) {
    const k = `${r.seed}:${r.season}`;
    rowsAt.set(k, [...(rowsAt.get(k) || []), r]);
  }
  const list = [];
  const add = (key, label, season, value, how = {}) =>
    list.push({
      key,
      label,
      season,
      share: false,
      digits: 2,
      ...how,
      values: new Map(seeds.map(seed => [seed, value(seed)])),
    });
  const share = { share: true };
  for (let s = 0; s < seasonCount(meta); s++) {
    const R = seed => rowsAt.get(`${seed}:${s}`) || [];
    const S = seed => seasonAt.get(`${seed}:${s}`);
    add(`${s}.allSixWarm`, '六人各有烟火人情类的事的局', s, seed => +S(seed).allSixWarm, share);
    add(`${s}.allSixHard`, '六人各有拮据摩擦类的事的局', s, seed => +S(seed).allSixHard, share);
    for (const kind of ['warm', 'hard'])
      for (const id of ON_MAP) {
        const has = seed => +R(seed).some(r => r.who === id && r[kind] > 0);
        add(`${s}.${kind}.${id}`, `${who(id)}有${KIND[kind]}的事`, s, has, share);
      }
    add(`${s}.warm`, '烟火人情类（件）', s, seed => fieldSum(R(seed), 'warm'));
    add(`${s}.hard`, '拮据摩擦类（件）', s, seed => fieldSum(R(seed), 'hard'));
    for (const f of FIELDS) add(`${s}.${f}`, LABELS[f], s, seed => fieldSum(R(seed), f));
    const each = (seed, f) => mean(R(seed).map(f));
    add(`${s}.maxStress`, '各人季内心烦最高', s, seed => each(seed, r => r.maxStress), {
      digits: 1,
    });
    for (const n of [30, 60]) {
      const days = seed => each(seed, r => r[`days${n}`] / daysIn(meta, s));
      add(`${s}.days${n}`, `心烦过 ${n} 的人天`, s, days, share);
    }
    add(`${s}.ties15`, '好感 |值|≥15 的对数', s, seed => S(seed).ties15, { digits: 1 });
    add(`${s}.ties30`, '好感 |值|≥30 的对数', s, seed => S(seed).ties30, { digits: 1 });
    add(`${s}.chatHHI`, '闲聊集中度 HHI', s, seed => S(seed).chatHHI, { digits: 3 });
    add(`${s}.wetDays`, '雨天', s, seed => S(seed).wetDays, { digits: 1 });
  }
  const dark = new Set(rows.filter(r => DARK.some(f => r[f] > 0)).map(r => r.seed));
  const label = `${seasonCount(meta)} 季里出过赖账、顺手拿、憋不住的局`;
  add('dark', label, null, seed => +dark.has(seed), share);
  return list;
}
/** 几行里同一样数的合计。 */
const fieldSum = (rows, f) => sum(rows.map(r => r[f]));

/**
 * 一项的改前改后，a、b 是「种子 → 这一局的数」。种子一样就配对：每个种子改后减改前，
 * 重抽种子取差的均值；不一样就两边各自重抽、均值相减。重抽 rounds 回，掐掉两头各 2.5%
 * 是 95% 区间（自助法），不含 0 的标出来。重抽的随机按 key 定，同样的输入每回算出一样的区间。
 */
export function contrast(a, b, { key = '', rounds = 2000 } = {}) {
  const sa = [...a.keys()].sort((x, y) => x - y),
    sb = [...b.keys()].sort((x, y) => x - y);
  const paired = sa.length === sb.length && sa.every((s, i) => s === sb[i]);
  const xs = sa.map(s => a.get(s)),
    ys = sb.map(s => b.get(s));
  const rand = randomFor(key);
  const resample = v => {
    let t = 0;
    for (let i = 0; i < v.length; i++) t += v[Math.floor(rand() * v.length)];
    return t / v.length;
  };
  const diffs = paired ? ys.map((y, i) => y - xs[i]) : [];
  const draws = Array.from({ length: rounds }, () =>
    paired ? resample(diffs) : resample(ys) - resample(xs),
  );
  const lo = quantile(draws, 0.025),
    hi = quantile(draws, 0.975);
  const before = mean(xs),
    after = mean(ys);
  const diff = paired ? mean(diffs) : after - before;
  return { paired, before, after, diff, lo, hi, flagged: lo > 1e-12 || hi < -1e-12 };
}

/** 按名字定的随机（FNV-1a 落种，mulberry32 往下抽），只给重抽用。 */
function randomFor(text) {
  let a = 2166136261;
  for (const ch of text) a = Math.imul(a ^ ch.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 改前改后，按 measures 的 key 对上，一项一项比。 */
export function compare(before, after, { rounds = 2000 } = {}) {
  const old = new Map(measures(before).map(m => [m.key, m]));
  const items = measures(after)
    .filter(m => old.has(m.key))
    .map(({ values, ...m }) => ({
      ...m,
      ...contrast(old.get(m.key).values, values, { key: m.key, rounds }),
    }));
  return { paired: items.every(x => x.paired), rounds, items };
}

// 打印：中文一个字占两格，按显示宽度补空格，表才对得齐。
const widthOf = s => [...s].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e7f ? 2 : 1), 0);
const padEnd = (s, w) => s + ' '.repeat(Math.max(0, w - widthOf(s)));
const padStart = (s, w) => ' '.repeat(Math.max(0, w - widthOf(s))) + s;
const pct = (v, digits = 0) => `${(100 * v).toFixed(digits)}%`;

/** 总表，照底数_总表.txt 的样子，「有事」两类分开。返回一行一行的字。 */
export function formatSummary(data) {
  const { meta, problems } = data;
  const all = new Map(measures(data).map(m => [m.key, m]));
  const vals = key => [...all.get(key).values.values()];
  const avg = key => mean(vals(key));
  const lines = [
    `${meta.seeds} 个种子 × ${meta.days} 天，主角不动` +
      (meta.ms ? `；耗时 ${(meta.ms / 1000).toFixed(1)} 秒` : ''),
    `复现：种子 ${meta.from} 跑两遍${meta.again ? '一样' : '不一样！'}`,
    problems.length
      ? `红线：没守住 ${problems.length} 处，见末尾`
      : `红线：都守住了（厚道的人不顺手拿，上门借钱隔 ${ASK_GAP} 天以上，钱不出负数，心烦在 0–100）`,
    `暗线：${all.get('dark').label} ${pct(avg('dark'))}`,
  ];
  for (let s = 0; s < seasonCount(meta); s++) {
    lines.push('', `第 ${s + 1} 季：雨天均 ${avg(`${s}.wetDays`).toFixed(1)}`);
    for (const [kind, six] of [
      ['warm', 'allSixWarm'],
      ['hard', 'allSixHard'],
    ]) {
      const each = ON_MAP.map(id => `${who(id)} ${pct(avg(`${s}.${kind}.${id}`))}`).join('  ');
      lines.push(`  六人各有${KIND[kind]}的事的局 ${pct(avg(`${s}.${six}`))}；各人：${each}`);
    }
    lines.push('  全村一季（均 / p10 / p50 / p90）：');
    for (const k of ['warm', 'hard', ...FIELDS]) {
      const v = vals(`${s}.${k}`);
      const q = p => quantile(v, p);
      const text = v.some(Boolean)
        ? `${mean(v).toFixed(2).padStart(7)} / ${q(0.1)} / ${q(0.5)} / ${q(0.9)}`
        : '0'.padStart(7);
      lines.push(`    ${padEnd(all.get(`${s}.${k}`).label, 18)}${text}`);
    }
    lines.push(
      `  心烦：各人季内最高 均 ${avg(`${s}.maxStress`).toFixed(1)}；` +
        `过 30 的人天占 ${pct(avg(`${s}.days30`), 1)}；过 60 占 ${pct(avg(`${s}.days60`), 1)}`,
      `  好感：|值|≥15 的对数 均 ${avg(`${s}.ties15`).toFixed(1)}` +
        `（共 ${ON_MAP.length * (ON_MAP.length - 1)} 对），≥30 均 ${avg(`${s}.ties30`).toFixed(1)}；` +
        `闲聊集中度 HHI 均 ${avg(`${s}.chatHHI`).toFixed(3)}`,
    );
  }
  lines.push('', `各人 ${seasonCount(meta)} 季合计（全部种子）：`);
  for (const id of ON_MAP) {
    const n = f =>
      fieldSum(
        data.rows.filter(r => r.who === id),
        f,
      );
    lines.push(
      `  ${who(id)} 拿${n('take')} 接济${n('relief')} 借入${n('borrow')} 借出${n('lend')}` +
        ` 赖${n('welsh')} 憋不住${n('snap')}`,
    );
  }
  if (problems.length) lines.push('', '没守住的红线：', ...problems.map(p => `  ${p}`));
  return lines;
}

/** 改前改后那张表，改数的 PR 里贴的就是它。两边都是 0 的项不列。 */
export function formatCompare({ paired, rounds, items }, name = '改前') {
  const show = (x, v, sign = false) => {
    const text = x.share ? pct(v, 1) : v.toFixed(x.digits);
    return sign && v >= 0 ? `+${text}` : text;
  };
  const lines = [
    `和 ${name} 比：` +
      (paired ? '同一批种子，按种子配对' : '不是同一批种子，两边各自重抽') +
      `；95% 区间用自助法重抽 ${rounds} 回，★ 是区间不含 0 的`,
    `  ${padEnd('', 34)}${padStart('改前', 9)}${padStart('改后', 9)}${padStart('差', 9)}  95% 区间`,
  ];
  let zero = 0,
    group;
  for (const x of items) {
    if (x.before === 0 && x.after === 0) {
      zero++;
      continue;
    }
    const head = x.season === null ? '整局' : `第 ${x.season + 1} 季`;
    if (head !== group) lines.push((group = head));
    lines.push(
      `${x.flagged ? '★' : ' '} ${padEnd(x.label, 34)}${padStart(show(x, x.before), 9)}` +
        `${padStart(show(x, x.after), 9)}${padStart(show(x, x.diff, true), 9)}` +
        `  [${show(x, x.lo, true)}, ${show(x, x.hi, true)}]`,
    );
  }
  const marked = items.filter(x => x.flagged).length;
  // 很多项一起比，就算改动不相干、只是换了运气，也会有百分之五上下碰巧标出来；
  // 一边全是 0 的少见事，种子少时区间偏窄。所以 ★ 只说明值得看，要看它落在哪几项上。
  lines.push(
    `★ ${marked} 项区间不含 0。${items.length} 项一起比，碰巧标出几项是常事，` +
      `少见的事种子少时也容易误标；看 ★ 是不是落在这回改动该动的那几项上。` +
      `两边都是 0 的 ${zero} 项没列。`,
  );
  return lines;
}
