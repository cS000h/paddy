// 口数只来自端口的宴席事实。重放不会重新发命令，也不重新决定菜是谁吃的。
export function feastBites(result, guests, hero) {
  const rounds = Math.max(result.eaten.length, ...guests.map(id => result.meals[id]?.length || 0));
  const reactions = [...result.reactions];
  return Array.from({ length: rounds }, (_, round) =>
    [...guests.map(id => [id, result.meals[id]?.[round]]), [hero, result.eaten[round]]]
      .filter(([, meal]) => meal)
      .map(([who, meal]) => {
        const i = reactions.findIndex(
          r =>
            r.by === who && (r.given ? r.id === meal.id : meal.by === hero && r.name === meal.name),
        );
        return { who, id: meal.id, reaction: i < 0 ? null : reactions.splice(i, 1)[0] };
      }),
  ).flat();
}

export function feastPortions(dishes, bites, count) {
  const remaining = new Map(dishes.map(d => [d.id, d.portions]));
  for (const bite of bites.slice(0, count)) {
    if (remaining.has(bite.id)) remaining.set(bite.id, Math.max(0, remaining.get(bite.id) - 1));
  }
  return dishes.map(d => ({ ...d, left: remaining.get(d.id) }));
}
