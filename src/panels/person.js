import { CRAFTS } from '../content/origins.js';
import { SKILLS } from '../content/growth.js';
import { PEOPLE } from '../content/people.js';
import { ORIGINS, REASONS, originTies } from '../content/settle.js';
import { ATTR_USES, OLD_TRAITS, LINE_UP_AT, LINES_OF_ORIGIN } from '../content/traits.js';
import { tierWord } from '../content/talk.js';
import { CHRONICLE_TEXT } from '../content/chronicle.js';
import { lineNotes, temperNotes } from './traits-text.js';
import { esc } from './html.js';
import { standingUrl, uiIconImg } from './icons.js';

const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const names = list => (list === null ? '未记' : list.map(x => esc(x.name)).join('、') || '无');
const portrait = look => `<img class="pixel folio-person" src="${standingUrl(look)}" alt="">`;
const stamp = label => `<strong class="folio-stamp">${label}</strong>`;
const part = p => esc(p.label) + ' ' + signed(p.delta);

// 只把自己的来源写进页面，旁人的档案连隐藏的来源节点也不留。
function sources(detail) {
  const order = ['base', 'line', 'temper', 'earned'];
  const rank = p => {
    const i = order.indexOf(p.id.split('.')[0]);
    return i < 0 ? order.length : i;
  };
  const tags = [...detail.parts]
    .sort((a, b) => rank(a) - rank(b))
    .map(p => {
      const base = p.id === 'base';
      const tone = base ? '' : p.delta > 0 ? 'gain' : 'loss';
      return `<span class="book-tag">${esc(p.label)} <b class="${tone}">${base ? p.delta : signed(p.delta)}</b></span>`;
    });
  return `<div class="folio-sources"><small>从哪儿来</small>${tags.join('')}</div>`;
}

function attributes(profile, selected, self) {
  const detail = profile.attrs.find(a => a.id === selected);
  const rows = profile.attrs
    .map(
      a =>
        `<button class="folio-stat" data-do="bookAttr" data-attr="${esc(a.id)}" aria-expanded="${a === detail}">
      ${uiIconImg('attr_' + a.id, 24)}<span>${esc(a.name)}</span><b>${a.value}</b>
      <i><em style="width:${Math.min(100, Math.max(0, a.value * 5))}%"></em></i></button>`,
    )
    .join('');
  const six = `<div class="folio-six">${rows}</div>
  <small class="folio-hint">遇事要过一关时，这项比要求每高一点，把握多一成二。</small>`;
  if (!detail) return six;
  return (
    six +
    `<div class="folio-detail" aria-label="${esc(detail.name)}明细">
    ${self ? sources(detail) : ''}
    <div><small>有什么用</small>${esc(ATTR_USES[detail.id])}</div>
    </div>`
  );
}

function experience(game) {
  const { crafts, traits } = game.ask('growth');
  const known = crafts.map(id => CRAFTS[id].name);
  const hint = crafts.includes('fishing')
    ? ''
    : `<small class="folio-hint">钓鱼　还不会 · ${esc(CRAFTS.fishing.hint)}</small>`;
  const earned = traits.filter(t => t.owned && !Object.hasOwn(OLD_TRAITS, t.id));
  const list = earned.map(t => `<div><b>${esc(t.name)}</b>　${esc(t.effect)}</div>`).join('');
  return `<div class="origin-rows"><small>历练</small><div>${list || '还没攒下'}</div></div>
    <div class="folio-future origin-rows">
    <small>天生</small><span>还不知道</span>
    <small>手艺</small><div><div class="folio-known">${esc(known.join('、'))}</div>${hint}</div></div>`;
}

function pastOf(game) {
  const { origin } = game.ask('growth');
  const title = origin?.legacy ? REASONS[origin.legacy.reason].name : ORIGINS[origin?.origin]?.name;
  if (!title) return '';
  const ties = originTies(origin)
    .map(t => esc(PEOPLE[t.who].name + '：' + t.how))
    .join('<br>');
  return (
    '<div class="origin-rows"><small>来历</small><div>' +
    esc(title) +
    '</div>' +
    (ties ? '<small>旧交情</small><div>' + ties + '</div>' : '') +
    '</div>'
  );
}

function stressBlock({ value, level, snap }) {
  const tier = Math.min(level, 2);
  const bowl = ['low', 'mid', 'high'][tier];
  const labels = ['平', '烦', '快憋不住']
    .map((label, i) => `<small aria-current="${i === tier}">${label}</small>`)
    .join('');
  const stamp = snap ? '<b class="stress-stamp">憋不住了</b>' : '';
  const choices = snap
    ? `<div class="folio-snap stress-choices"><small>${esc(snap.line)}</small>${snap.choices
        .map(
          c => `<button data-do="cope" data-coping="${esc(c.id)}">${esc(c.button)}
          <small>染上「${esc(c.name)}」：${esc(c.note)}</small></button>`,
        )
        .join('')}</div>`
    : '';
  return `<div class="folio-stress"><small>心烦</small>${uiIconImg('stress_' + bowl, 28)}
    <span><b>${value}</b> / 100 ${stamp}</span>
    <div class="stress-levels">${labels}</div>
    <div class="stress-track"><i style="width:${value}%"></i></div></div>${choices}`;
}

function rosterOf(game) {
  const villagers = game.ask('bonds').map(b => ({ ...b, look: PEOPLE[b.id].look }));
  const { active, book } = game.ask('visitors');
  const away = book.filter(b => !active.some(v => v.id === b.id));
  return [
    ['村里乡邻', villagers],
    ['在村过客', active],
    ['来过的熟客', away],
  ];
}
export function originBlock(profile, self = true, full = false) {
  const { line, attrs } = profile;
  if (!line) return '<small>出身未记</small>';
  const level = ['一级', '二级', '三级', '四级'][line.lv - 1];
  const heading = `<small class="origin-label">出身</small>
    <div class="origin-name">${esc(line.name)} <span class="book-seal">${level}</span></div>
    <small>眼下还是个${esc(line.title)}</small>`;
  if (!self) return heading;
  const gains = attrs.flatMap(a =>
    a.parts
      .filter(p => p.id === 'line.' + line.id && p.delta)
      .map(
        p =>
          `<span>${esc(a.name)} <strong class="${p.delta > 0 ? 'gain' : 'loss'}">${signed(p.delta)}</strong></span>`,
      ),
  );
  const skill = SKILLS[LINES_OF_ORIGIN[line.id].skill];
  const up =
    skill && line.lv <= LINE_UP_AT.length
      ? `${skill.name}练到 ${LINE_UP_AT.join('、')} 级时，各升一级`
      : '';
  const [note, , , ...perks] = lineNotes(line.id, line.lv);
  const notes = full ? [note, ...perks] : perks;
  return `${heading}<div class="origin-rows">
    ${gains.length ? '<small>现有</small><div>' + gains.join('　') + '</div>' : ''}
    ${up ? '<small>升级</small><div>' + esc(up) + '</div>' : ''}
    </div>${notes.map(n => `<small>${esc(n)}</small>`).join('')}`;
}

export function personaBody(m, game, mods) {
  const groups = rosterOf(game);
  const bonds = groups.flatMap(([, people]) => people);
  const other = bonds.find(b => b.id === m.who);
  const profile = game.ask('persona', other?.id);
  const person = other || game.ask('hero');
  const options = [{ id: '', name: '你' }, ...bonds]
    .map(b => `<button data-do="bookWho" data-who="${esc(b.id)}">${esc(b.name)}</button>`)
    .join('');
  const traits = profile.tempers.map(t => {
    const effect = other ? t.desc : temperNotes(t.id).filter(Boolean).at(-1);
    return `<div>${uiIconImg('temper_' + t.id, 28)}<div><b>${esc(t.name)}</b>${esc(effect)}</div></div>`;
  });
  for (let i = 0; i < (other ? profile.unseen : 3 - profile.tempers.length); i++)
    traits.push(
      `<div><i class="folio-blank"></i><small>${other ? '还看不出' : '还没定下'}</small></div>`,
    );
  // 戴着的称号（G-31 大成给的）只写在自己这页
  const title = other ? null : game.ask('achievement.board').worn?.title;
  const worn = title ? `<small class="folio-title">「${esc(title)}」</small>` : '';
  const background = other ? `<small>根骨天资 ${names(profile.innate)}</small>` : experience(game);
  const lean = other ? null : game.ask('leaning');
  const offer = lean?.offer;
  const leaning = offer
    ? `<div class="folio-snap"><b>大伙儿这么说你</b><small>${esc(offer.line)}</small>
    <button data-do="leaningAnswer" data-take="yes">${esc(offer.take)}<small>${esc(offer.clash || offer.yes)}</small></button>
    <button data-do="leaningAnswer" data-take="no">再看看<small>${esc(offer.wait)}</small></button></div>`
    : lean && !lean.settled && lean.top.length
      ? `<small>这几天显出来的：${lean.top.map(t => esc(t.name)).join('、')}（还有 ${lean.daysLeft} 天落定）</small>`
      : '';
  return `<div class="folio folio-profile"><section><header>${stamp('人物')}<details class="folio-picker"><summary><small>看谁</small> <b>${esc(person.name)}</b></summary>
    <div>${options}</div></details></header>
    <div class="folio-identity">${portrait(person.look)}<div><h2>${esc(person.name)}${worn}</h2></div></div>
    <div class="folio-traits"><small class="origin-label">性情</small>${traits.join('')}</div>
    <div class="folio-origin">${originBlock(profile, !other)}${other ? '' : pastOf(game)}</div>
    ${leaning}${background}
    <div class="origin-rows"><small>毛病</small><span>${names(profile.coping)}</span></div>
    ${profile.stress === null ? '' : stressBlock(game.ask('stress'))}</section>
    <section><header>${stamp('六项')}</header>
    ${attributes(profile, m.attr, !other)}${mods}</section></div>`;
}

export function ledgerBody(m, game) {
  const groups = rosterOf(game);
  const bonds = groups.flatMap(([, people]) => people);
  const person = bonds.find(b => b.id === m.ledgerWho) || bonds[0];
  const opinion = game.ask('opinion', person.id);
  const group = (title, rows) =>
    `<div class="folio-entry"><span>${title}</span><div>${rows.join('<br>') || '无'}</div></div>`;
  const affinity = opinion.parts.filter(
    p => p.id.startsWith('same.') || p.id.startsWith('clash.') || p.id === 'unseen',
  );
  const reasons = opinion.parts.filter(p => p.id.startsWith('why.'));
  const h = game.ask('hopes').find(x => x.who === person.id);
  const hope =
    h && h.state !== 'idle'
      ? esc(h.want) +
        (h.wantAi
          ? ` <span class="voice-label" title="由 AI 生成">${esc(CHRONICLE_TEXT.ai)}</span>`
          : '') +
        '　' +
        (h.state === 'done' ? '办成了' : h.state === 'failed' ? '没办成' : h.stage)
      : '';
  // 钱上的来往：你欠他、他欠你（到期、拖着、赖着）
  const dues = game.ask('debts');
  const STATE = { open: '', late: '　过了日子', bad: '　赖着了' };
  const money = [
    ...dues.owe
      .filter(d => d.who === person.id)
      .map(d => `你欠${d.n}文　第 ${d.due} 天到期${STATE[d.state]}`),
    ...dues.owed
      .filter(d => d.who === person.id)
      .map(d => `欠你${d.n}文　第 ${d.due} 天到期${STATE[d.state]}`),
  ];
  const lines = reasons
    .slice(0, 3)
    .map(
      p =>
        part(p) + ' <small>' + (p.left == null ? '一直记着' : '余 ' + p.left + ' 天') + '</small>',
    );
  if (reasons.length > 3) lines.push('还有 ' + (reasons.length - 3) + ' 条');
  const roster = groups
    .map(
      ([label, list]) =>
        `<h3>${label}</h3>` +
        (list
          .map(b => {
            const detail = b.title || (b.known ? tierWord(b.known) : '还没说过话');
            return `<button data-do="ledgerWho" data-who="${esc(b.id)}" aria-pressed="${b === person}">
      ${esc(b.name)}${b.visits ? ' <small>来过 ' + b.visits + ' 回</small>' : ''} <small>${esc(detail)}</small></button>`;
          })
          .join('') || '<small>暂无</small>'),
    )
    .join('');
  return `<div class="folio folio-ledger"><section><header>${stamp('乡邻')}</header><nav>${roster}</nav></section>
    <section><header>${stamp('人情账')}</header><div class="folio-identity">${portrait(person.look)}
    <div><h2>${esc(person.name)}</h2>${esc(person.title || person.role)}</div><b class="folio-score">好感 ${signed(opinion.value)}</b></div>
    ${hope ? group('盼头', [hope]) : ''}${money.length ? group('欠账', money.map(esc)) : ''}${group('相投相冲', affinity.map(part))}${person.title ? '' : group('好感来由', lines)}
    ${person.title ? '' : group('熟悉', opinion.parts.filter(p => p.id === 'known').map(part))}
    <button data-do="bookWho" data-who="${esc(person.id)}">看人</button></section></div>`;
}
