// 黄省曾《理生玉镜稻品》：中秋稻与小娘糯，都「四月种、八月熟」。
// 稻作和相关灶台物品用字：蘖、糠、掼、糍、秫、粳、孕、署、酿。
export const PADDY = Object.freeze({
  map: 'yard',
  north: 19,
  south: 25,
  strips: [
    { left: 24, right: 26, variety: 'glutinous' },
    { left: 27, right: 28, variety: 'glutinous' },
    { left: 29, right: 31, variety: 'japonica' },
    { left: 32, right: 34, variety: 'japonica' },
  ],
  bucket: { x: 23, y: 13 },
  gate: { x: 29, y: 26 },
  mortar: { x: 23, y: 14 },
  // 日历把一年压成 56 天。水的好坏只影响品相，不能断掉秋社的新米。
  days: { seedling: 15, tillering: 20, drying: 25, heading: 27, filling: 32, ripe: 36, shi: 39 },
  stages: {
    fallow: { label: '休耕', water: null },
    nursery: { label: '育秧', water: null },
    seedling: { label: '秧苗', water: [10, 22] },
    tillering: { label: '分蘖', water: [8, 21] },
    drying: { label: '晒田', water: [0, 4] },
    heading: { label: '抽穗扬花', water: [12, 24] },
    filling: { label: '灌浆', water: [8, 18] },
    ripe: { label: '黄熟', water: null },
    stubble: { label: '稻茬', water: null },
  },
  windows: { nursery: ['立夏', '小满'], planting: ['芒种', '夏至'] },
  gateWater: { in: 14, out: -14, shut: 0 },
  gateSaved: { in: 'open', out: 'drain', shut: 'close' },
  gateLabels: { in: '引水', out: '放水', shut: '堵上水口' },
  waterLastDay: 38,
  waterSourceMin: 4,
  dryWarning: 2,
  grainN: 3,
  riceN: 2,
  progress: { dryDays: 3, drainTo: 0, baseWater: 12, missedWaterPenalty: 2, maxPenalty: 16 },
});

export const PADDY_WATER_LINES = {
  better: ['石伯说，昨夜水口拨得正好。', '你看准了天色，水口拨得正好。'],
  worse: ['昨夜水口拨岔了，石伯又拨了回来。', '田里的水不合时，石伯早上又去拨了水口。'],
  harvest: ['水管得好，今年谷粒饱。', '今年谷粒长得平常。', '今年水不对的日子多，瘪谷也多些。'],
};

export const RICE_VARIETIES = Object.freeze({
  japonica: { name: '中秋稻', grain: 'grain', rice: 'newRice' },
  glutinous: { name: '小娘糯', grain: 'stickyGrain', rice: 'stickyRice' },
});
