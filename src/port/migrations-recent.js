// 冻结 v56 的性情表顺序；迁移不读现行 content。
const V56_PAIRS = [
  ['diligent', 'lazy'],
  ['generous', 'stingy'],
  ['gregarious', 'shy'],
  ['honest', 'sly'],
  ['calm', 'hasty'],
  ['brave', 'craven'],
  ['content', 'ambitious'],
  ['trusting', 'paranoid'],
];

const V56_LOOKS = {
  peddler: 'hero/field/crop/0',
  healer: 'hero/tea/knot/2',
  scholar: 'hero/feast/tail/2',
  grocer: 'hero/cook/bun/2',
  carpenter: 'hero/rain/plain/0',
  matchmaker: 'hero/winter/braid/3',
};

function v56Tempers(id) {
  const h = [...id].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);
  return [0, 3, 5].map((step, i) => V56_PAIRS[(h + step) % 8][(h >> (i + 3)) & 1]);
}

export const RECENT = {
  57(state) {
    const { world } = state;
    world.meta.version = 58;
    for (const h of Object.values(world.hopes)) {
      Object.assign(h, {
        kind: 'custom',
        params: {},
        round: h.state === 'idle' && h.since === 0 ? 0 : 1,
        playerN: 0,
        gifted: false,
        capDay: 0,
        caps: {},
        mark: 0,
      });
    }
    return state;
  },
  56(state) {
    const { world } = state;
    const { visitors } = world;
    world.meta.version = 57;
    const numbers = new Map();
    let nextNo = 8;
    for (const v of [...visitors.active, ...visitors.book]) {
      if (!numbers.has(v.id)) numbers.set(v.id, nextNo++);
      Object.assign(v, { no: numbers.get(v.id), tempers: v56Tempers(v.id) });
    }
    for (const v of visitors.active) Object.assign(v, { stress: 0, about: '', aboutAi: false });
    for (const b of visitors.book) {
      b.look = visitors.active.find(v => v.id === b.id)?.look ?? V56_LOOKS[b.role];
    }
    visitors.nextNo = nextNo;
    visitors.slots = [];
    return state;
  },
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
