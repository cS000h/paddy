import { BANQUET_LINES as words } from '../content/banquet.js';
import { feastUi } from '../content/feast-flow.js';
import { PEOPLE } from '../content/people.js';
import { feastDishImg } from './stove-picture.js';
import { esc } from './html.js';

export function renderFeastTag(node, root, state, phase) {
  const dish = state?.dish;
  const anchor = state?.anchor;
  node.hidden = !feastUi(phase, 'picker') || !dish || !anchor;
  if (node.hidden) return;
  const owner = state.hero === dish.by ? words.ownDish : PEOPLE[dish.by].name + words.homeDish;
  const portion =
    dish.left === 1 ? words.last : dish.common && dish.left === 2 ? words.nearEmpty : '';
  const html = `${feastDishImg(dish)}<div><strong>${esc(dish.name)}</strong>
    <small>${esc(owner)}</small><span>${dish.fits ? `<b class="festive">${words.festive}</b>` : ''}
    ${portion ? `<b>${portion}</b>` : ''}</span></div><i aria-hidden="true"></i>`;
  if (node.dataset.label !== html) {
    node.innerHTML = html;
    node.dataset.label = html;
  }
  const w = node.offsetWidth;
  const h = node.offsetHeight;
  const hud = root.querySelector(':scope > .left');
  const clamp = (n, max) => Math.max(4, Math.min(n, max - 4));
  let x = clamp(anchor.x - w / 2, root.clientWidth - w);
  const above = anchor.y - 8 - h;
  const hudRight = hud.offsetLeft + hud.offsetWidth + 4;
  const hudBottom = hud.offsetTop + hud.offsetHeight + 4;
  const below = above < 4 || (x < hudRight && above < hudBottom);
  const y = clamp(below ? anchor.y + 8 : above, root.clientHeight - h);
  if (y < hudBottom && x < hudRight) x = clamp(hudRight, root.clientWidth - w);
  node.style.left = Math.round(x) + 'px';
  node.style.top = Math.round(y) + 'px';
  node.classList.toggle('below', below);
  node.style.setProperty('--tail-x', Math.max(12, Math.min(w - 12, anchor.x - x)) + 'px');
}
