import { BANQUET, BANQUET_LINES } from '../content/banquet.js';

export function validateFeastPicks({ dishes }, player, guests, picks, give) {
  if (
    picks !== undefined &&
    (!Array.isArray(picks) ||
      picks.length === 0 ||
      picks.length > BANQUET.picks ||
      !picks.every(Number.isInteger) ||
      new Set(picks).size !== picks.length)
  )
    return BANQUET_LINES.picks;
  if (
    give !== undefined &&
    (!give || !Number.isInteger(give.id) || !guests.some(g => g.id === give.to))
  )
    return BANQUET_LINES.share;

  const needed = new Map((picks ?? []).map(id => [id, 1]));
  if (give) needed.set(give.id, (needed.get(give.id) ?? 0) + 1);
  for (const [id, n] of needed) {
    const dish = dishes.find(d => d.id === id);
    if (!dish || dish.left < n || dish.by === player) return BANQUET_LINES.portion;
  }
  return '';
}

// 先留好选中的份量，按原来的顺序落筷，不能让先动筷的村民抢走选中的菜。
/** @param {{picks?: number[], give?: {to: string, id: number}}} [choices] */
export function reserveFeastPicks(dishes, choices) {
  const { picks, give } = choices ?? {};
  const own = picks?.map(id => dishes.find(d => d.id === id));
  const shared = give ? dishes.find(d => d.id === give.id) : null;
  const left = new Map();
  for (const dish of [...(own ?? []), ...(shared ? [shared] : [])])
    left.set(dish.id, (left.get(dish.id) ?? 0) + 1);
  return {
    own,
    shared,
    give,
    free: dish => dish.left > (left.get(dish.id) ?? 0),
    use(dish) {
      left.set(dish.id, left.get(dish.id) - 1);
      return dish;
    },
  };
}
