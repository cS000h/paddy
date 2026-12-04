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
    }),
  ),
  discoveries: Object.entries(known)
    .filter(([name]) => !RECIPES.some(([recipe]) => recipe === name))
    .map(([name, entry]) => ({ ...entry, name, known: true, custom: true })),
});
