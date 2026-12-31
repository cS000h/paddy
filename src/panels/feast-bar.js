import { feastDishImg } from './stove-picture.js';
import { BANQUET_LINES as words } from '../content/banquet.js';
import { feastAllows } from '../content/feast-flow.js';
import { PEOPLE } from '../content/people.js';
import { esc } from './html.js';

export const feastStamp = { text: words.taste, verb: words.taste, ok: true };
function slot(dish) {
  const content = dish
    ? feastDishImg(dish) + `<span class="feast-bar-name">${esc(dish.name)}</span>`
    : `<span class="feast-slot-empty">${esc(words.emptySlot)}</span>`;
  return `<span class="feast-slot">${content}</span>`;
}

export function feastBar({ picks, gift }, touch, phase) {
  const pass = gift ? `${feastDishImg(gift.dish)} → ${esc(PEOPLE[gift.to].name)}` : '';
  return `<div class="feast-bar-choices">
      筷 ${slot(picks[0])}${slot(picks[1])}
      <span class="feast-bar-gift" ${gift ? '' : 'hidden'}>${pass}</span>
    </div>
    <div class="feast-bar-actions">
      ${feastAllows(phase, 'cancel') ? `<button data-do="feastCancel">${words.cancel}</button>` : ''}
      ${touch || !feastAllows(phase, 'confirm') ? '' : `<button data-do="feastConfirm">${words.taste} <kbd>空格</kbd></button>`}
    </div>`;
}
