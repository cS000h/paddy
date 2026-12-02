// 村志的改前改后比较（#76），`node tools/village-sim.mjs --against 底.json --focus …` 打出来的就是这张表。
// 项一多，总有几项碰巧过线，所以 ★ 只打在子 Issue 事先写下的几项上，一起做 Holm 校正。
// 每局 0/1 的项用精确检验；其余整局重抽种子求区间、置换求 p：少见的事一边常是全 0，
// 这时重抽算的 p 偏小，置换不会。镜像的两边（借进＝借出这种）只取一边。
import { measures, MIRRORS, pct } from './village-stats.mjs';
import {
  wilson,
  newcombe,
  pairedNewcombe,
  connor,
  mcnemar,
  fisher,
  holm,
  zeroUpper,
  oneLower,
} from './stats-math.mjs';
const hidden = new Set(Object.values(MIRRORS).map(([other]) => other));
const visible = m => !hidden.has(m.key.split('.')[1]);

export function expandFocus(input, meta) {
  const keys = measures({ meta, rows: [], seasons: [] })
    .filter(visible)
    .map(m => m.key);
  const names = [...new Set(keys.map(key => key.replace(/^\d+\./, '')))];
  const lastSeason = Math.ceil(meta.days / meta.seasonDays) - 1;
  const focus = new Set();
  for (const part of input.split(',')) {
    const name = part.trim();
    const matches = keys.filter(key => key === name || key.replace(/^\d+\./, '') === name);
    if (!matches.length)
      throw new Error(
        `未知关注项「${name}」。可用：${names.join(', ')}；季项可加季号 0–${lastSeason}。`,
      );
    for (const key of matches) focus.add(key);
  }
  return [...focus];
}

function binaryResult(xs, ys, paired) {
  const n = xs.length,
    m = ys.length,
    x = xs.reduce((a, b) => a + b, 0),
    y = ys.reduce((a, b) => a + b, 0);
  const result = {
    before: x / n,
    after: y / m,
    diff: y / m - x / n,
    left: wilson(x, n),
    right: wilson(y, m),
  };
  if (!paired) {
    const [lo, hi] = newcombe(x, n, y, m);
    return { ...result, lo, hi, p: fisher(x, n, y, m) };
  }
  let a = 0;
  for (let i = 0; i < n; i++) a += xs[i] * ys[i];
  const b = x - a,
    c = y - a,
    e = n - a - b - c,
    q = (b + c) / n;
  const [lo, hi] = pairedNewcombe(a, b, c, e);
  return { ...result, lo, hi, p: mcnemar(b, c), b, c, q, pairs: connor(q) };
}
/** 按名字定的随机（FNV-1a 落种，mulberry32 往下抽），供重抽和置换分别落种。 */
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

// 每回只生成一组种子下标，所有季、所有人和比值的每一列一起用。
function drawPlan(n, m, paired, rounds) {
  const boot = randomFor('village-bootstrap'),
    perm = randomFor('village-permutation');
  const left = new Int32Array(n * rounds);
  const right = paired ? left : new Int32Array(m * rounds);
  const swap = new Int32Array(n * rounds);
  const pool = Int32Array.from({ length: n + m }, (_, i) => i);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) {
      const k = r * n + i;
      left[k] = Math.floor(boot() * n);
      if (paired) swap[k] = perm() < 0.5 ? 1 : -1;
      else {
        const j = i + Math.floor(perm() * (n + m - i));
        [pool[i], pool[j]] = [pool[j], pool[i]];
        swap[k] = pool[i];
      }
    }
    if (!paired) for (let i = 0; i < m; i++) right[r * m + i] = Math.floor(boot() * m);
  }
  return { left, right, swap, paired, rounds };
}

const totalOf = v => v.reduce((a, b) => a + b, 0);

function totalsFor(xs, ys, plan) {
  const { rounds, paired, left, right, swap } = plan,
    n = xs.length,
    m = ys.length;
  const old = totalOf(xs),
    now = totalOf(ys),
    both = old + now;
  const delta = paired ? ys.map((y, i) => y - xs[i]) : null;
  const pooled = paired ? null : Float64Array.from([...xs, ...ys]);
  const draws = Array.from({ length: 4 }, () => new Float64Array(rounds));
  const [bootX, bootY, permX, permY] = draws;
  for (let r = 0; r < rounds; r++) {
    let a = 0,
      b = 0,
      t = 0;
    const start = r * n;
    if (paired) {
      for (let k = start; k < start + n; k++) {
        const i = left[k];
        a += xs[i];
        b += ys[i];
        t += delta[k - start] * swap[k];
      }
      // 对调保留两组合计；带符号的配对差给出两组之差。
      permX[r] = (both - t) / 2;
      permY[r] = (both + t) / 2;
    } else {
      for (let k = start; k < start + n; k++) {
        a += xs[left[k]];
        t += pooled[swap[k]];
      }
      for (let k = r * m; k < (r + 1) * m; k++) b += ys[right[k]];
      permX[r] = t;
      permY[r] = both - t;
    }
    bootX[r] = a;
    bootY[r] = b;
  }
  return { old, now, draws };
}

function numberResult(xs, ys, measure, plan) {
  const n = xs.length,
    m = ys.length,
    ratio = measure.kind === 'ratio';
  const width = ratio ? xs[0].length : 1;
  const cols = Array.from({ length: width }, (_, j) =>
    totalsFor(
      Float64Array.from(xs, v => (ratio ? v[j] : v)),
      Float64Array.from(ys, v => (ratio ? v[j] : v)),
      plan,
    ),
  );
  function estimate(v, size) {
    if (!ratio) return v[0] / size;
    const den = measure.top ? v[0] + v[1] + v[2] : v[1];
    return den ? (measure.top ? Math.max(...v) : v[0]) / den : null;
  }
  const before = estimate(
      cols.map(c => c.old),
      n,
    ),
    after = estimate(
      cols.map(c => c.now),
      m,
    );
  const diff = before === null || after === null ? null : after - before;
  const values = new Float64Array(plan.rounds),
    tmp = new Float64Array(width);
  let used = 0,
    hits = 0,
    skipPerm = 0;
  function sampled(side, r, size) {
    for (let j = 0; j < width; j++) tmp[j] = cols[j].draws[side][r];
    return estimate(tmp, size);
  }
  for (let r = 0; r < plan.rounds; r++) {
    const a = sampled(0, r, n),
      b = sampled(1, r, m),
      x = sampled(2, r, n),
      y = sampled(3, r, m);
    if (a !== null && b !== null)
      values[used++] =
        !ratio && plan.paired ? (cols[0].draws[1][r] - cols[0].draws[0][r]) / n : b - a;
    if (x === null || y === null) skipPerm++;
    else if (Math.abs(y - x) >= Math.abs(diff) - 1e-12) hits++;
  }
  const sorted = values.subarray(0, used).sort();
  const bound = p => (diff === null || !used ? null : sorted[Math.floor(used * p)]);
  const p = diff === null || diff === 0 ? 1 : (hits + 1) / (plan.rounds - skipPerm + 1);
  return {
    before,
    after,
    diff,
    lo: bound(0.025),
    hi: bound(0.975),
    p,
    skipBoot: plan.rounds - used,
    skipPerm,
  };
}

function seedOrder(map) {
  return [...map.keys()].sort((a, b) => a - b);
}
function matched(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function contrast(a, b, { rounds = 10000 } = {}) {
  const left = seedOrder(a),
    right = seedOrder(b),
    paired = matched(left, right);
  return {
    paired,
    ...numberResult(
      left.map(s => a.get(s)),
      right.map(s => b.get(s)),
      {},
      drawPlan(left.length, right.length, paired, rounds),
    ),
  };
}
export function compare(before, after, { rounds = 10000, focus = [] } = {}) {
  const old = new Map(measures(before).map(m => [m.key, m]));
  const current = measures(after);
  const left = seedOrder(old.get('dark').values),
    right = seedOrder(current.find(m => m.key === 'dark').values);
  const paired = matched(left, right),
    plan = drawPlan(left.length, right.length, paired, rounds);
  const mirrorCounts = {};
  for (const side of [old, new Map(current.map(m => [m.key, m]))]) {
    for (const m of side.values()) {
      if (!m.mirror) continue;
      const other = side.get(`${m.season}.${m.mirror}`).values;
      for (const [seed, v] of m.values)
        if (v !== other.get(seed))
          mirrorCounts[m.compareLabel] = (mirrorCounts[m.compareLabel] || 0) + 1;
    }
  }
  const items = current
    .filter(m => visible(m) && old.has(m.key))
    .map(({ values, ...m }) => {
      const xs = left.map(s => old.get(m.key).values.get(s)),
        ys = right.map(s => values.get(s));
      const result =
        m.kind === 'binary' ? binaryResult(xs, ys, paired) : numberResult(xs, ys, m, plan);
      return {
        ...m,
        ...result,
        zeros: [xs.every(v => v === 0), ys.every(v => v === 0)],
        flagged: false,
      };
    });
  const lookup = new Map(items.map(m => [m.key, m]));
  const first = focus.map(key => lookup.get(key));
  const adjusted = holm(first.map(m => m.p));
  first.forEach((m, i) => {
    m.adjusted = adjusted[i];
    m.flagged = adjusted[i] < 0.05;
  });
  return {
    paired,
    rounds,
    focus,
    items: [...first, ...items.filter(m => !focus.includes(m.key))],
    sizes: [left.length, right.length],
    mirrorCounts,
  };
}

/** 先约定的项放在一起，余项按季读，末尾报告分母和镜像核对结果。 */
export function formatCompare(
  { paired, rounds, items, focus, sizes, mirrorCounts },
  name = '改前',
) {
  const lines = [
    `和 ${name} 比：${paired ? '按种子配对' : '不配对'}（改前 ${sizes[0]} 局，改后 ${sizes[1]} 局）`,
    `0/1：两边 Wilson 95% 区间；差用 Newcombe；p 用${paired ? '精确 McNemar' : '双侧 Fisher 精确检验'}。`,
    `每局一个数：整局重抽 ${rounds} 回求区间，置换 ${rounds} 回求 p；比值按抽到的局合计后再算。`,
    '一边全是 0 时重抽区间可能偏窄，判断看 p。比例的差和区间以百分点计。',
    focus.length
      ? `先说好的 ${focus.length} 项（Holm）：${focus.join(', ')}`
      : '没说好看哪几项，这回不打 ★（m = 0）',
    '项 | 改前 → 改后 | 差 [95% 区间] | p | Holm（仅先说好的项）',
  ];
  const tails = [];
  let group = '',
    zero = 0,
    M = 0,
    K = 0;
  for (const x of items) {
    const focused = x.adjusted !== undefined;
    if (x.skipBoot || x.skipPerm)
      tails.push(`${x.key} 分母为 0：重抽跳过 ${x.skipBoot} 回，置换跳过 ${x.skipPerm} 回。`);
    if (!focused && x.before === 0 && x.after === 0) {
      zero++;
      continue;
    }
    const head = focused ? '先说好的项' : x.season === null ? '整局' : `第 ${x.season + 1} 季`;
    if (head !== group) lines.push((group = head));
    if (!focused) {
      M++;
      if (x.p < 0.05) K++;
    }
    const val = (v, change = false) => {
      if (v === null) return '—';
      if (!x.share) return v.toFixed(x.digits);
      return change ? (v * 100).toFixed(2) : pct(v, 2);
    };
    const parts = [
      `${x.flagged ? '★ ' : ''}${x.key} ${x.compareLabel || x.label}`,
      `${val(x.before)} → ${val(x.after)}`,
      `${val(x.diff, true)} [${val(x.lo, true)}, ${val(x.hi, true)}]`,
      `p=${x.p.toPrecision(5)}`,
    ];
    if (focused) parts.push(`Holm=${x.adjusted.toPrecision(5)}`);
    if (x.kind === 'binary') {
      const interval = w => '[' + w.map(v => pct(v, 2)).join(', ') + ']';
      parts.push(`Wilson ${interval(x.left)} → ${interval(x.right)}`);
      if (paired)
        parts.push(`无→有/有→无 ${x.c} 对 ${x.b}，q=${pct(x.q, 1)}，±5 点需 ${x.pairs ?? '—'} 对`);
    }
    [x.before, x.after].forEach((v, i) => {
      const side = i ? '改后' : '改前',
        n = sizes[i];
      if (x.zeros[i]) parts.push(`${side}有这件事的局 0/${n}，上限 ${pct(zeroUpper(n), 2)}`);
      if (x.kind === 'binary' && v === 1) parts.push(`${side}全有，下限 ${pct(oneLower(n), 2)}`);
    });

    lines.push(parts.join(' | '));
  }
  lines.push(
    `其余 ${M} 项就算都没变，平均也有约 ${(M * 0.05).toFixed(1)} 项（${M} × 5%）碰巧 p < 0.05，` +
      `每回有多有少；实际 ${K} 项。`,
    `两边都是 0 的 ${zero} 项没列。`,
  );
  for (const [label, n] of Object.entries(mirrorCounts))
    lines.push(`镜像不符：${label}，两份合计 ${n} 季不相等。`);
  return [...lines, ...tails];
}
