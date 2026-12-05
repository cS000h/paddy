export const RECENT = {
  55(state) {
    state.world.meta.version = 56;
    state.world.narrate = { day: 0, mine: [], news: [], book: [], told: {}, tea: false };
    return state;
  },
  54(state) {
    // v54 的旧档还没摆过长桌；当天若正逢秋社，规则照今天的时间接着开席。
    const w = state.world;
    w.meta.version = 55;
    w.banquet = { day: 0, dishes: [], seats: [], sat: false, done: false, said: {}, result: null };
    return state;
  },
};
