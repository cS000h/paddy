import { is } from '../kernel/schema.js';
import { BANQUET } from '../content/banquet.js';
import { PEOPLE, ON_MAP } from '../content/people.js';
import { QUALITY } from '../content/recipes.js';

const flag = x => typeof x === 'boolean';
const person = x => typeof x === 'string' && Object.hasOwn(PEOPLE, x);
const dishId = x => is.int(x, -ON_MAP.length) && x !== 0;
const named = x => is.obj(x) && dishId(x.id) && person(x.by) && is.str(x.name, 40);
const full = x => is.int(x, 0, 100);
const course = x => named(x) && full(x.full) && flag(x.fits);
const dish = x =>
  named(x) &&
  is.str(x.base, 40) &&
  Object.hasOwn(QUALITY, x.quality) &&
  is.int(x.flavor, 1, 3) &&
  flag(x.fits) &&
  flag(x.fresh) &&
  is.int(x.portions, 1, BANQUET.housePortions) &&
  is.int(x.left, 0, x.portions) &&
  Array.isArray(x.fulls) &&
  x.fulls.length === x.portions &&
  x.fulls.every(full);
const line = x =>
  is.obj(x) &&
  is.str(x.name, 40) &&
  ['praise', 'plain', 'bad'].includes(x.kind) &&
  [null, 'feasted', 'tasted', 'cool'].includes(x.why) &&
  is.str(x.line, 175);
const reaction = x => line(x) && ON_MAP.includes(x.by);
const seat = x => is.int(x, 0, 7);
const result = x =>
  is.obj(x) &&
  is.obj(x.meals) &&
  Object.entries(x.meals).every(
    ([id, choices]) =>
      ON_MAP.includes(id) && is.arr(choices, BANQUET.picks) && choices.every(course),
  ) &&
  is.arr(x.eaten, BANQUET.picks) &&
  x.eaten.every(course) &&
  is.arr(x.reactions, ON_MAP.length * BANQUET.picks) &&
  x.reactions.every(reaction) &&
  (x.firstEmpty === null || named(x.firstEmpty)) &&
  (x.favorite === null || (reaction(x.favorite) && Number.isFinite(x.favorite.score))) &&
  is.int(x.brought, 0, BANQUET.playerDishes) &&
  flag(x.emptyHanded) &&
  (x.playerSeat === -1 || seat(x.playerSeat));

export const emptyBanquet = () => ({
  day: 0,
  dishes: [],
  seats: [],
  sat: false,
  done: false,
  said: {},
  result: null,
});

export const validBanquet = x =>
  (is.obj(x) &&
    is.int(x.day, 0) &&
    is.arr(x.dishes, ON_MAP.length + BANQUET.playerDishes) &&
    x.dishes.every(dish) &&
    new Set(x.dishes.map(d => d.id)).size === x.dishes.length &&
    is.arr(x.seats, ON_MAP.length) &&
    x.seats.every(s => is.obj(s) && ON_MAP.includes(s.id) && seat(s.seat)) &&
    new Set(x.seats.map(s => s.id)).size === x.seats.length &&
    new Set(x.seats.map(s => s.seat)).size === x.seats.length &&
    flag(x.sat) &&
    flag(x.done) &&
    is.obj(x.said) &&
    Object.entries(x.said).every(([id, say]) => ON_MAP.includes(id) && line(say)) &&
    (x.done
      ? result(x.result) && x.sat === x.result.playerSeat >= 0
      : x.result === null && !x.sat) &&
    (x.day > 0 ||
      (!x.dishes.length && !x.seats.length && !x.done && !Object.keys(x.said).length))) ||
  'banquet';
