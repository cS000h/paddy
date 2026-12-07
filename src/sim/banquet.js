import { BANQUET, BANQUET_COMMON, BANQUET_MENU, BANQUET_SAY } from '../content/banquet.js';
import { TEA_FEAST_SEATS } from '../content/maps/village.js';
import { PEOPLE, ON_MAP } from '../content/people.js';
import { ITEMS } from '../content/pantry.js';
import { RECIPES, QUALITY } from '../content/recipes.js';
import { STREAM, roll } from './streams.js';
import { reserveFeastPicks } from './banquet-picks.js';

export const SEATS = TEA_FEAST_SEATS.map(({ x, y, dir }) => ({ x, y, dir }));

export const seatAt = at => SEATS.findIndex(({ x, y }) => x === at?.x && y === at?.y);

export function houseTier(short, coins, tempers) {
  if (short) return null;
  const t = tempers.includes('generous')
    ? 'generous'
    : tempers.includes('stingy')
      ? 'stingy'
      : 'other';
  return coins >= BANQUET.coins[t] ? 'good' : 'plain';
}

export const banquetFresh = dish =>
  !!dish.fresh || dish.ingredients?.includes('stickyRice') === true;

export function banquetDish(w, by, dish, portions, partSizes, almanac, day) {
  return {
    id: dish.id,
    by,
    name: dish.name,
    base: dish.base,
    quality: dish.quality,
    flavor: dish.flavor ?? 1,
    fits: almanac.fits(w, dish, day),
    fresh: banquetFresh(dish),
    portions,
    left: portions,
    fulls: partSizes,
  };
}

export function homeDishes(w, who, { purse, persona, almanac }, day) {
  const dishes = ON_MAP.flatMap((id, i) => {
    const house = purse.houseOf(id);
    if (id === who || !house || purse.houseOf(who) === house) return [];
    const tier = houseTier(
      purse.short(w, house),
      purse.coins(w, house),
      persona.get(w, id).tempers,
    );
    if (!tier) return [];
    const base = BANQUET_MENU[id][tier === 'good' ? 0 : 1];
    return [houseDish(w, id, i, base, tier, almanac, day)];
  });
  return dishes;
}

function houseDish(w, id, i, base, tier, almanac, day) {
  const [, , ingredients] = RECIPES.find(([name]) => name === base);
  const n = BANQUET.housePortions;
  const full = Math.round(
    ingredients.reduce((sum, key) => sum + ITEMS[key].full, 0) * QUALITY[tier].full,
  );
  const fulls = Array.from({ length: n }, (_, k) => Math.floor(full / n) + Number(k < full % n));
  const dish = {
    id: -i - 1,
    name: base,
    base,
    quality: tier,
    flavor: tier === 'good' ? 2 : 1,
    fresh: id === 'shi',
  };
  return banquetDish(w, id, dish, n, fulls, almanac, day);
}

export function banquetMenu(w, who, services, day, festival) {
  const dishes = homeDishes(w, who, services, day);
  const common = BANQUET_COMMON[festival];
  if (!common) return dishes;
  const host = common.cooks.map(id => dishes.find(d => d.by === id)).find(Boolean) ?? dishes[0];
  const by = host?.by ?? ON_MAP.find(id => id !== who);
  const tier = host?.quality ?? 'plain';
  const pot = houseDish(w, by, ON_MAP.indexOf(by), common[tier], tier, services.almanac, day);
  return [pot, ...dishes.filter(d => d.id !== pot.id)];
}

export function isCommonDish(dish, festival) {
  const common = BANQUET_COMMON[festival];
  // 只有村中备的菜项是公锅。玩家端来同名的菜仍是独立的一盘。
  return !!common && dish.id < 0 && (dish.base === common.good || dish.base === common.plain);
}

export function banquetScore(dish, guest, player, opinion, jitter) {
  const s = BANQUET.score;
  return (
    (PEOPLE[guest].favorite === dish.base ? s.favorite : 0) +
    s.quality[dish.quality] +
    s.flavor * dish.flavor +
    (dish.fits ? s.fits : 0) +
    (dish.fresh ? s.fresh : 0) +
    (dish.by !== player ? s.villager : 0) +
    (dish.by === guest ? s.self : opinion / s.opinion) +
    jitter
  );
}

const goodHeat = dish => dish.quality === 'great' || dish.quality === 'good';

export function banquetReason(dish, guest) {
  if (dish.quality === 'raw' || dish.quality === 'burnt') return 'bad';
  if (PEOPLE[guest].favorite === dish.base) return 'favorite';
  if (dish.fresh) return 'fresh';
  if (dish.fits) return 'fits';
  return goodHeat(dish) ? 'praise' : 'plain';
}

const tastingKind = (dish, reason) =>
  reason === 'bad' ? 'bad' : goodHeat(dish) ? 'praise' : 'plain';

export function tasting(dish, guest) {
  const reason = banquetReason(dish, guest);
  const kind = tastingKind(dish, reason);
  const why =
    kind === 'praise'
      ? dish.fits || dish.fresh
        ? 'feasted'
        : 'tasted'
      : kind === 'bad'
        ? 'cool'
        : null;
  return {
    by: guest,
    name: dish.name,
    kind,
    why,
    line: BANQUET_SAY[guest][reason].replace('{dish}', dish.name),
    reason,
  };
}

/** 先排好各人的口味再落筷；中途加好感不能改变同一桌的选菜。 */
export function eatBanquet(w, table, player, playerSeat, opinion, choices) {
  const { day, dishes, seats } = table;
  const reserved = reserveFeastPicks(dishes, choices);
  const byGuest = new Map(
    seats.map(({ id }) => [
      id,
      dishes
        .map(dish => ({
          dish,
          score: banquetScore(
            dish,
            id,
            player,
            dish.by === id ? 0 : opinion.of(w, id, dish.by).value,
            (roll(w, STREAM.banquetTaste, day, ON_MAP.indexOf(id), dish.id) * 2 - 1) *
              BANQUET.score.jitter,
          ),
        }))
        .sort((a, b) => b.score - a.score || a.dish.id - b.dish.id),
    ]),
  );
  const othersDishes = dishes
    .filter(d => d.by !== player)
    .sort((a, b) => Number(b.fits) - Number(a.fits));
  const meals = Object.fromEntries(seats.map(({ id }) => [id, []]));
  const reactions = [];
  const responses = [];
  const tastes = [];
  const eaten = [];
  let firstEmpty = null;
  let favorite = null;
  function take(dish) {
    const full = dish.fulls[dish.portions - dish.left];
    dish.left--;
    const { id, by, name } = dish;
    if (dish.left === 0 && !firstEmpty) firstEmpty = { id, by, name };
    return { id, by, name, full, fits: dish.fits };
  }
  for (let i = 0; i < BANQUET.picks; i++) {
    for (const { id } of seats) {
      const offered = i === 0 && id === reserved.give?.to;
      const pick = offered
        ? { dish: reserved.use(reserved.shared) }
        : byGuest
            .get(id)
            .find(({ dish }) => reserved.free(dish) && !meals[id].some(d => d.id === dish.id));
      if (!pick) continue;
      const { dish, score } = pick;
      meals[id].push(take(dish));
      if (dish.by !== player) {
        const reason = banquetReason(dish, id);
        tastes.push({ by: id, id: dish.id, kind: tastingKind(dish, reason), reason });
        continue;
      }
      const response = tasting(dish, id);
      const { reason, ...reaction } = response;
      tastes.push({ by: id, id: dish.id, kind: reaction.kind, reason });
      responses.push(response);
      reactions.push(reaction);
      if (!favorite || score > favorite.score) favorite = { ...reaction, score };
    }
    const dish = reserved.own?.[i];
    let pick = null;
    if (playerSeat >= 0) {
      if (dish) pick = reserved.use(dish);
      else if (!reserved.own)
        pick = othersDishes.find(d => reserved.free(d) && !eaten.some(x => x.id === d.id));
    }
    if (pick) eaten.push(take(pick));
  }
  const brought = dishes.filter(d => d.by === player).length;
  return {
    result: {
      meals,
      eaten,
      reactions,
      firstEmpty,
      favorite,
      brought,
      emptyHanded: playerSeat >= 0 && !brought,
      playerSeat,
    },
    tastes,
    responses,
  };
}
