import { feastSeal } from '../art/index.js';
import { BANQUET_LINES as words } from '../content/banquet.js';
import { PEOPLE } from '../content/people.js';
import { esc } from './html.js';
import { toUrl } from './icons.js';

export const feastStamp = { text: words.taste, verb: words.taste, ok: true };
const seals = new Map();
const glyphs = { one: '一', two: '二' };

function seal(kind) {
  if (!seals.has(kind)) seals.set(kind, toUrl(feastSeal(kind)));
  return `<img class="pixel" data-seal="${kind}" src="${seals.get(kind)}"
    alt="${glyphs[kind] ?? ''}" width="14" height="14">`;
}

function slot(dish, kind) {
  const mark = dish ? seal(kind) : `<span class="feast-slot-empty">${glyphs[kind]}</span>`;
  const name = dish ? `<span class="feast-bar-name">${esc(dish.name)}</span>` : '';
  return `<span class="feast-slot">${mark}${name}</span>`;
}

export function feastBar({ picks, gift }, touch) {
  const pass = gift ? `${seal('give')}夹给${esc(PEOPLE[gift.to].name)}` : '';
  return `<div class="feast-bar-choices">
      筷 ${slot(picks[0], 'one')}${slot(picks[1], 'two')}
      <span class="feast-bar-gift" ${gift ? '' : 'hidden'}>${pass}</span>
    </div>
    <div class="feast-bar-actions">
      <button data-do="feastCancel">${words.cancel}</button>
      ${touch ? '' : `<button data-do="feastConfirm">${words.taste} <kbd>空格</kbd></button>`}
    </div>`;
}
