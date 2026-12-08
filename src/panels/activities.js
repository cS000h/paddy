// 采集点、院里干活的那一条：底下一排“挑哪件活”，挑了就合上，人在世界里去做（见 app/activities.js）。
// 每个按钮上是活的名字，底下一行小字是花多少力气、今天还剩几次，做不了的灰着、写着为什么。
// 钓鱼另有小窗，见 panels/fishing.js。
import { ACTIVITY_HINTS } from '../content/life-text.js';
import { costText } from '../shell/words.js';
import { button, actions, close, title, para, esc } from './html.js';
import { servedImg } from './stove-picture.js';

function pick(a) {
  const note =
    a.reason ||
    [costText(a.cost), a.materials, a.left !== undefined && `今天还剩${a.left}次`]
      .filter(Boolean)
      .join(' · ');
  const tip = ACTIVITY_HINTS[a.id] ? ` title="${esc(ACTIVITY_HINTS[a.id])}"` : '';
  return `<button data-do="activity" data-id="${esc(a.id)}"${a.reason ? ' disabled' : ''}${tip}>
    <b>${esc(a.label)}</b><small>${esc(note)}</small></button>`;
}

// 院里各处做的事对着哪一件添置：站在那块空地跟前，这一件排在最前头
const BUILD_OF = { workbench: 'workbench', rest: 'bench', pickle: 'pickle', drying: 'drying' };

/** 院里干活的地方：还没添的几件（sim/plugins/yard-fix.js），跟前这一件排头一个。添好的不再列。 */
function fixes(game, here, station) {
  const first = BUILD_OF[station] || station;
  const rows = game
    .ask('yard.fix', here)
    .filter(r => !r.fixed)
    .sort((a, b) => Number(b.id === first) - Number(a.id === first));
  if (!rows.length || rows.every(r => r.reason === '回自家院里才能动手')) return '';
  const one = (r, help) => {
    const how = help ? r.help : r;
    const note =
      how.reason || [how.materials, !help && r.check && `看${r.check}`].filter(Boolean).join(' · ');
    return `<button data-do="yardFix" data-id="${esc(r.id)}" data-help="${help ? 1 : 0}"${how.reason ? ' disabled' : ''} title="${esc(r.open)}">
    <b>${esc((help ? '请老鲁搭手添' : r.earn ? '请老周支' : '添') + r.name)}</b><small>${esc(note)}</small></button>`;
  };
  return rows.map(r => one(r, false) + (r.help ? one(r, true) : '')).join('');
}

/** 窗下饭桌：手上端着的放下，桌上摆着的坐下一起吃，或端回手上；行囊里能随手吃的也在这儿吃。 */
function diningPicks(game, here) {
  const t = game.ask('table', here);
  const hands = new Set(t.hands.map(d => d.id));
  const dish = (act, label, d) =>
    button(act, '', { data: { id: d.id }, html: servedImg(d) + esc(label + d.name) });
  const set = t.hands.map(d => dish('dishSet', '放下', d)).join('');
  const lift = t.dishes.map(d => dish('dishLift', '端起', d)).join('');
  const eat = t.dishes.length
    ? button('tableEat', '', {
        main: true,
        html: `<b>坐下吃饭</b><small>桌上${t.dishes.length}样一起吃，算一顿</small>`,
      })
    : '';
  const dirty = t.ware.dirty.bowl + t.ware.dirty.plate;
  const clear = dirty
    ? button('dishClear', '', {
        html: `<b>收碗</b><small>桌上${dirty}只脏碗盘一次抱走，去院里水缸边洗</small>`,
      })
    : '';
  const packed = game
    .ask('kitchen', here)
    .carried.filter(d => !hands.has(d.id))
    .map(d => dish('dishEat', '吃', d))
    .join('');
  return set + eat + clear + lift + packed;
}

function diningNote(game, here) {
  const t = game.ask('table', here);
  const dirty = t.ware.dirty.bowl + t.ware.dirty.plate;
  if (t.dishes.length || dirty)
    return `桌上摆着${t.dishes.length}样${dirty ? `、${dirty}只脏碗` : ''}（最多${t.seats}样）`;
  return t.hands.length ? '把手上的菜放下' : '去院里灶台端一样热菜进来';
}

export function activityView(m, game, here) {
  const outing = m.group === 'outing';
  const data = game.ask(outing ? 'outings' : 'homestead', m.station, here);
  const coop =
    !outing && m.station === 'coop'
      ? `${data.coop ? '鸡窝搭好了' : '先用三根柴、两根竹篾搭窝'} · ${data.hens}只鸡 · ${data.eggs}个蛋`
      : '';
  const supper = m.dining ? diningPicks(game, here) : '';
  const picks = `${supper}${data.options.map(pick).join('')}${!outing && game.ask('hero').map === 'yard' ? fixes(game, here, m.station) : ''}`;
  const sub = m.dining
    ? diningNote(game, here)
    : coop || (data.weather ? data.weather.name : picks ? '挑一件做' : '这会儿没什么可做');
  return `${title(m.label || '院里院外', sub)}
    <div class="picks">${picks || '<p class="aside">眼下没有可以做的事</p>'}</div>
    ${actions(close('算了', false))}`;
}
