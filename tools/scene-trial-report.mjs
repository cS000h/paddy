import { shuffled } from './voice-eval.mjs';
import { budget, resolve } from './scene-trial-check.mjs';
import { FEASTS } from '../src/content/almanac.js';
import { PEOPLE } from '../src/content/people.js';
import { ITEMS } from '../src/content/items.js';
import { ATTRS, TEMPERS, TAGS } from '../src/content/traits.js';
import { WHY } from '../src/content/opinion.js';
import { PLACE_WORDS } from '../src/content/deeds.js';

function facts(p) {
  return [
    ...new Set(
      [
        p.term,
        p.festival,
        ...p.heard.map(e => e.line),
        ...p.people.filter(x => x.title).map(x => x.name),
        ...p.hopes.filter(h => h.stage !== '尚未起念').map(h => h.want),
        ...p.hopes.map(h => PEOPLE[h.who].name + h.stage),
        ...p.households.map(h => h.name + h.fortune),
        ...p.recipes,
        ...p.market.wares.map(x => x.name + x.price),
        '预报' + p.weather.tomorrow,
        '今天' + p.weather.today,
      ].filter(Boolean),
    ),
  ];
}
function village(p) {
  return [
    p.season +
      '季，' +
      p.term +
      '，' +
      p.year +
      '。今天' +
      p.weather.today +
      '，明天预报' +
      p.weather.tomorrow +
      '。',
    p.people.map(x => x.name + '（' + (x.title ?? x.mood) + '）').join('、') + '。',
    ...p.heard.map(x => x.line.replace(/。?$/, '。')),
    ...p.hopes
      .filter(h => h.stage !== '尚未起念')
      .map(h => PEOPLE[h.who].name + '的盼头是' + h.want + '，' + h.stage + '。'),
    p.households.map(h => h.name + h.fortune).join('，') + '。',
    '时令菜可做' + p.recipes.join('、') + '。',
    (p.market.fair ? '今天赶集。' : '今天不开集。') +
      p.market.wares.map(x => x.name + x.price).join('，') +
      '。',
  ].join('\n\n');
}
const signed = n => (n > 0 ? '增加' + n : '减少' + Math.abs(n));
function prose(s) {
  const name = id => (id === 'all' ? '全村人' : (PEOPLE[resolve(s, id)]?.name ?? '旁人'));
  function effect(o) {
    return [
      o.reply,
      o.story,
      o.energy && '搭把手出力',
      ...Object.entries(o.cost ?? {}).map(([k, v]) => '用掉' + v + '份' + ITEMS[k].name),
      o.gain && '得' + o.gain[1] + '份' + ITEMS[o.gain[0]].name,
      o.coins && '铜钱' + signed(o.coins) + '文',
      o.mood && '心情' + signed(o.mood),
      o.hope && name('a') + '的盼头' + signed(o.hope),
      ...(o.like ?? []).map(
        ([k, r]) => name(k) + '记下「' + WHY[r].label + '」，好感' + signed(WHY[r].n),
      ),
      o.seen && name(o.seen[0]) + '看在眼里，心想' + o.seen[1],
      o.news && '顺带听到新鲜事',
      o.gossip && s.gossip?.[0],
      o.temper && '更显' + TEMPERS[o.temper].name,
      ...(o.tags ?? []).map(k => TAGS[k]),
    ]
      .filter(Boolean)
      .join('，')
      .replaceAll('。，', '。')
      .replaceAll('”，', '” ');
  }
  const place = s.place ?? FEASTS[s.feast]?.place;
  const lines = [
    name('a') + (place ? '在' + PLACE_WORDS[place] : '在村里') + '。',
    ...(s.story ?? []),
    s.bsay && name('b') + '插话道' + s.bsay,
    ...(s.say ?? []).map(line => name('a') + '说' + line),
  ];
  for (const o of s.opts) {
    const c = o.check;
    lines.push(
      '- **' +
        o.label +
        '**　' +
        (c
          ? '看' +
            ATTRS[c.attr] +
            '。成了，' +
            effect({ ...o, ...c.ok }) +
            '。没成，' +
            effect({ ...o, ...c.bad }) +
            '。差一点时，' +
            c.near
          : effect(o)),
    );
  }
  if (s.echo) lines.push('隔天，' + name(s.echo[0]) + '说' + s.echo[1]);
  return lines
    .filter(Boolean)
    .join('\n\n')
    .replaceAll('{a}', name('a'))
    .replaceAll('{b}', name('b'))
    .replaceAll('{by}', '乡邻');
}
function metrics(items) {
  const errors = items.map(x => x.errors);
  const count = kind => errors.filter(es => es.some(e => e.startsWith(kind + '：'))).length;
  const n = items.length;
  const rate = x => (n ? x + '/' + n + '（' + Math.round((x / n) * 100) + '%）' : '无样本');
  return {
    尝试: n,
    通过: rate(errors.filter(es => !es.length).length),
    字段通过: rate(errors.filter(es => !es.some(e => /^(请求|字段|人名)：/.test(e))).length),
    预算通过: rate(errors.filter(es => !es.some(e => /^(请求|字段|预算)：/.test(e))).length),
    人名越界: rate(count('人名')),
    禁题命中: rate(count('题材')),
    请求失败: count('请求'),
  };
}
export function report(trials, model, selection, picking) {
  const base = trials.filter(t => !t.id);
  const stats = {
    第一幕: metrics(base.map(t => t.first)),
    第二幕: metrics(base.flatMap(t => (t.second ? [t.second] : []))),
    对照续写: metrics(
      trials
        .filter(t => t.id)
        .map(t => t.second)
        .filter(Boolean),
    ),
  };
  const reader = [
    '# 村里的两幕事',
    '两位读者各留一份。先读村况，按编号独立打分。每项一到五分。先猜来处再看续篇。',
  ];
  const key = [
    '# 核对答案',
    model,
    budget,
    selection,
    picking,
    ...Object.entries(stats).map(
      ([k, m]) =>
        k +
        '　' +
        Object.entries(m)
          .map(([a, b]) => a + ' ' + b)
          .join('，'),
    ),
  ];
  const cards = shuffled(base, 243);
  const ids = new Map(cards.map((t, i) => [t.row, '村况' + (i + 1)]));
  cards.forEach(t => reader.push('## ' + ids.get(t.row), village(t.row.pack)));
  const later = [];
  const order = shuffled(trials, 940);
  for (const [i, t] of order.entries()) {
    const no = String(i + 1).padStart(2, '0');
    const other = base[t.i ^ 1].row;
    const b = facts(other.pack);
    const hits = facts(t.row.pack).filter(
      f => !b.includes(f) && JSON.stringify(t.first.scene ?? '').includes(f),
    );
    const pair = [ids.get(t.row), ids.get(other)].sort().join(' 或 ');
    Object.assign(t, { no, hits, pair, card: ids.get(t.row) });
    const errors = [...t.first.errors, ...(t.second?.errors ?? [])];
    const c = t.input?.chosen;
    key.push(
      '## ' +
        no +
        '　' +
        (t.id ? '手写 ' + t.id : model) +
        '　' +
        t.card +
        '（种子' +
        t.row.seed +
        '，第' +
        t.row.pack.day +
        '天）',
      '独有事实逐字命中 ' + hits.length + ' 条。' + hits.join('、'),
      '第一幕 ' + (t.first.errors.join('；') || '通过'),
      '第二幕 ' + (t.second ? model + ' ' + (t.second.errors.join('；') || '通过') : '跳过'),
    );
    if (c)
      key.push(
        '各项得分 ' +
          c.scores.join('、') +
          '，选「' +
          c.option.label +
          '」，' +
          c.result +
          (c.chance ? '（掷出' + c.dice.toFixed(2) + '，成功线低于' + c.chance + '）' : '') +
          '。中途发生了' +
          t.input.event.line,
      );
    if (t.input)
      key.push(
        '第' +
          t.input.day +
          '天，' +
          t.input.actors.map(p => p.name + (p.present ? '在村' : '已离村')).join('、') +
          '。' +
          t.input.hopes.map(h => PEOPLE[h.who].name + '的盼头' + h.stage).join('，'),
      );
    if (t.first.errors.length) continue;
    const score = '想接 __　想看后续 __　像这个村子 __　意外感 __（各 1–5）　这一幕出自哪份村况 __';
    reader.push('## ' + no + '　' + pair, prose(t.first.scene), score);
    if (!errors.length)
      later.push(
        '## ' + no + '　第三天',
        '先前选了「' +
          c.option.label +
          '」，' +
          c.result +
          '。' +
          (c.near ?? '') +
          t.input.event.line.replace(/。?$/, '。'),
        prose(t.second.scene),
        score,
      );
  }
  reader.push(
    '# 三天以后',
    ...later,
    '## 缺的原语（现有字段表达不了的事）',
    '|编号|想写的桥段|缺什么|没人接时如何了结|站位怎么避让|\n|---|---|---|---|---|\n| | | | | |',
  );
  key.push('# 原村况', ...cards.flatMap(t => ['## ' + ids.get(t.row), village(t.row.pack)]));
  return {
    reader: reader.join('\n\n') + '\n',
    key: key.join('\n\n') + '\n',
    data: { model, metrics: stats, selection, picking, budget, trials: order },
  };
}
