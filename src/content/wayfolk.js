// 路人是画面上的乡邻，不是存档里的过客；入口和事由点都避开交互物件。
import { MARKET_CLOSE_MINUTE } from './fair-crowd.js';
import { outfitLook } from './wardrobe.js';

/** @typedef {'morning' | 'day' | 'evening'} Hour */
/** @typedef {'field' | 'wash' | 'water' | 'rest' | 'home' | 'shelter'} Reason */
/** @typedef {'up' | 'down' | 'left' | 'right'} Direction */
/**
 * @param {number} x
 * @param {number} y
 * @param {Reason} reason
 * @param {Direction} dir
 * @param {'stand' | 'raise' | 'strike'} pose
 * @param {number[]} seconds
 * @param {Hour[]} hours
 * @param {{ cover?: boolean, ware?: string }} [extra]
 */
const stop = (x, y, reason, dir, pose, seconds, hours, extra = {}) => ({
  x,
  y,
  reason,
  dir,
  pose,
  seconds,
  hours,
  cover: false,
  ware: null,
  ...extra,
});

/** @param {number} x @param {number} y */
const gate = (x, y) => ({ x, y });
/** @type {Hour[]} */
const allDay = ['morning', 'day', 'evening'];

export const WAYFOLK = {
  creek: {
    gates: [gate(0, 15), gate(27, 15), gate(12, 4)],
    count: [2, 4, 2],
    stops: [
      // 溪岸洗衣、用水罐提水，桥上望水，傍晚沿路回家。
      stop(18, 13, 'wash', 'right', 'strike', [3, 5], ['morning', 'day']),
      stop(23, 13, 'water', 'left', 'raise', [3, 5], ['morning'], { ware: 'claypot_held' }),
      stop(21, 14, 'rest', 'up', 'stand', [4, 7], allDay),
      stop(17, 11, 'shelter', 'down', 'stand', [3, 5], allDay, { cover: true }),
      stop(9, 14, 'home', 'left', 'stand', [2, 4], allDay),
      stop(24, 13, 'home', 'right', 'stand', [2, 4], allDay),
      stop(24, 17, 'shelter', 'left', 'stand', [2, 5], allDay, { cover: true }),
    ],
  },
  tea: {
    gates: [gate(0, 15), gate(27, 15), gate(14, 19)],
    count: [1, 3, 2],
    stops: [
      stop(18, 13, 'rest', 'up', 'raise', [5, 8], allDay, { ware: 'bowl_held' }),
      stop(8, 15, 'rest', 'up', 'stand', [5, 8], allDay),
      stop(19, 16, 'field', 'down', 'stand', [3, 5], ['morning', 'day']),
      stop(23, 14, 'home', 'right', 'stand', [2, 4], allDay),
      stop(24, 6, 'shelter', 'down', 'stand', [3, 6], allDay, { cover: true }),
      stop(10, 7, 'shelter', 'left', 'stand', [3, 6], allDay, { cover: true }),
    ],
  },
  river: {
    gates: [gate(0, 15), gate(12, 5), gate(22, 15)],
    count: [1, 3, 2],
    stops: [
      stop(18, 14, 'rest', 'right', 'stand', [5, 8], allDay),
      stop(11, 14, 'field', 'right', 'stand', [3, 4], ['morning', 'day']),
      stop(6, 17, 'shelter', 'down', 'stand', [3, 6], allDay, { cover: true }),
      stop(4, 6, 'shelter', 'down', 'stand', [3, 6], allDay, { cover: true }),
      stop(7, 15, 'home', 'left', 'stand', [2, 4], allDay),
      stop(21, 15, 'home', 'right', 'stand', [2, 4], allDay),
    ],
  },
  hill: {
    gates: [gate(0, 15), gate(27, 15), gate(12, 19)],
    count: [1, 3, 1],
    stops: [
      stop(9, 12, 'field', 'up', 'stand', [3, 5], ['morning', 'day']),
      stop(13, 7, 'rest', 'up', 'stand', [4, 7], allDay),
      stop(13, 6, 'shelter', 'up', 'stand', [3, 6], allDay, { cover: true }),
      stop(12, 6, 'shelter', 'up', 'stand', [3, 6], allDay, { cover: true }),
      stop(18, 15, 'home', 'right', 'stand', [2, 4], allDay),
      stop(10, 15, 'home', 'left', 'stand', [2, 4], allDay),
    ],
  },
};

export const WAYFOLK_RULES = {
  morningEnd: 9 * 60,
  eveningAt: 16 * 60,
  close: MARKET_CLOSE_MINUTE,
  wetScale: 0.5,
  fairLess: 1,
  guestChance: 0.3,
  speed: 44,
  fade: 500,
  betweenArrivals: 650,
  wetStay: 0.5,
  every: [28, 46],
  hear: 4,
};

export const WAYFOLK_WEIGHTS = {
  morning: { field: 9, wash: 9, water: 9, rest: 2, home: 1, shelter: 1 },
  day: { field: 2, wash: 2, water: 2, rest: 9, home: 1, shelter: 1 },
  evening: { field: 1, wash: 1, water: 1, rest: 2, home: 9, shelter: 1 },
};

export const WAYFOLK_LOOKS = {
  local: [
    outfitLook('hero', 'field', 'crop'),
    outfitLook('hero', 'cook', 'bun'),
    outfitLook('hero', 'tea', 'knot'),
    outfitLook('hero', 'bamboo', 'short'),
    outfitLook('hero', 'plum', 'sidebun'),
  ],
  guest: [outfitLook('hero', 'denim', 'cap'), outfitLook('hero', 'dungarees', 'pony')],
};

export const WAYFOLK_TALK = {
  local: '路过的乡邻',
  guest: '赶路人',
  field: ['趁早凉快，往地边去。', '路还早，慢慢走。'],
  wash: ['趁早来洗衣。', '洗完就回去。'],
  water: ['打点水带回去。', '水满了，得慢点走。'],
  rest: ['在这儿歇歇脚。', '在水边站一会儿也好。'],
  home: ['不赶了，慢慢往回走。', '趁看得清，再走一小段。'],
  shelter: ['地滑，落脚慢些。', '找个干处歇一歇。'],
};
