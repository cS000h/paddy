import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { compare } from './scene-distance.mjs';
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
function card(p) {
  const events = p.heard
    .filter(e => e.act !== 'chat' && !e.line.includes('闲聊'))
    .slice(0, 4)
    .sort((a, b) => a.day - b.day)
    .map(e => e.line.replace(/。?$/, '。'));
  const wishes = p.hopes.filter(h => h.stage !== '尚未起念' && p.people.some(x => x.id === h.who));
  const priority = h =>
    Number(!['已如愿', '没能如愿'].includes(h.stage)) * 2 +
    Number(events.some(e => e.includes(PEOPLE[h.who].name)));
  const lines = wishes
    .sort((a, b) => priority(b) - priority(a))
    .slice(0, 2)
    .map(h => {
      const who = PEOPLE[h.who].name;
      if (h.stage === '已如愿') return who + '盼着' + h.want + '，如今已经如愿了。';
      if (h.stage === '没能如愿') return who + '原想' + h.want + '，这回没能如愿。';
      return who + '想' + h.want + '（' + h.stage + '）。';
    });
  return [
    p.season +
      '季，' +
      p.term +
      '。今天' +
      p.weather.today +
      '，明天预报' +
      p.weather.tomorrow +
      '。' +
      (p.market.fair ? '今天赶集。' : '今天不赶集。'),
    '在村的有' + p.people.map(x => x.name).join('、') + '。',
    events.slice(0, 2).join(''),
    events.slice(2).join(''),
    ...lines,
  ]
    .filter(Boolean)
    .join('  \n');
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
function prose(s, detailed = false, outcome) {
  const name = id => (id === 'all' ? '全村人' : (PEOPLE[resolve(s, id)]?.name ?? '旁人'));
  function effect(o) {
    if (!detailed) {
      const memory = o.like?.[0];
      const reason =
        memory &&
        WHY[memory[1]].label.replaceAll(
          '他',
          memory[0] === 'all'
            ? '大伙儿'
            : ['gui', 'yun', 'qiao'].includes(resolve(s, memory[0]))
              ? '她'
              : '他',
        );
      const note =
        memory && name(memory[0]) + '记着' + (reason.includes('你') ? '' : '你') + reason;
      const consequence = [
        o.coins && (o.coins < 0 ? '花了' : '得了') + Math.abs(o.coins) + '文',
        ...Object.entries(o.cost ?? {}).map(([id, n]) => '用掉' + n + '份' + ITEMS[id].name),
        o.gain && '得了' + o.gain[1] + '份' + ITEMS[o.gain[0]].name,
        note ||
          (o.hope && name('a') + (o.hope > 0 ? '离心愿又近了一步' : '的心愿又耽搁了')) ||
          (o.seen && name(o.seen[0]) + '看在了眼里') ||
          (o.mood && (o.mood > 0 ? '心里舒坦了些' : '心里有些闷')) ||
          (o.energy && '你出了把力气') ||
          (o.news && '你听到一桩新鲜事'),
      ]
        .filter(Boolean)
        .join('，');
      return [o.reply, o.story, consequence && consequence + '。'].filter(Boolean).join(' ');
    }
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
  if (outcome) lines.splice(0, lines.length, effect(outcome));
  for (const o of outcome ? [] : s.opts) {
    const c = o.check;
    if (!detailed) {
      const result = c
        ? '成了：' + effect({ ...o, ...c.ok }) + '  \n  没成：' + effect({ ...o, ...c.bad })
        : effect(o);
      lines.push('- **' + o.label + '**　' + result);
      continue;
    }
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
  if (detailed && s.echo) lines.push('隔天，' + name(s.echo[0]) + '说' + s.echo[1]);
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
const pct = v => (v === null ? '样本不足' : (v * 100).toFixed(1) + '%');
function pairs(rows) {
  return rows.map(x => x.a + ' 与 ' + x.b + ' 相差 ' + pct(x.value)).join('，') || '样本不足';
}
function render(items) {
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const hash = createHash('sha256').update(payload).digest('hex');
  const file = name => readFileSync(new URL(name, import.meta.url), 'utf8');
  return file('scene-play.html')
    .replace('/*PLAY_SCRIPT*/', () => file('scene-play.js'))
    .replace('PLAY_DATA', () => '{"hash":"' + hash + '","items":' + payload + '}');
}
export function report(trials, model, requests, picking) {
  const base = trials.filter(t => !t.id);
  const order = shuffled(trials, 940);
  order.forEach((t, i) => (t.no = String(i + 1).padStart(2, '0')));
  const difference = compare(order);
  const stats = {
    第一幕: metrics(base.map(t => t.first)),
    第二幕: metrics(base.flatMap(t => t.paths.map(p => p.second))),
    对照续写: metrics(trials.filter(t => t.id).flatMap(t => t.paths.map(p => p.second))),
  };
  const key = [
    '# 核对答案',
    model + '，共 ' + requests + ' 个生成任务。手写对照只有开头两题用于来源比较。',
    budget,
    picking,
    ...Object.entries(stats).map(
      ([k, m]) =>
        k +
        '　' +
        Object.entries(m)
          .map(([a, b]) => a + ' ' + b)
          .join('，'),
    ),
    '## 续篇字面差异',
    '| 同一开头下各选项 | 不同开头随机配对 |\n|---|---|\n|' +
      pct(difference.within) +
      '|' +
      pct(difference.between) +
      '|',
    '去除标点、数字和空白，按对白、旁白、选项文字和回复的相邻字对计算 1 − Dice。重复字对按较小次数计交集。0% 相同，100% 无共同字对。只计通过的续篇，同篇两两比较后按篇等权平均。跨篇候选对以种子 24371 打乱，不放回抽取同样数量作参照，按相同分组求均值。样本不足不计。',
  ];
  const cards = shuffled(base, 243);
  const ids = new Map(cards.map((t, i) => [t.row, '村况' + (i + 1)]));
  const items = [];
  for (const t of order) {
    const other = base[t.i ^ 1].row;
    const b = facts(other.pack);
    t.hits = facts(t.row.pack).filter(
      f => !b.includes(f) && JSON.stringify(t.first.scene ?? '').includes(f),
    );
    t.card = ids.get(t.row);
    const { seed, pack } = t.row;
    key.push(
      '## ' +
        t.no +
        '　' +
        (t.id ? '手写 ' + t.id : model + ' · ' + pack.lead.name + ' · ' + pack.lead.topic) +
        '　' +
        t.card +
        '（种子' +
        seed +
        '，第' +
        pack.day +
        '天）',
      '独有事实逐字命中 ' + t.hits.length + ' 条。' + t.hits.join('、'),
      '第一幕 ' + (t.first.errors.join('；') || '通过'),
    );
    if (t.first.errors.length) continue;
    const s = t.first.scene;
    key.push(
      prose(s, true),
      '同篇平均 ' + pct(t.within) + '。' + pairs(t.pairs),
      '跨篇参照 ' + pct(t.between) + '。' + pairs(t.reference),
      '中途第' + t.input.event.day + '天，' + t.input.event.line,
      '第' +
        t.input.day +
        '天，' +
        t.input.actors.map(p => p.name + (p.present ? '在村' : '已离村')).join('、') +
        '。' +
        t.input.hopes.map(h => PEOPLE[h.who].name + '的盼头' + h.stage).join('，'),
    );
    const options = t.paths.map(({ chosen: c, second }, i) => {
      key.push(
        '### ' + (i + 1) + '　' + c.option.label,
        c.result +
          (c.chance ? '（掷出' + c.dice.toFixed(2) + '，成功线低于' + c.chance + '）' : ''),
        '第二幕 ' + model + ' ' + (second.errors.join('；') || '通过'),
        second.errors.length ? '' : prose(second.scene, true),
      );
      return {
        label: c.option.label,
        result: [c.chance && c.result, c.near, prose(s, false, c.outcome)]
          .filter(Boolean)
          .join('　'),
        next: second.errors.length ? null : prose(second.scene),
      };
    });
    items.push({
      no: t.no,
      intro: prose({ ...s, opts: [] }),
      event: t.input.event.line,
      options,
      cards: [t.row, other]
        .map(r => ({ id: ids.get(r), lines: card(r.pack).split('  \n') }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    });
  }
  key.push(
    '# 原村况',
    ...cards.flatMap(t => ['## ' + ids.get(t.row), village(t.row.pack)]),
    '## 缺的原语',
    '|编号|桥段|缺什么|无人接时如何了结|站位怎么避让|\n|---|---|---|---|---|\n| | | | | |',
  );
  return {
    reader: render(items),
    key: key.filter(Boolean).join('\n\n') + '\n',
    data: { model, requests, metrics: stats, difference, picking, budget, trials: order },
  };
}
