import { ITEMS, kindOf } from '../content/pantry.js';
import { QUALITY, RECIPES } from '../content/recipes.js';
import { NARRATE_LIMITS } from '../content/voice/rules.js';
import {
  CRITIQUE_LINES,
  FLAVOR_WORDS,
  METHOD_WORDS,
  THOUGHT_LINES,
} from '../content/voice/stove.js';
import { fill } from '../content/text.js';
import { dishName } from './cuisine-name.js';

const lookup = id => ITEMS[id];
const names = ids => ids.map(id => ITEMS[id].name);
const genres = { critique: 'dishCritique', thought: 'stoveThought', alias: 'newDishName' };
const recipeNames = new Set(RECIPES.map(([name]) => name));

function item(dish, speaker, kind, facts, allowed, fallback) {
  const genre = genres[kind];
  const key = ['dish', dish.day, dish.pot ?? dish.id, kind].join('.');
  return { key, genre, speaker, facts, limit: NARRATE_LIMITS[genre], allowed, fallback };
}

function direction(dish, known, hidden, stocked, salt) {
  const { ingredients, method, spices } = dish;
  const variants = [];
  const add = (kind, word, parts, way = method, seasoning = spices) => {
    if (way === 'mix' && !parts.every(id => ITEMS[id].tags.includes('raw'))) return;
    const next = dishName(parts, way, lookup, seasoning, hidden, dish.cut);
    if (next.name !== dish.base && !Object.hasOwn(known, next.name)) {
      variants.push({ kind, word, named: next.named });
    }
  };
  for (const id of new Set(stocked.filter(id => ITEMS[id].cook).map(kindOf))) {
    if (ingredients.includes(id)) continue;
    for (const old of ingredients.length > 1 ? ingredients : [])
      add(
        'swap',
        ITEMS[id].name,
        ingredients.map(part => (part === old ? id : part)),
      );
    if (ingredients.length < 3) add('add', ITEMS[id].name, [...ingredients, id]);
  }
  for (const [way, word] of Object.entries(METHOD_WORDS))
    if (way !== method) add('method', word, ingredients, way);
  if (spices.length < 2) {
    for (const id of stocked)
      if (ITEMS[id].kind === 'spice' && id !== 'salt' && !spices.includes(id))
        add('spice', ITEMS[id].name, ingredients, method, [...spices, id]);
  }
  const named = variants.filter(row => row.named);
  const candidates = named.length ? named : variants;
  for (const kind of ['add', 'spice', 'method', 'swap']) {
    const options = candidates.filter(row => row.kind === kind);
    if (options.length) return options[salt % options.length];
  }
}

export function aliasItem(dish, speaker, first) {
  const ordinary = dish.base;
  if (!first || dish.named || recipeNames.has(ordinary) || [...ordinary].length > 6) return null;
  const ingredients = names([...dish.ingredients, ...dish.spices]);
  const method = METHOD_WORDS[dish.method];
  return item(
    dish,
    speaker,
    'alias',
    { ordinary, ingredients, method, fresh: !!dish.fresh },
    [...new Set([ordinary, ...ingredients, method])],
    ordinary,
  );
}

export function stoveTalk(dish, { speaker, known, hidden, stocked, seed, fits }) {
  const first = known[dish.base]?.times === 1 && known[dish.base]?.first === dish.day;
  const ingredients = names([...dish.ingredients, ...dish.spices]);
  const method = METHOD_WORDS[dish.method];
  const facts = {
    菜名: dish.name,
    用料: ingredients,
    做法: method,
    火候: QUALITY[dish.quality].name,
    火候说法: QUALITY[dish.quality].line,
    滋味: FLAVOR_WORDS[dish.flavor] ?? FLAVOR_WORDS[1],
    ...(fits ? { 应景: '正合今天的节令' } : {}),
    ...(dish.fresh ? { 新米: '用了今年的新米' } : {}),
    ...(first ? { 头一回: '头一回做这道菜' } : {}),
  };
  const salt = (seed ^ Math.imul(dish.day, 2654435761) ^ (dish.pot ?? dish.id)) >>> 0;
  const next = direction(dish, known, hidden, stocked, salt);
  const fallback = CRITIQUE_LINES[dish.quality][Number(fits)];
  return {
    critique: item(
      dish,
      speaker,
      'critique',
      facts,
      [...new Set([dish.name, ...ingredients, method])],
      fallback,
    ),
    thought: next
      ? item(
          dish,
          speaker,
          'thought',
          { direction: next.kind, word: next.word },
          [next.word],
          fill(THOUGHT_LINES[next.kind][salt % 2], next),
        )
      : null,
    alias: aliasItem(dish, speaker, first),
  };
}
