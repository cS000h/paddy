import { feastDishArt } from '../art/index.js';
import { BANQUET_LINES as words } from '../content/banquet.js';
import { PEOPLE } from '../content/people.js';
import { RECIPES } from '../content/recipes.js';
import { esc } from './html.js';
import { toUrl } from './icons.js';

export const feastStamp = { text: words.taste, verb: words.taste, ok: true };
const icons = new Map();

function plate(dish) {
  const key = JSON.stringify([dish.base, dish.quality, dish.common, dish.portions, dish.left]);
  if (!icons.has(key)) {
    const items = RECIPES.find(([name]) => name === dish.base)?.[2];
    const art = feastDishArt({ ...dish, items }, dish.portions, dish.left, dish.common);
    if (icons.size >= 40) icons.delete(icons.keys().next().value);
    icons.set(key, toUrl(art));
  }
  return `<img class="pixel" src="${icons.get(key)}" alt="${esc(dish.name)}">`;
}

function detail(dish, hero) {
  if (!dish) return `<span class="feast-bar-start">${words.choose}</span>`;
  const state = !dish.left
    ? ''
    : dish.by === hero
      ? words.ownDish
      : dish.left === 1
        ? words.last
        : dish.common && dish.left === 2
          ? words.nearEmpty
          : '';
  return `${plate(dish)}<span class="feast-bar-name">${esc(dish.name)}</span>
    ${state ? `<span class="feast-bar-tag">${state}</span>` : ''}`;
}

function slot(dish) {
  return `<span class="feast-slot${dish ? ' filled' : ''}">${dish ? plate(dish) : ''}</span>`;
}

export function feastBar({ dish, picks, gift, thirsty, hero }, touch) {
  const share = gift ? plate(gift.dish) + ' → ' + esc(PEOPLE[gift.to].name) : '';
  return `<div class="feast-bar-current">
      ${detail(dish, hero)}${thirsty ? `<span class="feast-bar-tag tea">${words.tea}</span>` : ''}
    </div>
    <div class="feast-bar-choices">
      ${slot(picks[0])}${slot(picks[1])}
      ${share ? `<span class="feast-bar-gift">${share}</span>` : ''}
    </div>
    <div class="feast-bar-actions">
      <button data-do="feastCancel">${words.cancel}</button>
      ${touch ? '' : `<button data-do="feastConfirm">${words.taste} <kbd>空格</kbd></button>`}
    </div>`;
}
