import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const fields = [
  'durationSec',
  'day',
  'cooked',
  'newDishes',
  'feast',
  'chronicle',
  'afterHint',
  'newAfterHint',
];
const valid = (summary, key) =>
  key === 'feast'
    ? typeof summary[key] === 'boolean'
    : Number.isSafeInteger(summary[key]) && summary[key] >= 0;
const median = a => {
  const sorted = [...a].sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  return !sorted.length
    ? 0
    : sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
};
const share = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : '—');
export async function summarizeFolder(folder) {
  const rows = [];
  const files = (await readdir(folder, { withFileTypes: true })).filter(
    x => x.isFile() && x.name.endsWith('.json'),
  );
  for (const file of files) {
    try {
      const { summary, events } = JSON.parse(await readFile(path.join(folder, file.name), 'utf8'));
      if (summary && Array.isArray(events) && fields.every(key => valid(summary, key)))
        rows.push({ file: file.name, ...summary });
    } catch {}
  }
  const lines = ['文件\t分钟\t到第几天\t做了几锅\t头一回\t赴宴\t翻村志\t念头后新菜率'];
  for (const r of rows)
    lines.push(
      [
        r.file,
        (r.durationSec / 60).toFixed(2),
        r.day,
        r.cooked,
        r.newDishes,
        r.feast ? '是' : '否',
        r.chronicle,
        share(r.newAfterHint, r.afterHint),
      ].join('\t'),
    );
  if (rows.length) {
    const n = key => median(rows.map(r => Number(r[key])));
    const ratios = rows.filter(r => r.afterHint).map(r => r.newAfterHint / r.afterHint);
    lines.push(
      [
        '中位数',
        (n('durationSec') / 60).toFixed(2),
        n('day'),
        n('cooked'),
        n('newDishes'),
        n('feast'),
        n('chronicle'),
        ratios.length ? share(median(ratios), 1) : '—',
      ].join('\t'),
    );
  }
  return { rows, table: lines.join('\n') };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) {
    console.error('用法：node tools/playlog-sum.mjs <导出文件夹>');
    process.exitCode = 2;
  } else {
    const { rows, table } = await summarizeFolder(process.argv[2]);
    console.log(table);
    if (!rows.length) process.exitCode = 1;
  }
}
