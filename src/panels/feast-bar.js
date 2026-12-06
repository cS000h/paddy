import { feastSeal } from '../art/index.js';
import { BANQUET_LINES as words } from '../content/banquet.js';
import { PEOPLE } from '../content/people.js';
import { esc } from './html.js';
import { toUrl } from './icons.js';

export const feastStamp = { text: words.taste, verb: words.taste, ok: true };
const seals = new Map();
const glyphs = { one: '一', two: '二', give: '让' };

function seal(kind, solid) {
  const key = kind + ':' + solid;
  if (!seals.has(key)) seals.set(key, toUrl(feastSeal(kind, solid)));
  return `<img class="pixel" data-seal="${kind}" data-solid="${solid}"
    src="${seals.get(key)}" alt="${glyphs[kind]}" width="14" height="14">`;
}

function slot(dish, kind) {
  return `<span class="feast-slot">${seal(kind, !!dish)}
    ${dish ? `<span class="feast-bar-name">${esc(dish.name)}</span>` : ''}</span>`;
}

export function feastBar({ picks, gift }, touch) {
  return `<div class="feast-bar-choices">
      筷 ${slot(picks[0], 'one')}${slot(picks[1], 'two')}
      <span class="feast-bar-gift">${seal('give', !!gift)}
        ${gift ? '→' + esc(PEOPLE[gift.to].name) : ''}</span>
    </div>
    <div class="feast-bar-actions">
      <button data-do="feastCancel">${words.cancel}</button>
      ${touch ? '' : `<button data-do="feastConfirm">${words.taste} <kbd>空格</kbd></button>`}
    </div>`;
}
