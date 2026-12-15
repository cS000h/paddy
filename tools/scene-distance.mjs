import { shuffled } from './voice-eval.mjs';

// 用多重集保留重复词的频次。只取可读句子，忽略编号、属性、前情说明。
function grams(text) {
  const chars = Array.from(text.replace(/[^\p{L}]/gu, ''));
  const counts = new Map();
  for (let i = 0; i < chars.length - 1; i++) {
    const word = chars[i] + chars[i + 1];
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return { counts, n: Math.max(0, chars.length - 1), single: chars.join('') };
}
export function distance(left, right) {
  const a = grams(left),
    b = grams(right);
  if (!a.n && !b.n) return Number(a.single !== b.single);
  let overlap = 0;
  for (const [word, n] of a.counts) overlap += Math.min(n, b.counts.get(word) ?? 0);
  return 1 - (2 * overlap) / (a.n + b.n);
}
function words(s) {
  return [
    ...(s.say ?? []),
    s.bsay,
    ...(s.story ?? []),
    ...s.opts.flatMap(o => [
      o.label,
      o.reply,
      o.story,
      o.check?.ok.reply,
      o.check?.ok.story,
      o.check?.bad.reply,
      o.check?.bad.story,
    ]),
  ]
    .filter(Boolean)
    .join('')
    .replace(/\{[ab]\}/g, '');
}
export const mean = xs => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : null);
export function compare(trials) {
  const entries = trials.flatMap(t =>
    t.paths.flatMap((p, i) =>
      p.second.errors.length ? [] : [{ no: t.no, index: i + 1, text: words(p.second.scene) }],
    ),
  );
  const cross = [];
  for (const t of trials) t.pairs = [];
  for (const [i, a] of entries.entries())
    for (const b of entries.slice(i + 1)) {
      if (a.no === b.no)
        trials
          .find(t => t.no === a.no)
          .pairs.push({ a: a.index, b: b.index, value: distance(a.text, b.text) });
      else cross.push([a, b]);
    }
  // 每篇同样多的参照对，按篇平均，避免选项多的开头占更大权重。
  const pool = shuffled(cross, 24371);
  for (const t of trials) {
    t.reference = pool.splice(0, t.pairs.length).map(([a, b]) => ({
      a: a.no + '-' + a.index,
      b: b.no + '-' + b.index,
      value: distance(a.text, b.text),
    }));
    t.within = mean(t.pairs.map(x => x.value));
    t.between = mean(t.reference.map(x => x.value));
  }
  const avg = k => mean(trials.map(t => t[k]).filter(v => v !== null));
  return { within: avg('within'), between: avg('between') };
}
