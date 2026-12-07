// 全村地图：七个地方标在一张水墨村子图上；你在哪儿、乡邻此刻在哪儿都标着。
// 点一个地方，看那儿有什么、要走多久；再点同一个地方（或点“走过去”）就出发。路就是各张地图上的路牌连起来的那些。
import { MAPS, routeTo } from '../content/maps/index.js';
import { ATLAS } from '../content/maps/atlas.js';
import { CALENDAR, isFairDay } from '../content/calendar.js';
import { button, actions, title, para, esc } from './html.js';

// 底图是 Gemini 画的青绿水墨村子（src/panels/images/），七处地方照图上的房子、竹林、渡口摆。
// 用 new URL 引入：Vite 会把它打进资源（单文件版内联），Node 里跑测试也不会因为图片报错。
const BACKDROP = new URL('./images/village-atlas.webp', import.meta.url).href;

// 集场上的小红点：今天赶集写「今日集」，明天赶集写「明日集」
function place(id, a, { here, picked, folks, fair }) {
  const cls = ['place', here && 'here', picked && 'picked'].filter(Boolean).join(' ');
  const who = folks.length ? `<small>${esc(folks.join(' '))}</small>` : '';
  const dot = fair ? `<i class="fair-dot">${fair}</i>` : '';
  const mark = here ? '<em>你在这儿</em>' : '';
  return (
    `<button class="${cls}" data-do="mapPick" data-to="${id}" ` +
    `style="left:${a.x}%;top:${a.y}%">${dot}${mark}<b>${esc(MAPS[id].name)}</b>${who}</button>`
  );
}

function info(id, hero) {
  const a = ATLAS[id];
  if (id === hero.map)
    return `<h3>${esc(MAPS[id].name)}</h3>${para(a.note)}${para('你就在这儿。', 'aside')}`;
  const legs = routeTo(hero.map, id);
  if (!legs)
    return `<h3>${esc(MAPS[id].name)}</h3>${para(a.note)}${para('从这儿走不过去。', 'aside')}`;
  const minutes = legs.length * CALENDAR.legMinutes;
  const via =
    legs.length > 1
      ? `，路过${legs
          .slice(1)
          .map(l => MAPS[l.map].name)
          .join('、')}`
      : '';
  return `<h3>${esc(MAPS[id].name)}</h3>${para(a.note)}
    ${para(`沿路走过去要 ${minutes} 分钟${via}。`, 'aside')}
    ${actions(button('goTo', '走过去', { main: true, data: { to: id } }))}`;
}

export function mapView(m, game) {
  const hero = game.ask('hero');
  const folks = game.ask('residents').filter(r => r.visible);
  const day = game.ask('clock').day;
  const fair = isFairDay(day) ? '今日集' : isFairDay(day + 1) ? '明日集' : '';
  const places = Object.entries(ATLAS)
    .map(([id, a]) =>
      place(id, a, {
        here: id === hero.map,
        picked: id === m.pick,
        folks: folks.filter(r => r.map === id).map(r => r.name),
        fair: id === 'market' ? fair : '',
      }),
    )
    .join('');
  const side = m.pick
    ? info(m.pick, hero)
    : para('点一个地方，看看那儿有什么、走过去要多久。', 'aside');
  return `${title('全村地图', `你在${MAPS[hero.map].name}`)}
    <div class="atlas-wrap">
      <div class="atlas" style="background-image:url('${BACKDROP}')">${places}</div>
      <div class="atlas-info">${side}</div>
    </div>`;
}
