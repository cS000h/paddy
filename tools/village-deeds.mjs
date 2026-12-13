import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [before, after] = process.argv.slice(2);
if (!before || !after) throw Error('用法：node tools/village-deeds.mjs 改前仓库 改后仓库');

const seeds = 200;
const days = 42;
const actions = ['chat', 'treat', 'withdraw', 'relief', 'take', 'gossip', 'lend'];
const bands = ['≤−30', '−29…−15', '−14…14', '15…29', '≥30'];
const bandOf = n => (n <= -30 ? 0 : n <= -15 ? 1 : n < 15 ? 2 : n < 30 ? 3 : 4);

async function measure(repo) {
  const { runSeed } = await import(pathToFileURL(resolve(repo, 'tools/village-sim.mjs')).href);
  const results = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const deeds = Object.fromEntries(actions.map(id => [id, 0]));
    let visitors = 0;
    const opinions = bands.map(() => 0);
    const { seasons } = runSeed(seed, days, {
      own: 'calm',
      observe(fact, day) {
        if (day > days || fact?.type !== 'deed.done') return;
        const { id, who } = fact.data;
        deeds[id]++;
        if (who.startsWith('v_')) visitors++;
      },
    });
    for (const season of seasons) for (const n of season.opinions) opinions[bandOf(n)]++;
    results.push({ deeds, visitors, opinions });
  }
  return results;
}

const [base, current] = await Promise.all([measure(before), measure(after)]);
const row = read => {
  const sum = results => results.reduce((n, result) => n + read(result), 0);
  const [a, b] = [sum(base), sum(current)];
  const changed = current.filter((result, i) => read(result) !== read(base[i])).length;
  return { 改前: a, 改后: b, 差值: b - a, 变化种子数: changed };
};
console.log(`种子 1–${seeds}，每局 ${days} 天`);
console.table(
  Object.fromEntries([
    ...actions.map(id => [id, row(x => x.deeds[id])]),
    ['过客做事', row(x => x.visitors)],
    ...bands.map((label, i) => [label, row(x => x.opinions[i])]),
  ]),
);
