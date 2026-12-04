import { ITEMS, kindOf } from '../content/pantry.js';
import { BOOK_RECIPES } from '../content/books.js';
import { RECIPES } from '../content/recipes.js';

// 旧档已经记了自配菜的名字和次数，但没存配料；照实列入册，不提供“照着做”。
export const cookbook = (known, hidden) => ({
  recipes: RECIPES.filter(([name]) => !hidden.includes(name)).map(
    ([name, method, items, spices = []]) => ({
      name,
      method,
      items,
      spices,
      ...known[name],
      known: Object.hasOwn(known, name),
      learned: Object.hasOwn(BOOK_RECIPES, name),
    }),
  ),
  discoveries: Object.entries(known)
    .filter(([name]) => !RECIPES.some(([recipe]) => recipe === name))
    .map(([name, entry]) => ({ ...entry, name, known: true, custom: true })),
});

export function cookingProgress(known, reach) {
  const pantry = new Set(
    Object.keys(ITEMS)
      .filter(item => ITEMS[item].cook && reach(item) > 0)
      .map(kindOf),
  );
  return [...pantry].map(item => {
    const using = RECIPES.filter(([, , ingredients]) => ingredients.includes(item));
    const done = using.filter(([name]) => Object.hasOwn(known, name)).length;
    return { item, done, more: using.length > done };
  });
}

export function playerCookPreview(meal, known, hidden) {
  const tried =
    Object.hasOwn(known, meal.base) ||
    (Object.hasOwn(BOOK_RECIPES, meal.base) && !hidden.includes(meal.base));
  const tips = meal.notes.filter(note =>
    /^(切块|切丝|切片|黄酒去腥)[:： ]|火候好拿捏些$/.test(note),
  );
  return { ok: true, ...meal, known: tried, tried, tips };
}
