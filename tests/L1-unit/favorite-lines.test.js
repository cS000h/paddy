// L1 内容表：爱吃什么只在饭点、茶摊、别人提起和送食材时露出来。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FAVORITE_MEALS,
  atFavoriteMeal,
  FAVORITE_MENTIONS,
  FAVORITE_TEA,
  FAVORITE_INGREDIENT,
  FAVORITE_INGREDIENT_HOME,
} from '../../src/content/favorite-lines.js';
import { PEOPLE, ON_MAP } from '../../src/content/people.js';
import { RECIPES } from '../../src/content/recipes.js';
import { CROPS } from '../../src/content/items.js';
import { favoriteDue } from '../../src/sim/talk.js';

test('饭点只有晌午和傍晚两段，别的时候不算', () => {
  assert.deepEqual(
    FAVORITE_MEALS.map(([from, to]) => [from, to]),
    [
      [11 * 60, 13 * 60],
      [17 * 60, 19 * 60],
    ],
  );
  for (const minute of [10 * 60 + 59, 11 * 60, 12 * 60 + 59, 17 * 60, 18 * 60 + 59]) {
    const want = (minute >= 660 && minute < 780) || (minute >= 1020 && minute < 1140);
    assert.equal(atFavoriteMeal(minute), want, String(minute));
  }
  for (const minute of [0, 6 * 60, 10 * 60 + 59, 13 * 60, 16 * 60, 19 * 60, 20 * 60])
    assert.equal(atFavoriteMeal(minute), false, String(minute));
});

test('六个人的口味表都有人名和菜名，别人提起和茶摊闲话各有一句', () => {
  for (const id of ON_MAP) {
    const person = PEOPLE[id];
    const recipe = RECIPES.find(r => r[0] === person.favorite);
    assert.ok(recipe, person.favorite + ' 应当在菜谱里');
    assert.ok(recipe[2].length > 0, person.favorite + ' 应当有食材');
    assert.match(FAVORITE_MENTIONS[id], new RegExp(person.favorite));
    assert.match(FAVORITE_MENTIONS[id], new RegExp(person.name));
    assert.match(FAVORITE_TEA[id], new RegExp(person.favorite));
    assert.match(FAVORITE_TEA[id], new RegExp(person.name));
    assert.match(FAVORITE_INGREDIENT[id]('食材'), new RegExp(person.favorite));
  }
  // 自家种的菜正好是料的两个人，接在「自己种的」后面那句也要点出菜名
  for (const [id, line] of Object.entries(FAVORITE_INGREDIENT_HOME)) {
    assert.ok(ON_MAP.includes(id));
    assert.match(line, new RegExp(PEOPLE[id].favorite));
  }
  // 这两样确实可能自家种出来，别的菜不靠这句
  for (const id of Object.keys(FAVORITE_INGREDIENT_HOME)) {
    const recipe = RECIPES.find(r => r[0] === PEOPLE[id].favorite);
    assert.ok(recipe[2].some(item => Object.values(CROPS).some(crop => crop.produce === item)));
  }
});

test('饭点才轮到自己说：熟了、没说过、在晌午或傍晚', () => {
  const base = { rel: 1, minute: 12 * 60 };
  assert.equal(favoriteDue('shi', base, false), true);
  assert.equal(favoriteDue('shi', base, true), false, '说过了就不再重复');
  assert.equal(favoriteDue('shi', { ...base, rel: 0 }, false), false, '还不认识');
  assert.equal(favoriteDue('shi', { ...base, minute: 10 * 60 }, false), false, '寻常上午');
  assert.equal(favoriteDue('shi', { ...base, minute: 18 * 60 }, false), true);
  assert.equal(favoriteDue('shi', { ...base, minute: 20 * 60 }, false), false, '入夜');
});
