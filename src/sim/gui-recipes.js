// 跟桂嫂请教炖菜：她看你身上带着的东西，说说家里会做的哪几道炖菜要些什么（工位选项，cooking 插件登记）。
import { ITEMS } from '../content/items.js';
import { ENCOUNTER_WORDS as words } from '../content/encounters.js';

/** @param {{ask: Function, at: any}} c */
export function guiRecipes({ ask, at }) {
  const bag = ask('goods', at).filter(i => i.carried > 0);
  const recipes = ask('kitchen', at).recipes.filter(
    r =>
      r.method === 'stew' && r.items.length <= 3 && r.items.some(id => bag.some(i => i.id === id)),
  );
  return recipes.slice(0, 4).map(r => {
    const missing = [...r.items, ...r.spices].filter(id => !bag.some(i => i.id === id));
    return {
      key: 'recipe.' + r.name,
      group: '请教炖菜',
      label: r.name,
      line: words.recipe(
        r.name,
        [...r.items, ...r.spices].map(id => ITEMS[id].name),
        missing.map(id => ITEMS[id].name),
      ),
    };
  });
}
