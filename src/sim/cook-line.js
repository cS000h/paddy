import { COOK_TEXT } from '../content/life-text.js';
import { FIRE_PERFECT, FIRE_QUALITY, FIRE_TWISTS } from '../content/cook-fire.js';
import { QUALITY } from '../content/recipes.js';
import { fill } from '../content/text.js';

// 出锅的一段话（沿用 0.12）：凉拌是摆上桌，其余先说火候再说出锅；头一回做、用了时令菜各添一句。
// 火候那一句照做法分开说（G-11）；掌火全中、砸了也有点意思，换那一句。
export function cookedLine(dish, first) {
  const fire = dish.perfect
    ? FIRE_PERFECT[dish.method].line
    : dish.twist
      ? FIRE_TWISTS[dish.twist].line
      : FIRE_QUALITY[dish.method]?.[dish.quality] || QUALITY[dish.quality].line;
  const values = { quality: fire, servings: dish.servings, name: dish.name };
  return (
    fill(dish.method === 'mix' ? COOK_TEXT.mix : COOK_TEXT.done, values) +
    (first ? COOK_TEXT.first : '') +
    (dish.seasonal ? COOK_TEXT.seasonal : '')
  );
}
