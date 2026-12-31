// 各种小窗里写什么。每种小窗一个函数 (modal, game, here) → HTML；按钮上的 data-do 说明点了以后做什么。
// 加一种小窗 = 在 VIEWS 里登记一个函数，再让 app 的 actions 认得它的按钮。
// here 是操控的人此刻站的格子，问“够得着什么”时要带上。
import { wardrobeView, clothView } from './wardrobe.js';
import { chestView } from './chest.js';
import { savesView } from './saves.js';
import { marketView, teaView } from './market.js';
import { fieldView, weatherView } from './field.js';
import { bookView } from './book.js';
import { settleView } from './settle.js';
import { encounterView } from './encounter.js';
import { eventView } from './pulse.js';
import { activityView } from './activities.js';
import { fishingView } from './fishing.js';
import { kitchenView, recipesView } from './kitchen.js';
import { shelfView } from './shelf.js';
import { fireView } from './fire.js';
import { feastView } from './feast.js';
import { feastAfterView } from './feast-after.js';
import { BANQUET_LINES } from '../content/banquet.js';
import './feast.css';
import { cookedView } from './cooked.js';
import { bagView, storeView } from './bag.js';
import { mapView } from './map.js';
import { decorView } from './decor.js';
import * as n from './notices.js';
import { PADDY } from '../content/paddy.js';
import { ITEMS } from '../content/items.js';
import { actions, button, close, title, para } from './html.js';

const VIEWS = {
  wardrobe: wardrobeView,
  chest: chestView,
  cloth: clothView,
  saves: savesView,
  market: marketView,
  furnish: decorView,
  tea: teaView,
  weather: weatherView,
  fieldSheet: fieldView,
  paddyGate: (_m, game, here) => {
    const q = game.ask('paddy', here);
    const range = q.tomorrowBand?.join('–') ?? '不限';
    const condition = q.flooded ? '积水' : q.dryDays >= PADDY.dryWarning ? '缺水发黄' : '';
    return (
      title('南埂水口') +
      para([q.label, '水位 ' + q.level + ' / 30', condition].filter(Boolean).join(' · ')) +
      para(
        '明早适宜水位：' +
          range +
          ' · ' +
          (q.gate
            ? '今夜：' + PADDY.gateLabels[q.gate]
            : '石伯打算：' + PADDY.gateLabels[q.shiGate]),
      ) +
      actions(
        ...Object.entries(PADDY.gateLabels).map(([to, label]) =>
          button('paddyGate', label, { data: { to } }),
        ),
        close('回去', false),
      )
    );
  },
  paddyMill: m =>
    title('舂哪样谷') +
    actions(
      ...m.options.map(({ item }) => button('paddyPound', ITEMS[item].name, { data: { item } })),
      close('回去', false),
    ),
  origin: settleView,
  book: bookView,
  event: eventView,
  visitor: encounterView,
  activity: activityView,
  fishing: fishingView,
  kitchen: kitchenView,
  shelf: shelfView,
  recipes: recipesView,
  heat: fireView,
  cooked: cookedView,
  feastResult: feastView,
  feastAfter: feastAfterView,
  water: n.waterView,
  talk: encounterView,
  sleep: n.sleepView,
  bag: bagView,
  store: storeView,
  sign: n.signView,
  greet: n.greetView,
  notes: (modal, game, _here, voiceLine) => n.notesView(modal, game, voiceLine),
  confirm: n.confirmView,
  trouble: n.troubleView,
  elsewhere: n.elsewhereView,
  menu: n.menuView,
  map: mapView,
};

// 小窗摆在哪儿：
//   dialogue  贴着下沿的一长条：说话、旁白、水边、歇息、钓鱼、挑一件活。世界在上面照样看得见，像戏里的一场；
//   center    正中一张：开局的落脚单、确认、出错、全村地图；
//   menu      右上角“更多”底下的一小列；
//   side      其余的从右边展开成一整幅，高到顶，左边还看得见世界。
const PLACE = {
  talk: 'encounter',
  notes: 'center',
  fieldSheet: 'center',
  sign: 'dialogue',
  greet: 'dialogue',
  water: 'dialogue',
  sleep: 'dialogue',
  fishing: 'dialogue',
  heat: 'dialogue',
  cooked: 'dialogue',
  feastResult: 'center',
  feastAfter: 'center',
  activity: 'dialogue',
  origin: 'center',
  event: 'dialogue',
  visitor: 'encounter',
  confirm: 'center',
  trouble: 'center',
  elsewhere: 'center',
  map: 'center',
  menu: 'menu',
};
/** 这个小窗摆在哪儿：'dialogue' | 'center' | 'menu' | 'side'。 */
export const placementOf = modal => PLACE[modal.kind] || 'side';

// 内容多的小窗用宽一点的纸。
const WIDE = new Set(['origin', 'store', 'kitchen', 'recipes', 'market', 'map']);
// 这几种小窗必须在里面做出选择，点纸外面不会关掉。
const MUST_ANSWER = new Set(['origin', 'trouble', 'notes']);

/** 点小窗外面的空白处能不能关掉它。 */
export const closesOnBackdrop = modal => !MUST_ANSWER.has(modal.kind);

// 右上角的“×”：整幅的、正中的小窗都有，伸手就够得着，不用翻到底找“回去”
const CROSS = '<button class="x" data-do="dismiss" aria-label="关上"></button>';

/** 小窗画不出来时换上的那张纸：说清楚出了什么事，能关掉。 */
export const brokenSheet = () =>
  `<div class="frame center"><div class="sheet center">${title('这个小窗没能打开')}${para(
    '程序出了点岔子，已经记下了。进度没有受影响，关上它接着玩就好。',
  )}${actions(close('关上'))}</div></div>`;

/**
 * 一个小窗的 HTML：外面一层框（frame）定大小、挂着“×”，里面那张纸（sheet）自己滚动，
 * 这样纸再长，“×”和最底下那排按钮都不会滚出去。
 */
export function modalView(modal, game, here, voiceLine, voiceAlias, phase) {
  const view = VIEWS[modal.kind];
  if (!view) throw new Error('没有这种小窗：' + modal.kind);
  const place = placementOf(modal);
  const feast = modal.kind === 'feastResult';
  const cross =
    !feast && ['side', 'center'].includes(place) && closesOnBackdrop(modal) ? CROSS : '';
  const cls = place + (WIDE.has(modal.kind) ? ' wide' : '');
  // data-kind 给样式认是哪一种小窗（册子的书签挂在纸外面，纸按内容收高）
  const a11y = feast
    ? 'role="dialog" aria-modal="true" aria-labelledby="feast-card-title"'
    : modal.kind === 'feastAfter'
      ? `role="dialog" aria-modal="true" aria-label="${BANQUET_LINES.afterTitle}"`
      : modal.kind === 'fieldSheet'
        ? 'role="dialog" aria-modal="true" aria-label="看地"'
        : modal.kind === 'notes'
          ? 'role="dialog" aria-modal="true" aria-label="清早"'
          : '';
  const sheet = `<div class="sheet ${cls}">${view(modal, game, here, voiceLine, voiceAlias, phase)}</div>`;
  return `<div class="frame ${cls}" data-kind="${modal.kind}" ${a11y}>${cross}${sheet}</div>`;
}
