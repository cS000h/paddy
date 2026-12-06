import { BANQUET_LINES as words } from '../content/banquet.js';
import { PEOPLE } from '../content/people.js';
import { clampTo, dodge } from './captions.js';
import { esc } from './html.js';

export function renderFeastTag(node, root, state) {
  const dish = state?.dish;
  const anchor = state?.anchor;
  node.hidden = !dish || !anchor;
  if (node.hidden) return;
  const owner = state.hero === dish.by ? words.ownDish : PEOPLE[dish.by].name + words.homeDish;
  const portion =
    dish.left === 1 ? words.last : dish.common && dish.left === 2 ? words.nearEmpty : '';
  const html = `<strong>${esc(dish.name)}</strong><small>${esc(owner)}
    ${dish.fits ? `<b class="festive">${words.festive}</b>` : ''}
    ${portion ? `<b>${portion}</b>` : ''}</small><i aria-hidden="true"></i>`;
  if (node.dataset.label !== html) {
    node.innerHTML = html;
    node.dataset.label = html;
  }
  const w = node.offsetWidth;
  const h = node.offsetHeight;
  const gap = root.closest('.compact') ? 22 : 32;
  const above = anchor.y - gap;
  const safe = clampTo(root, { x: anchor.x, y: above }, Math.ceil(w / 2) + 4);
  const at = dodge(root, safe, w, h);
  const below = above < h + 4 || at.y > safe.y + 1;
  const x = Math.min(root.clientWidth - w - 4, Math.max(4, at.x - w / 2));
  const y = below
    ? Math.min(root.clientHeight - h - 4, Math.max(anchor.y + 8, at.y + 4))
    : Math.max(4, above - h);
  node.style.left = x + 'px';
  node.style.top = y + 'px';
  const edge = below ? 0 : h;
  const tipX = anchor.x - x;
  const tipY = anchor.y - y;
  const join = Math.max(5, Math.min(w - 5, tipX));
  const points = [
    [join - 4, edge],
    [join + 4, edge],
    [tipX, tipY],
  ];
  const clip = points.map(([px, py]) => px + 120 + 'px ' + (py + 120) + 'px').join(',');
  node.style.setProperty('--feast-tail', 'polygon(' + clip + ')');
  const tail = node.querySelector('i');
  tail.style.left = tipX + 'px';
  tail.style.top = tipY + 'px';
}
