// 村志的算数部分：「有事」两类的清单、红线、分位数、汇总成表、为按种子整局比较保留分子、分母。
// 不跑游戏，只吃 tools/village-sim.mjs 记下的数，测试直接拿来核。
// 数的样子（--json 写出去、--against 读回来的都是它）：
//   meta     {seeds, from, days, seasonDays, again 头一个种子跑两遍一样不一样, ms}
//   rows     每局每季每位村民一行：FIELDS 各一格，加心烦、钱，和两类「有事」各自的合计 warm、hard
//   seasons  每局每季一行：雨天，六人是不是都有两类的事，闲聊集中度，好感过 15、过 30 的对数，
//            scenes 各样局面 {编号: [有人接几件, 没人接几件]}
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
  hopeStarted: '盼头起念',
  hopeStage: '盼头进一段',
  hopeDone: '盼头办成',
  hopeFailed: '盼头办不成',
  sceneTook: '接下局面',
  sceneWith: '牵连进局面',
  asked: '上门找你借',
  heard: '听来的闲话',
  spreadAbout: '被传的闲话',
};
export const FIELDS = Object.keys(LABELS);

// 「有事」分两类，碰上一样就算（#71，12-02 定的）。两张清单只写在这一处。
// 闲聊、送吃的、躲清静天天都有，盼头进一段和闲话另外记，两类都不算。
// 乡邻自己了结的局面算烟火人情类：接下的那位和当事的几位都算；没人接的不算，另外记。
/** 烟火人情类：「六人各有事」靠它撑。 */
export const WARM = ['relief', 'reliefGot', 'hopeDone', 'hopeFailed', 'sceneTook', 'sceneWith'];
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
 * {seed, rows, seasons: [{season, wetDays, chats: {一对: 闲聊几回}, opinions: 季末 30 对好感,
 *   scenes: {局面编号: [有人接几件, 没人接几件]}}]}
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
      scenes: p.scenes,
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

export const MIRRORS = {
  borrow: ['lend', '借钱（笔，借进＝借出）'],
  welsh: ['welshed', '赖账（笔，赖账＝被赖）'],
  relief: ['reliefGot', '接济（回，接济＝受接济）'],
  heard: ['spreadAbout', '闲话（回，听来＝被传）'],
};
/**
 * 汇总和比较按 key 对上。kind 区分每局 0/1、普通数、比值的各个分量。
 * share 为真的是「占几成」，digits 是打印几位小数；values 按种子保留数值或各分量，供整局重抽。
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
      kind: 'number',
      share: false,
      digits: 2,
      ...how,
      values: new Map(seeds.map(seed => [seed, value(seed)])),
    });
  const share = { share: true };
  const binary = { ...share, kind: 'binary' };
  const ratio = { ...share, kind: 'ratio' };
  for (let s = 0; s < seasonCount(meta); s++) {
    const R = seed => rowsAt.get(`${seed}:${s}`) || [];
    const S = seed => seasonAt.get(`${seed}:${s}`);
    add(`${s}.allSixWarm`, '六人各有烟火人情类的事的局', s, seed => +S(seed).allSixWarm, binary);
    add(`${s}.allSixHard`, '六人各有拮据摩擦类的事的局', s, seed => +S(seed).allSixHard, binary);
    for (const kind of ['warm', 'hard'])
      for (const id of ON_MAP) {
        const has = seed => +R(seed).some(r => r.who === id && r[kind] > 0);
        add(`${s}.${kind}.${id}`, `${who(id)}有${KIND[kind]}的事`, s, has, binary);
      }
    const total = (seed, fields) => sum(fields.map(f => fieldSum(R(seed), f)));
    // 按件算：受接济、牵连进局面是同一件事的另一头，不再加一遍
    const warm = WARM.filter(f => !['reliefGot', 'sceneWith'].includes(f));
    const hard = HARD.filter(f => !['lend', 'welshed'].includes(f));
    add(`${s}.warm`, '烟火人情类（件）', s, seed => total(seed, warm));
    add(`${s}.hard`, '拮据摩擦类（件）', s, seed => total(seed, hard));
    for (const f of FIELDS)
      add(`${s}.${f}`, LABELS[f], s, seed => fieldSum(R(seed), f), {
        mirror: MIRRORS[f]?.[0],
        compareLabel: MIRRORS[f]?.[1],
      });
    add(`${s}.sceneMissed`, '没人接的局面（件）', s, seed =>
      sum(Object.values(S(seed).scenes).map(([, missed]) => missed)),
    );
    add(
      `${s}.warmTop`,
      '烟火人情最多的一样占比（按件）',
      s,
      seed => warm.map(f => fieldSum(R(seed), f)),
      { ...ratio, top: true },
    );
    add(
      `${s}.chatShare`,
      '闲聊占日常三样比例',
      s,
      seed => [fieldSum(R(seed), 'chat'), total(seed, ['chat', 'treat', 'withdraw'])],
      ratio,
    );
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
  add('dark', label, null, seed => +dark.has(seed), binary);
  const debts = new Map(seeds.map(seed => [seed, [0, 0]]));
  for (const r of rows) {
    const pair = debts.get(r.seed);
    pair[0] += r.welsh;
    pair[1] += r.borrow;
  }
  add('welshRate', '整局赖账占借钱比例', null, seed => debts.get(seed), ratio);
  return list;
}
/** 几行里同一样数的合计。 */
const fieldSum = (rows, f) => sum(rows.map(r => r[f]));

// 打印：中文一个字占两格，按显示宽度补空格，表才对得齐。
const widthOf = s => [...s].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e7f ? 2 : 1), 0);
const padEnd = (s, w) => s + ' '.repeat(Math.max(0, w - widthOf(s)));
export const pct = (v, digits = 0) => `${(100 * v).toFixed(digits)}%`;

/** 存下的底数缺不缺现在要的数：以前的底没记局面，拿来比会把「没量过」当成 0。 */
export function staleBase({ rows, seasons }) {
  return rows.some(r => FIELDS.some(f => !Number.isFinite(r[f]))) || seasons.some(x => !x.scenes);
}

/** 一季里每样局面有人接、没人接各几件（全部种子合计），开得多的在前。 */
export function sceneTable(seasons, s) {
  const all = {};
  for (const x of seasons.filter(x => x.season === s))
    for (const [id, [took, missed]] of Object.entries(x.scenes)) {
      const row = (all[id] ||= { id, took: 0, missed: 0 });
      row.took += took;
      row.missed += missed;
    }
  return Object.values(all).sort(
    (a, b) => b.took + b.missed - a.took - a.missed || (a.id < b.id ? -1 : 1),
  );
}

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
    for (const k of ['warm', 'hard', ...FIELDS, 'sceneMissed']) {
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
    const scenes = sceneTable(data.seasons, s);
    if (scenes.length)
      lines.push(
        '  村里开过的局面（全部种子合计，有人接 / 没人接）：',
        ...scenes.map(x => `    ${padEnd(x.id, 22)}${x.took} / ${x.missed}`),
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
  if (data.hopes) lines.push('', ...formatHopesStats(data.hopes, meta.days));
  if (problems.length) lines.push('', '没守住的红线：', ...problems.map(p => `  ${p}`));
  return lines;
}

/** 单组盼头汇总（按种类成败、起念总数、第 30/60/90 天进行中均数）。 */
export function formatHopesStats(h, days, label = '盼头明细') {
  const rows = [];
  const totalFin = h.done + h.failed;
  rows.push(
    `${label}：起念 ${h.started}（人均 ${(h.started / (h.seeds * ON_MAP.length)).toFixed(2)} 桩），` +
      `办成 ${h.done}，没成 ${h.failed}（提前放弃 ${h.gaveUp}），成功率 ${totalFin ? pct(h.done / totalFin, 1) : '0.0%'}`,
  );
  const marks = [30, 60, 90].filter(d => days >= d);
  if (marks.length) {
    const segs = marks.map(d => {
      const xs = h.activeAt[d];
      const lo = Math.min(...xs),
        hi = Math.max(...xs);
      return `第${d}天 ${mean(xs).toFixed(2)} [${lo}..${hi}]`;
    });
    rows.push(`  进行中均数：${segs.join(' / ')}`);
  }
  const byKind = Object.entries(h.byKind).map(([kind, k]) => {
    const fin = k.done + k.failed;
    const rate = fin ? pct(k.done / fin, 1) : '-';
    return `  ${padEnd(kind, 12)}起 ${String(k.started).padStart(4)}  成 ${String(k.done).padStart(4)}  败 ${String(k.failed).padStart(4)}（放弃 ${String(k.gaveUp).padStart(3)}） ${rate}`;
  });
  return [...rows, ...byKind];
}

/** 两组盼头对比（玩家不管 vs 每桩 hopes.push(+30) 帮一次）。 */
export function formatHopesCompare(off, on, days) {
  const rateOf = h => (h.done + h.failed ? (100 * h.done) / (h.done + h.failed) : 0);
  const diffPt = (rateOf(on) - rateOf(off)).toFixed(1);
  const kinds = [...new Set([...Object.keys(off.byKind), ...Object.keys(on.byKind)])];
  const lines = [
    `=== 盼头两组对照（${off.seeds} 局 × ${days} 天）===`,
    ...formatHopesStats(off, days, '玩家不管'),
    ...formatHopesStats(on, days, '每桩帮一次(+30)'),
    `对比：每桩帮一次成功率 ${rateOf(on).toFixed(1)}% vs 玩家不管 ${rateOf(off).toFixed(1)}%（+${diffPt} 个百分点）`,
    '按种类对比（起念 / 成 / 败 / 成功率）：',
  ];
  for (const kind of kinds) {
    const a = off.byKind[kind] || { started: 0, done: 0, failed: 0 };
    const b = on.byKind[kind] || { started: 0, done: 0, failed: 0 };
    const rA = a.done + a.failed ? pct(a.done / (a.done + a.failed), 1) : '-';
    const rB = b.done + b.failed ? pct(b.done / (b.done + b.failed), 1) : '-';
    lines.push(
      `  ${padEnd(kind, 12)}不管：起${a.started} 成${a.done} 败${a.failed}(${rA}) ｜ 帮一次：起${b.started} 成${b.done} 败${b.failed}(${rB})`,
    );
  }
  return lines;
}
