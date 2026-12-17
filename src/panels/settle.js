// 落脚单：翻来历整页，挑家传和自己的性子。天生那一格暂不揭晓。
import { ORIGINS, KEEPSAKES } from '../content/settle.js';
import { TEMPERS, PAIRS, LINES_OF_ORIGIN } from '../content/traits.js';
import { PEOPLE } from '../content/people.js';
import { ITEMS } from '../content/items.js';
import { ORIGIN_IDS, locked } from '../shell/settle.js';
import { originKeepsakeArt } from '../art/index.js';
import { temperNotes } from './traits-text.js';
import { uiIconImg, standingUrl, toUrl } from './icons.js';
import { button, close, esc } from './html.js';

const pictures = new Map();
function keepsake(id) {
  if (!pictures.has(id)) pictures.set(id, toUrl(originKeepsakeArt(id)));
  return `<div class="settle-picture">
    <img class="pixel" src="${pictures.get(id)}" alt="${esc(KEEPSAKES[id].name)}">
  </div>`;
}

function friend({ who, how }) {
  const { look, name } = PEOPLE[who];
  return `<span class="settle-friend">
    <img class="pixel" src="${standingUrl(look)}" width="16" height="32" alt="">
    <span>${esc(name)}</span>${esc(how)}</span>`;
}

function belongings(o) {
  const items = Object.entries(o.items).map(([id, n]) => ITEMS[id].name + ' ×' + n);
  return [KEEPSAKES[o.keepsake].name, '铜钱 ' + o.coins, ...items]
    .map(text => `<span>${esc(text)}</span>`)
    .join('');
}

function originPage(id) {
  const o = ORIGINS[id];
  const arrow = (dir, mark, title) =>
    button('originCycle', mark, { data: { dir }, title, cls: 'settle-arrow' });
  const dots = ORIGIN_IDS.map(key => (id === key ? '<i class="here"></i>' : '<i></i>')).join('');
  return `<section>
    <div class="settle-heading">来历
      <span>${ORIGIN_IDS.indexOf(id) + 1} / ${ORIGIN_IDS.length}</span>
    </div>
    <div class="settle-page">
      ${arrow(-1, '‹', '上一页来历')}
      ${keepsake(o.keepsake)}
      <div>
        <strong>${esc(o.name)}</strong>
        <p>${esc(o.story)}</p>
        <dl>
          <dt>出身</dt><dd>${esc(LINES_OF_ORIGIN[o.lineOfOrigin].name)}<em>一级</em></dd>
          <dt>认得</dt><dd>${o.ties.map(friend).join('')}</dd>
          <dt>带着</dt><dd>${belongings(o)}</dd>
        </dl>
      </div>
      ${arrow(1, '›', '下一页来历')}
    </div>
    <div class="settle-dots" aria-hidden="true">${dots}</div>
  </section>`;
}

function temperament(s) {
  const effect = id => {
    const [disposition, , perk] = temperNotes(id);
    return esc(perk || disposition);
  };
  const card = (id, story = '') => {
    const key = story ? 'family' : 'own';
    const icon = uiIconImg('temper_' + id, story ? 32 : 24);
    const name = esc(TEMPERS[id].name);
    return button('originTemper', name, {
      data: { key, id },
      chosen: s[key] === id,
      disabled: key === 'own' && locked(s, id),
      html: story
        ? `${icon}<b>${name}</b><small>${esc(story)}</small><span>${effect(id)}</span>`
        : icon + name,
    });
  };
  const family = ORIGINS[s.origin].families.map(f => card(f.temper, f.story));
  // 同一列的上下两个是相反的性子。文字顺序也按列，键盘能在一对之间移动。
  const own = Object.values(PAIRS).flatMap(pair => pair.map(id => card(id)));
  return `<section>
    <div class="settle-heading">性子</div>
    家里带来的　挑一个
    <div class="settle-family">${family.join('')}</div>
    你自己的　挑一个（和家里那个同一对的不能选）
    <div class="settle-own">${own.join('')}</div>
    <b>${esc(TEMPERS[s.own].name)}</b>　${effect(s.own)}
  </section>`;
}

export function settleView(m) {
  const leave = m.returnSpring ? button('openSpring', '切回普通档') : close('回去', false);
  return `<div class="settle-body">
    <h2>落脚单<small>立春　稻乡</small></h2>
    ${originPage(m.sheet.origin)}
    ${temperament(m.sheet)}
    <section>
      <div class="settle-heading">天生</div>
      <div class="settle-unknown">还不知道　在稻乡过上一阵，自己会慢慢发现</div>
    </section>
  </div>
  <footer class="settle-footer">
    ${button('originHarvest', '改从秋社开始')}
    ${m.harvestOnly ? leave : button('originSettle', '就这样落脚', { main: true })}
  </footer>`;
}
