import { feastDishImg } from './stove-picture.js';
import { feastChopsticksIcon } from '../art/index.js';
import { BANQUET_LINES as words } from '../content/banquet.js';
import { PEOPLE } from '../content/people.js';
import { esc } from './html.js';
import { toUrl } from './icons.js';

export const feastStamp = { text: words.taste, verb: words.taste, ok: true };
let sticks;
function slot(dish) {
  sticks ??= toUrl(feastChopsticksIcon());
  const content = dish
    ? feastDishImg(dish) + `<span class="feast-bar-name">${esc(dish.name)}</span>`
    : `<span class="feast-slot-empty"><img src="${sticks}" alt="空筷位"></span>`;
  return `<span class="feast-slot">${content}</span>`;
}

export function feastBar({ picks, gift }, touch) {
  const pass = gift ? `${feastDishImg(gift.dish)} → ${esc(PEOPLE[gift.to].name)}` : '';
  return `<div class="feast-bar-choices">
      筷 ${slot(picks[0])}${slot(picks[1])}
      <span class="feast-bar-gift" ${gift ? '' : 'hidden'}>${pass}</span>
    </div>
    <div class="feast-bar-actions">
      <button data-do="feastCancel">${words.cancel}</button>
      ${touch ? '' : `<button data-do="feastConfirm">${words.taste} <kbd>空格</kbd></button>`}
    </div>`;
}
