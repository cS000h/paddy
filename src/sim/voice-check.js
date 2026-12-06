import { PEOPLE } from '../content/people.js';
import { MAPS } from '../content/maps/index.js';
import { PLACE_WORDS } from '../content/deeds.js';
import { RECIPES } from '../content/recipes.js';
import { ITEMS } from '../content/pantry.js';
import { FEASTS } from '../content/almanac.js';
import { TERM_NAMES } from '../content/calendar.js';
import { NARRATE_BANNED, NARRATE_CLAUSE, NARRATE_LIMITS } from '../content/voice/rules.js';

import { STOVE_ACTIONS } from '../content/voice/stove.js';

export const knownVoiceEntities = [
  ...Object.entries(PEOPLE)
    .filter(([id]) => id !== 'hero')
    .map(([, person]) => person.name),
  ...Object.values(MAPS).map(map => map.name),
  ...Object.values(PLACE_WORDS),
  ...RECIPES.map(([name]) => name),
];

export const voiceCatalog = [
  ...new Set([
    ...knownVoiceEntities,
    ...[...Object.values(ITEMS), ...Object.values(FEASTS)]
      .map(({ name }) => name)
      .filter(name => [...name].length >= 2),
    ...TERM_NAMES,
  ]),
];

const spacesAndPunctuation = /[\s\p{P}]/gu;
const sentenceEnd = /[，、。！？；：,.!?;:…—]/u;
const unsupported = new RegExp(
  String.raw`[\r\n\p{N}\p{Script=Latin}\p{Extended_Pictographic}` +
    String.raw`\p{Regional_Indicator}\uFE0F\u20E3\p{Pi}\p{Pf}\p{Ps}\p{Pe}"']`,
  'u',
);
const size = text => [...text.replace(spacesAndPunctuation, '')].length;

function extraEntity(text, allowed, catalog) {
  const terms = [...new Set([...allowed, ...catalog])].filter(Boolean);
  terms.sort((a, b) => b.length - a.length);
  const permitted = new Set(allowed);
  for (let i = 0; i < text.length;) {
    const entity = terms.find(term => text.startsWith(term, i));
    if (!entity) {
      i++;
      continue;
    }
    // 长菜名优先，否则青菜蛋炒饭会被当成一次蛋炒饭的越界。
    if (!permitted.has(entity)) return entity;
    i += entity.length;
  }
  return null;
}

const stoveWords = [
  ...Object.values(ITEMS)
    .filter(item => item.cook || item.kind === 'spice')
    .map(item => item.name),
  ...STOVE_ACTIONS,
];
const recipeNames = new Set(RECIPES.map(([name]) => name));
const GENRE_CHECKS = {
  stoveThought(item, text) {
    const entity = extraEntity(text, item.allowed, stoveWords);
    return entity ? { ok: false, reason: 'entity', entity } : { ok: true };
  },
  newDishName(item, text) {
    const { ordinary, ingredients, method } = item.facts ?? {};
    const clues = [...(Array.isArray(ingredients) ? ingredients : []), method]
      .filter(word => typeof word === 'string')
      .join('');
    const valid =
      typeof ordinary === 'string' &&
      /^[\p{Script=Han}]{1,6}$/u.test(text) &&
      !text.includes('〇') &&
      text !== ordinary &&
      !recipeNames.has(text) &&
      [...text].some(char => clues.includes(char));
    return valid ? { ok: true } : { ok: false, reason: 'dish_name' };
  },
};

export function checkNarration(
  /** @type {{genre: string, limit: number, allowed: string[], facts?: any}} */ item,
  /** @type {unknown} */ text,
  catalog = voiceCatalog,
) {
  if (
    !item ||
    typeof item.genre !== 'string' ||
    !Object.hasOwn(NARRATE_LIMITS, item.genre) ||
    !Array.isArray(item.allowed) ||
    !item.allowed.every(name => typeof name === 'string') ||
    !Number.isInteger(item.limit) ||
    item.limit < 1 ||
    item.limit > NARRATE_LIMITS[item.genre]
  )
    return { ok: false, reason: 'invalid_item' };
  if (typeof text !== 'string' || !size(text)) return { ok: false, reason: 'empty' };
  if (unsupported.test(text)) return { ok: false, reason: 'characters' };
  if (size(text) > item.limit) return { ok: false, reason: 'too_long' };
  if (text.split(sentenceEnd).some(part => size(part) > NARRATE_CLAUSE)) {
    return { ok: false, reason: 'clause_too_long' };
  }
  if (NARRATE_BANNED.some(word => text.includes(word))) return { ok: false, reason: 'banned_word' };
  const entity = extraEntity(text, item.allowed, catalog);
  if (entity) return { ok: false, reason: 'entity', entity };
  return GENRE_CHECKS[item.genre]?.(item, text) ?? { ok: true };
}

export const narrate = Object.freeze({ check: checkNarration });
