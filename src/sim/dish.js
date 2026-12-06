import { is } from '../kernel/schema.js';
import { ITEMS } from '../content/items.js';
import { BUFFS } from '../content/body.js';
import { METHODS, QUALITY, CUTS } from '../content/recipes.js';
import { FEASTS } from '../content/almanac.js';
import { FIRE_TWISTS } from '../content/cook-fire.js';
/** 一份饭菜在行囊里占几格：带汤的（煮的）要两格，免得洒了。 */
export const dishSize = d => (d.method === 'stew' ? 2 : 1);

import { dateOf } from '../content/calendar.js';

/** 第几天是哪个节令（第一年的拜年不过）。 */
export function feastOn(day) {
  const d = dateOf(day);
  return (
    Object.keys(FEASTS).find(
      id =>
        FEASTS[id].season === d.season &&
        FEASTS[id].day === d.dayOfSeason &&
        d.year >= (FEASTS[id].from || 1),
    ) || null
  );
}

export function fitsFestival(dish, day) {
  const def = FEASTS[feastOn(day)];
  return !!(def?.dishes?.includes(dish.base) || (def?.newRice && dish.fresh));
}

// 一桌只给一回节令心情，不改变饭菜原有的增益。
export function festiveMeal(w, who, dishes, compute, body) {
  const festival = compute.run('meal.fits', { w, dishes }, { value: null }).value;
  if (!festival) return {};
  body.mood(w, who, 2, festival + '吃得应景');
  return { fits: true };
}

// 家里的菜和端在身上的菜共用同一份校验。
export const validDish = d =>
  is.obj(d) &&
  is.int(d.id, 1) &&
  is.str(d.name, 40) &&
  is.str(d.base, 40) &&
  (d.cut === null || Object.hasOwn(CUTS, d.cut)) &&
  is.int(d.day, 1) &&
  is.int(d.full, 0, 100) &&
  is.int(d.energy, 0, 100) &&
  is.int(d.uses, 1, 99) &&
  Object.hasOwn(BUFFS, d.buff) &&
  Object.hasOwn(METHODS, d.method) &&
  Object.hasOwn(QUALITY, d.quality) &&
  is.arr(d.ingredients, 3) &&
  d.ingredients.length > 0 &&
  d.ingredients.every(k => ITEMS[k]?.cook) &&
  is.arr(d.spices, 2) &&
  d.spices.every(k => ITEMS[k]?.kind === 'spice') &&
  is.int(d.water, -20, 20) &&
  is.int(d.tasteMood, -3, 3) &&
  typeof d.seasonal === 'boolean' &&
  (d.twist === undefined || Object.hasOwn(FIRE_TWISTS, d.twist)) &&
  (d.flavor === undefined || is.int(d.flavor, 1, 3)) &&
  (d.fresh === undefined || d.fresh === true) &&
  (d.pot === undefined || is.int(d.pot, 1)) &&
  // 连锅端着、连锅摆在桌上的几份（同一锅一起占一个手位）
  (d.whole === undefined || d.whole === true);
