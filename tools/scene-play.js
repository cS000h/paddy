// 页面随评测数据一起带走，不依赖开发服务器。
const $ = id => document.getElementById(id);
const { items, hash } = JSON.parse($('data').textContent);
const saved = JSON.parse($('saved').textContent);
const key = 'dao-play-' + hash + '-' + (saved?.stamp ?? '');
const esc = x => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
let state = saved ?? { who: '', at: 0, answers: items.map(() => ({ visits: [] })) };
try {
  state = JSON.parse(localStorage.getItem(key)) ?? state;
} catch {}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    $('msg').textContent = '无法自动保存，请另存填写版。';
  }
}
const questions = [
  ['hesitate', '这几个选项让你犹豫吗？', '一眼就选', '想了一下', '真难选'],
  ['echo', '你的选择在这一幕里有回响吗？', '没有', '有一点', '很明显'],
  ['surprise', '出乎意料又说得通吗？', '平淡', '有点', '是'],
  ['worth', '在游戏里碰到这件事，你会觉得赚到了吗？', '不会', '还行', '会'],
  ['difference', '换了选项，后续差别大吗？', '差不多', '有些不同', '完全两样'],
];
const answer = () => state.answers[state.at];
const follow = v => questions.slice(1, v.previous == null ? 4 : 5);
const complete = i => {
  const v = state.answers[i].visits.at(-1);
  return v && (!items[i].options[v.index].next || follow(v).every(([k]) => v[k]));
};
function question([k, title, ...labels], obj, locked = false) {
  return (
    '<div class="q"><div class="t">' +
    title +
    '</div><div class="ch">' +
    labels
      .map(
        (label, i) =>
          '<button data-field="' +
          k +
          '" data-value="' +
          (i + 1) +
          '" aria-pressed="' +
          (obj[k] === i + 1) +
          '" class="' +
          (obj[k] === i + 1 ? 'on' : '') +
          '" ' +
          (locked ? 'disabled' : '') +
          '>' +
          label +
          '</button>',
      )
      .join('') +
    '</div></div>'
  );
}
function guess(t, a, locked) {
  function button(id, lines, cls) {
    return (
      '<button data-card="' +
      id +
      '" class="' +
      cls +
      (a.guess === id ? ' on' : '') +
      '" aria-pressed="' +
      (a.guess === id) +
      '" ' +
      (locked ? 'disabled' : '') +
      '><span class="h">' +
      id +
      '</span>' +
      lines.map(x => '<span>' + esc(x) + '</span>').join('') +
      '</button>'
    );
  }
  return (
    '<div class="q"><div class="t">照哪份村况写的？</div><div class="cards">' +
    t.cards.map(c => button(c.id, c.lines, 'card')).join('') +
    '</div>' +
    button('看不出来', [], 'unsure') +
    '</div>'
  );
}
function lines(text) {
  return text
    .split('\n\n')
    .map(
      s =>
        '<p class="nar">' +
        esc(s)
          .replace(/^- \*\*(.+?)\*\*/, '<b>$1</b>')
          .replaceAll('\n', '<br>') +
        '</p>',
    )
    .join('');
}
function draw(switching = false) {
  const i = state.at,
    t = items[i],
    a = answer(),
    v = a.visits.at(-1);
  $('bar').style.width = (100 * items.filter((_, n) => complete(n)).length) / items.length + '%';
  $('nav').innerHTML = items
    .map(
      (x, n) =>
        '<button data-page="' +
        n +
        '" class="' +
        (complete(n) ? 'done ' : '') +
        (i === n ? 'cur' : '') +
        '">' +
        x.no +
        (complete(n) ? ' ✓' : '') +
        '</button>',
    )
    .join('');
  $('prev').disabled = i === 0;
  $('next').textContent = i === items.length - 1 ? '检查进度' : '下一篇 →';
  $('msg').textContent = '';
  const remaining = t.options
    .map((o, n) =>
      a.visits.some(x => x.index === n)
        ? ''
        : '<button data-pick="' +
          n +
          '" ' +
          (!a.hesitate || !a.guess ? 'disabled' : '') +
          '>' +
          esc(o.label) +
          '</button>',
    )
    .join('');
  const pick =
    '<div class="scene" id="pick"><b>' +
    (v ? '再试另一种做法' : '你打算怎么做？') +
    '</b><div class="ch pick">' +
    remaining +
    '</div></div>';
  let html =
    '<div class="scene"><span class="tag">' +
    t.no +
    ' · 第一幕</span>' +
    lines(t.intro) +
    '<div class="opts"><h3>你可以这样做</h3>' +
    t.options.map((o, n) => '<div>' + (n + 1) + '．' + esc(o.label) + '</div>').join('') +
    '</div></div>' +
    '<div class="ask">' +
    question(questions[0], a, !!v) +
    guess(t, a, !!v) +
    '</div>';
  if (v) {
    const o = t.options[v.index];
    html +=
      '<div class="scene" id="result"><b>你选择了「' +
      esc(o.label) +
      '」</b><div class="outcome">' +
      esc(o.result) +
      '</div></div>';
    if (o.next) {
      html +=
        '<div class="scene" id="sequel"><span class="tag">三天以后</span><div class="prev">这几天，' +
        esc(t.event) +
        '</div>' +
        lines(o.next) +
        '</div><div class="ask">' +
        follow(v)
          .map(
            q =>
              (q[0] === 'difference'
                ? '<details><summary>回看上一条续篇 · ' +
                  esc(t.options[v.previous].label) +
                  '</summary>' +
                  lines(t.options[v.previous].next) +
                  '</details>'
                : '') + question(q, v),
          )
          .join('') +
        '</div>';
    } else html += '<div class="prev">这一条没有可读的续篇。可以换个选项或读下一篇。</div>';
    html +=
      '<div class="ask"><label>这次选择的备注（选填）<textarea id="note" rows="2">' +
      esc(v.note) +
      '</textarea></label></div>';
    if (remaining)
      html += switching
        ? pick
        : '<div class="ch"><button id="change" ' +
          (complete(i) ? '' : 'disabled') +
          '>换个选项再看</button></div>';
  } else html += pick;
  $('view').innerHTML = html;
  if (v)
    $('note').oninput = e => {
      v.note = e.target.value;
      save();
    };
  save();
}
function go(n) {
  state.at = n;
  $('intro').open = false;
  draw();
  scrollTo(0, 0);
}
$('nav').onclick = e => {
  if (e.target.dataset.page) go(+e.target.dataset.page);
};
$('view').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const { field, value, card, pick } = b.dataset;
  const a = answer(),
    v = a.visits.at(-1);
  if (b.id === 'change') {
    draw(true);
    $('pick').scrollIntoView();
    return;
  }
  if (card) a.guess = card;
  if (field) (v || a)[field] = +value;
  if (pick != null) {
    const previous = a.visits.findLast(x => items[state.at].options[x.index].next)?.index;
    a.visits.push({ index: +pick, previous, note: '' });
    draw();
    $('result').scrollIntoView();
    return;
  }
  const details = $('view').querySelector('details')?.open;
  draw();
  if (details) $('view').querySelector('details').open = true;
};
$('prev').onclick = () => go(state.at - 1);
$('next').onclick = () => {
  if (!complete(state.at)) {
    $('msg').textContent = '请先完成本篇的选择和评分';
    return;
  }
  if (state.at + 1 < items.length) return go(state.at + 1);
  const missing = items.findIndex((_, n) => !complete(n));
  if (missing >= 0) go(missing);
  else $('msg').textContent = '已填完，请导出评分';
};
$('who').value = state.who;
$('who').oninput = e => {
  state.who = e.target.value;
  save();
};
function dl(data, type, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = '稻-' + (state.who || '读者') + '-' + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$('exp').onclick = () => {
  const rows = [
    [
      '署名',
      '编号',
      '来自哪篇',
      '选择顺序',
      '首次或换选',
      '选了哪个选项',
      '犹豫',
      '猜测村况',
      '回响',
      '意外合理',
      '赚到',
      '后续差别',
      '备注',
    ],
  ];
  items.forEach((t, i) => {
    const a = state.answers[i];
    a.visits.forEach((v, n) =>
      rows.push([
        state.who,
        t.no,
        '第' + t.no + '篇 · 选项' + (v.index + 1),
        n + 1,
        n ? '换选' : '首次',
        t.options[v.index].label,
        n ? '' : a.hesitate,
        n ? '' : a.guess,
        v.echo,
        v.surprise,
        v.worth,
        v.difference,
        v.note,
      ]),
    );
  });
  const cell = x =>
    '"' +
    String(x ?? '')
      .replace(/^(?=\s*[=+@-])/, "'")
      .replaceAll('"', '""') +
    '"';
  dl(
    '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
    '评分.csv',
  );
};
$('keep').onclick = () => {
  const doc = document.documentElement.cloneNode(true);
  doc.querySelector('#saved').textContent = JSON.stringify({
    ...state,
    stamp: Date.now(),
  }).replaceAll('<', '\\u003c');
  dl('<!doctype html>' + doc.outerHTML, 'text/html', '填写版.html');
};
if (items.length) draw();
else {
  $('view').textContent = '本轮没有可读的开头。';
  $('next').disabled = $('prev').disabled = true;
}
