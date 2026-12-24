// 手记：头几天的小目标、行囊里有什么、和乡邻熟到什么程度、约了谁。
// 手记合上的时候，左上角留一行“下一步”，新来的人不用翻手记也知道接着做什么。
import { fill } from '../content/text.js';
import { CHRONICLE_TEXT } from '../content/chronicle.js';
import { harvestStepFor } from '../shell/harvest-steps.js';
import { doWord, FIELD_OVERVIEW, fieldOverviewText } from '../shell/words.js';
import { esc } from './html.js';
import { itemIconUrl, toolIconUrl } from './icons.js';

/** 目标底下那行小字：按这台设备的说法讲怎么做（按空格，或点“做”）。 */
const hintOf = (goal, touch) => fill(goal.hint, { do: doWord(touch) });

export function journalView(game, touch, tab, chronicle = '') {
  const goals = game.ask('guide');
  const next = goals.find(g => !g.done);
  const pack = game.ask('pack');
  const goalRows = goals.map(g => {
    const hint = g === next ? `<small>${esc(hintOf(g, touch))}</small>` : '';
    return `<li class="${g.done ? 'done' : ''}"><span>${esc(g.text)}${hint}</span></li>`;
  });
  const packRows = pack.items.map(i => `<li><span>${esc(i.name)}</span><span>${i.n}</span></li>`);
  const date = game.ask('visits').active;
  const day = game.ask('clock').day;
  const dateRow = date
    ? `<p class="appointment">${date.day === day ? '今天' : '明天'}午前 · 樟树茶摊 · ${esc(date.name)}</p>`
    : '';
  const tabs = [
    ['goals', '记事'],
    ['pack', '行囊'],
    ['chronicle', CHRONICLE_TEXT.tab],
  ]
    .map(
      ([id, label]) =>
        `<button data-do="journalTab" data-tab="${id}" aria-pressed="${tab === id}">` +
        `${label}</button>`,
    )
    .join('');
  const dishes = pack.dishes.map(d => `<li>${esc(d.name)}</li>`).join('');
  const buff = game.ask('body').buff;
  const packed = packRows.join('') + dishes || '<li>空的</li>';
  const pages = {
    chronicle,
    goals: `${dateRow}<ul>${goalRows.join('')}</ul>
      <button data-do="saves">进度与玩法</button><button class="danger" data-do="reset">重新开始</button>`,
    pack: `<h3>已用 ${pack.used}/${pack.cap} 格</h3><ul>${packed}</ul>
      ${buff ? `<p><b>${esc(buff.name)}</b> · ${esc(buff.text)}</p>` : ''}`,
  };
  return `<header><h2>手记</h2><button data-do="journal" aria-label="收起手记">×</button></header>
    <nav aria-label="手记分页">${tabs}</nav><section>${pages[tab]}</section>`;
}

// 每个目标在纸签上配的小图：tool 是工具图标，item 是物品图标。没列的用一只手。
const GOAL_ICONS = {
  till: ['tool', 'hoe'],
  sow: ['tool', 'seed'],
  cook: ['item', 'rice'],
  furnish: ['item', 'log'],
  meet: ['tool', 'hand'],
  water: ['tool', 'can'],
  forage: ['item', 'shepherd'],
  drink: ['item', 'flask'],
  eat: ['item', 'cake'],
  harvest: ['item', 'veg.qingcai'],
  manure: ['item', 'compost'],
  drain: ['tool', 'hoe'],
  gift: ['item', 'parcel'],
  sell: ['tool', 'coin'],
  'harvest.reap': ['item', 'straw'],
  'harvest.thresh': ['item', 'grain'],
  'harvest.mill': ['item', 'newRice'],
  'harvest.cook': ['item', 'rice'],
  'harvest.carry': ['item', 'basket'],
  'harvest.serve': ['item', 'basket'],
};

function iconBox([kind, id]) {
  const src = kind === 'tool' ? toolIconUrl(id) : itemIconUrl(id);
  return `<i class="goal-icon"><img class="pixel" src="${src}" alt=""></i>`;
}

/** 说明那行：和手记里同一句话，一句一行，把「怎么按」换成看得见的印或键帽。 */
const stepHint = (goal, touch) =>
  fill(esc(goal.hint).replace(/。(?=.)/g, '。<br>'), {
    do: touch
      ? '<span class="press">点右下的<i class="stamp">做</i></span>'
      : '<span class="press">按<i class="cap">空格</i></span>',
  });

// 拼出来的字要和浏览器读回来的一样（属性次序、不写自闭合），面板靠它判断变没变，免得每一步都重画。
const stepView = (next, touch, field = '') => {
  const label = esc(FIELD_OVERVIEW.label);
  const text = `<span class="field-text" data-field="">${esc(field)}</span>`;
  if (!next)
    return field
      ? `${iconBox(['item', 'veg.qingcai'])}<span class="goal"><b>${label}</b>${text}</span>`
      : '';
  return (
    iconBox(GOAL_ICONS[next.id] || ['tool', 'hand']) +
    `<span class="goal"><b>下一步</b><span data-step="${esc(next.id)}">${esc(next.text)}</span></span>` +
    `<small>${stepHint(next, touch)}</small>` +
    (field ? `<span class="field-line"><b class="field-label">${label}</b>${text}</span>` : '')
  );
};

export function harvestStepView(game, touch) {
  return stepView(harvestStepFor(game), touch);
}

/** 下一个还没做到的目标那一行，加上院里菜地要留心的几样；目标都做完且地里都好是空字符串。 */
export function nextStepView(game, touch) {
  const field = fieldOverviewText(game.ask('farm.overview'));
  return stepView(
    game.ask('guide').find(goal => !goal.done),
    touch,
    field,
  );
}
