// 体验基准（bench）：同一批种子、同样的跑法，量一组「玩起来怎么样」的数，和存下的底比。
// 不是测试：不判对错，只报数、报出没出健康区间、报和底差了多少。指标清单在 BENCH.md 那张表。
//   node tools/bench.mjs                       跑全部，打印记分卡
//   node tools/bench.mjs --json 出.json        另存一份（拿 main 跑一份当底）
//   node tools/bench.mjs --against 底.json     和底逐项比，标出变了的和出界的
//   node tools/bench.mjs --only hope,active      只跑某几组（组名见 GROUPS）
//   node tools/bench.mjs --quick               盼头组跑 10 个种子，玩家组跑 2 个种子
// 固定种子和操作步数方便复测，耗时会随机器和负载波动。改了跑法要在 PR 里说。
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { measureHopes } from './village-sim.mjs';
import { createChaos } from '../tests/chaos.js';
import { SCENES } from '../src/content/scenes.js';
import { HOPE_KINDS } from '../src/content/hopes-kinds.js';

/** 盼头组按天数跑，玩家组按步数跑。改动这些参数后要重存基准。 */
const RUN = {
  hope: { seeds: 20, days: 90 },
  active: { seeds: [3, 7, 11, 19, 23], steps: 3000 },
};

const pct = (a, b) => (b ? (a / b) * 100 : 0);
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const round = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;

/** 盼头：玩家不管和每桩帮一次两组（用 village-sim 现成的跑法，走完整白天）。 */
function hopeGroup(quick) {
  const seeds = quick ? RUN.hope.seeds / 2 : RUN.hope.seeds;
  const { off, on } = measureHopes({ seeds, days: RUN.hope.days });
  const rate = g => pct(g.done, g.done + g.failed);
  const kinds = Object.entries(off.byKind);
  const ended = ([, v]) => v.done + v.failed;
  const judged = kinds.filter(k => ended(k) >= 5);
  const low = judged.length ? Math.min(...judged.map(([, v]) => pct(v.done, ended([0, v])))) : 0;
  return {
    'hope.off': round(rate(off)),
    'hope.lift': round(rate(on) - rate(off)),
    'hope.lowKind': round(low),
    'hope.highKind': round(
      judged.length ? Math.max(...judged.map(([, v]) => pct(v.done, ended([0, v])))) : 0,
    ),
    'hope.active90': round(mean(off.activeAt[90]), 2),
    'hope.rareKinds': Object.keys(HOPE_KINDS).filter(k => (off.byKind[k]?.started || 0) < seeds / 4)
      .length,
    'hope.perHead': round(off.started / seeds / 6, 2),
  };
}

/** 玩起来：乱玩的玩家（chaos，不乱填输入）几局，看玩家碰得到的字和事。 */
function activeGroup(quick) {
  const seeds = quick ? RUN.active.seeds.slice(0, 2) : RUN.active.seeds;
  const lines = [],
    sceneIds = new Set(),
    perDay = [],
    saves = [];
  let errors = 0,
    ms = 0,
    days = 0;
  for (const seed of seeds) {
    const c = createChaos(seed, { debug: false });
    const start = c.game.ask('clock').day;
    let n = 0;
    c.game.onCommit(facts => {
      const d = c.game.ask('clock').day;
      for (const f of facts) {
        if (f.type === 'scene.opened') sceneIds.add(String(f.data?.id).split(':')[0]);
        for (const k of ['line', 'say']) {
          const v = f.data?.[k];
          if (typeof v === 'string' && v.length > 3) {
            lines.push([seed, d, f.type, v]);
            n++;
          }
        }
      }
    });
    const t = Date.now();
    c.run(RUN.active.steps);
    ms += Date.now() - t;
    const span = c.game.ask('clock').day - start;
    days += span;
    perDay.push(n / Math.max(1, span));
    errors += c.errors.length;
    saves.push(JSON.stringify(c.game.save()).length / 1024);
  }
  const last = new Map();
  let repeats = 0;
  const count = new Map();
  for (const [seed, d, , v] of lines) {
    const key = seed + '|' + v;
    if (last.has(key) && d - last.get(key) <= 7) repeats++;
    last.set(key, d);
    count.set(v, (count.get(v) || 0) + 1);
  }
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]);
  // 按事实种类看句子池：出现得多、却只有一两种说法的，最容易让人腻
  const pools = new Map();
  for (const [, , type, v] of lines) {
    const p = pools.get(type) || { n: 0, set: new Set() };
    p.n++;
    p.set.add(v);
    pools.set(type, p);
  }
  const thin = [...pools.entries()]
    .map(([type, p]) => [type, p.n, p.set.size])
    .filter(([, n]) => n >= 20)
    .sort((a, b) => b[1] / b[2] - a[1] / a[2]);
  const pool = Object.keys(SCENES).length;
  return {
    'text.repeat7': round(pct(repeats, lines.length)),
    'text.distinctPer30': round((new Set(lines.map(l => l[3])).size / Math.max(1, days)) * 30),
    'text.topShare': round(pct(top[0]?.[1] || 0, lines.length)),
    'text.perDay': round(mean(perDay)),
    'scene.coverage': round(pct(sceneIds.size, pool)),
    'perf.msPerDay': round(ms / Math.max(1, days)),
    'perf.saveKB': round(mean(saves)),
    'robust.errors': errors,
    _top: top.slice(0, 10).map(([v, n]) => `${n}× ${v}`),
    _pools: thin.slice(0, 12).map(([type, n, d]) => `${type}：出现 ${n} 次，${d} 种说法`),
  };
}

export const GROUPS = { hope: hopeGroup, active: activeGroup };

/** 指标清单：名字、组、健康区间 [下, 上]（null 是不设）、哪边好。和 BENCH.md 的表一一对应。 */
export const METRICS = {
  'hope.off': ['盼头：玩家不管的成功率 %', 'hope', [45, 55], 'band'],
  'hope.lift': ['盼头：每桩帮一次多出的百分点', 'hope', [20, 30], 'band'],
  'hope.lowKind': ['盼头：成功率最低那一种 %（结束不足 5 桩的不算）', 'hope', [35, null], 'higher'],
  'hope.highKind': ['盼头：成功率最高那一种 %', 'hope', [null, 70], 'lower'],
  'hope.active90': ['盼头：第 90 天进行中的桩数', 'hope', [2, 4], 'band'],
  'hope.rareKinds': [
    '盼头：几乎起不来的种类数（起念数低于局数的四分之一）',
    'hope',
    [null, 0],
    'lower',
  ],
  'hope.perHead': ['盼头：90 天里每人起几桩', 'hope', [1.5, null], 'higher'],
  'text.repeat7': ['文字：7 天内又见到同一句的比例 %（参考）', 'active', [null, 25], 'lower'],
  'text.distinctPer30': ['文字：每 30 天见到的不同句子（参考）', 'active', [150, null], 'higher'],
  'text.topShare': ['文字：最常见那一句占的比例 %', 'active', [null, 3], 'lower'],
  'text.perDay': ['文字：每天冒出来的句子', 'active', [null, null], 'band'],
  'scene.coverage': ['局面：乱玩约两个月碰上过的局面占池子 %', 'active', [30, null], 'higher'],
  'perf.msPerDay': [
    '性能：模拟一天的毫秒数（乱玩、关写入检查）（参考）',
    'active',
    [null, 150],
    'lower',
  ],
  'perf.saveKB': ['性能：约两个月后存档估算值 KB', 'active', [null, 120], 'lower'],
  'robust.errors': ['稳健：乱玩时程序出错次数', 'active', [null, 0], 'lower'],
};

function flag(id, value) {
  const [, , [lo, hi]] = METRICS[id];
  if (lo !== null && value < lo) return '偏低';
  if (hi !== null && value > hi) return '偏高';
  return '';
}

function main(argv) {
  const opt = k => (argv.includes('--' + k) ? argv[argv.indexOf('--' + k) + 1] : null);
  const quick = argv.includes('--quick');
  const only = opt('only')?.split(',');
  const base = opt('against') ? JSON.parse(readFileSync(opt('against'), 'utf8')) : null;
  const out = { meta: { quick, run: RUN }, values: {}, notes: {} };
  for (const [g, fn] of Object.entries(GROUPS)) {
    if (only && !only.includes(g)) continue;
    const t = Date.now();
    const res = fn(quick);
    for (const [k, v] of Object.entries(res)) (k.startsWith('_') ? out.notes : out.values)[k] = v;
    out.meta[g + 'Ms'] = Date.now() - t;
  }
  const rows = Object.entries(out.values).map(([id, v]) => {
    const [name, , [lo, hi]] = METRICS[id];
    const band =
      lo === null ? (hi === null ? '只报数' : '≤' + hi) : hi === null ? '≥' + lo : lo + '–' + hi;
    const was = base?.values?.[id];
    const delta = was === undefined ? '' : round(v - was, 2);
    return `| ${id} | ${name} | ${v} | ${band} | ${flag(id, v)} | ${was ?? ''} | ${delta === 0 ? '' : delta} |`;
  });
  console.log(
    '| 编号 | 指标 | 数 | 健康区间 | 出界 | 底 | 变化 |\n|---|---|---|---|---|---|---|\n' +
      rows.join('\n'),
  );
  if (out.notes._top) console.log('\n最常重复的句子：\n' + out.notes._top.join('\n'));
  if (out.notes._pools) console.log('\n说法太少的句子池：\n' + out.notes._pools.join('\n'));
  console.log(
    '\n耗时：' +
      Object.entries(out.meta)
        .filter(([k]) => k.endsWith('Ms'))
        .map(([k, v]) => `${k} ${round(v / 1000)}s`)
        .join('，'),
  );
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out, null, 2));
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
