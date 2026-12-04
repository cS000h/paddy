// 旧档过了秋收，按石伯独自收的进度补齐；不给玩家凭空添稻把。不改既有菜地。
export function migratePaddy(state) {
  const w = state.world;
  w.meta.version = 54;
  const day = ((w.clock.day - 1) % 56) + 1;
  w.paddy = {
    year: Math.floor((w.clock.day - 1) / 56) + 1,
    cut: [39, 40, 41, 42].map(d => (d <= day ? 'shi' : null)),
    sheaves: {},
    helped: 0,
    level: 12,
    gate: null,
    off: 0,
    dryDays: 0,
    flooded: false,
    cooked: false,
  };
  return state;
}
