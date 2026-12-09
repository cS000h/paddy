// 路人是画面上的乡邻，不是存档里的过客。落脚点选在路边空格，避开路牌和工位。
import { MARKET_CLOSE_MINUTE } from './fair-crowd.js';
import { outfitLook } from './wardrobe.js';

export const WAYFOLK = {
  creek: {
    stops: [
      [7, 15],
      [10, 14],
      [13, 15],
      [16, 14],
      [21, 15],
      [24, 15],
    ],
    count: [2, 4, 2],
  },
  tea: {
    stops: [
      [7, 15],
      [10, 14],
      [13, 15],
      [17, 14],
      [20, 15],
      [22, 14],
    ],
    count: [1, 3, 2],
  },
  river: {
    stops: [
      [7, 14],
      [10, 15],
      [12, 12],
      [14, 15],
      [18, 14],
    ],
    count: [1, 3, 2],
  },
  hill: {
    stops: [
      [7, 15],
      [10, 15],
      [12, 13],
      [15, 15],
      [18, 15],
    ],
    count: [1, 3, 1],
  },
};

export const WAYFOLK_RULES = {
  morningEnd: 9 * 60,
  eveningAt: 16 * 60,
  close: MARKET_CLOSE_MINUTE,
  wetScale: 0.5,
  fairLess: 1,
  guestChance: 0.3, // 每张图抽一次；有外乡人也只占一个位置。
  speed: 32,
  fade: 500,
  linger: [3, 8],
  every: [28, 46],
  hear: 4,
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
  local: {
    name: '路过的乡邻',
    morning: ['早啊，趁凉快走两步。', '慢慢走，别踩着露水。'],
    day: ['走累了就歇歇脚。', '这边树荫里好走。'],
    evening: ['不赶了，慢慢往回走。', '趁看得清，再走一小段。'],
    wet: ['地滑，落脚慢些。', '找片檐下避一避吧。'],
  },
  guest: {
    name: '赶路人',
    morning: ['趁早走，路上凉快。', '我沿这条路再走走。'],
    day: ['借道，您慢走。', '我歇会儿脚，再往前走。'],
    evening: ['天色暗了，得走稳些。', '不多留了，我接着赶路。'],
    wet: ['先找个干处，再往前赶。', '石头上的水滑，您当心。'],
  },
};
