// 第一张地图：借住的小院、门前的石板路、一块菜地、石伯的水田和东边的小溪。
// 地面用“一层层涂上去”的办法写：后面的矩形盖住前面的。坐标是格子，左上角是 (0,0)。

import { PADDY } from '../paddy.js';

const W = 44;
const H = 32;

/** @type {[string, number, number, number, number][]} */
const paint = [
  // [字符, x0, y0, x1, y1]
  ['.', 0, 0, W - 1, H - 1],
  ['#', 0, 0, W - 1, 2], // 北边的树丛
  ['#', 0, H - 1, W - 1, H - 1], // 南边的树丛
  ['#', 0, 3, 0, 14], // 西边
  ['#', 0, 17, 0, H - 1],
  ['s', 0, 15, W - 1, 16], // 石板路，东西向
  ['p', 4, 8, 17, 13], // 院子里的泥地
  ['.', 4, 8, 6, 11], // 桃树下留草地，木墩旁晒竹篾
  ['s', 8, 8, 8, 14], // 门槛到院门的一行石板
  ['s', 9, 8, 12, 8], // 檐下避泥水的灶边
  ['p', 9, 14, 9, 14],
  ['p', 20, 17, 21, 26], // 去田里的土路
  ['f', 6, 19, 17, 25], // 自家的菜地
  ['r', 24, 19, 34, 25], // 石伯的水田
  ['p', 27, 10, 34, 13], // 桂嫂家门前
  ['p', 30, 14, 31, 14],
  ['w', 38, 0, 41, 5], // 小溪，从北往南，略有弯折
  ['w', 39, 6, 42, 11],
  ['w', 38, 12, 41, 19],
  ['w', 39, 20, 42, 26],
  ['w', 38, 27, 41, H - 1],
  ['w', 4, 27, 38, 27], // 田南边的水沟
  ['w', 36, 28, 39, 28], // 沟口朝下游渐宽，和小溪同一片水
  ['w', 38, 26, 39, 27],
  ['b', 38, 15, 41, 16], // 石桥
];

function ground() {
  const rows = Array.from({ length: H }, () => Array(W).fill('.'));
  for (const [ch, x0, y0, x1, y1] of paint)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) rows[y][x] = ch;
  return rows.map(row => row.join(''));
}

// 物件：[种类, 锚点格 x, y, 可选的附加数据]。锚点是物件“脚下”的那一格（房子是门的那一格）。
// 篱笆圈 x 3–18：屋子靠北，屋前留出 14×6 的院子，东南角空着，往后添置东西
const fenceTop = [];
for (let y = 4; y <= 13; y++) fenceTop.push(['fence.v', 3, y], ['fence.v', 18, y]);
for (let x = 3; x <= 18; x++)
  if (x < 7 || x > 10) fenceTop.push(['fence.h', x, 14]);
  else if (x === 7 || x === 10) fenceTop.push(['gate.post', x, 14]);

const objects = [
  ['house.hero', 8, 7, { to: 'cottage', arrival: 'entry', label: '进小屋' }],
  ['house.gui', 30, 9],
  ...fenceTop,
  ['gate.arch', 7, 14],
  // 三个角（G-38）：东檐炊事（灶、水缸起步，添腌菜坛、柴棚），西侧树下闲居（桃树起步，添木墩、
  // 晾晒架、长凳），东南农事（添鸡窝、堆肥箱、彩头台）。走中间的石板回屋，三条过道不许堵。
  // build 是要先添置（content/yard-fix.js）的那一件：新档开局只是一块打了桩的空地，做不了事。
  ['stove', 10, 8],
  ['vat', 12, 8],
  ['threshingTub', PADDY.bucket.x, PADDY.bucket.y],
  ['paddyGate', PADDY.gate.x, PADDY.gate.y],
  ['riceMortar', PADDY.mortar.x, PADDY.mortar.y],
  ['pickleJar', 13, 8, { station: 'pickle', label: '腌菜坛', build: 'pickle' }],
  ['tree.peach', 4, 8],
  ['workbench', 4, 10, { station: 'workbench', label: '木墩', build: 'workbench' }],
  ['dryingRack', 5, 9, { station: 'drying', label: '晾晒架', build: 'drying' }],
  ['table', 6, 10, { station: 'rest', label: '桃树下的长凳', look: 'bench', build: 'bench' }],
  ['coop', 16, 12, { station: 'coop', label: '院角的鸡窝' }],
  // 屋门前石阶：还没长凳时坐这儿歇脚（排在长凳后头，找「歇脚的地方」先找长凳）
  ['stoop', 9, 8, { station: 'rest', label: '屋门前石阶' }],
  ['compostBox', 14, 12, { station: 'compost', label: '堆肥箱', build: 'compost' }],
  // 隔壁桂嫂家的木墩：自家还没立木墩时借来劈柴，一天一回
  ['workbench', 29, 12, { station: 'workbench', label: '桂嫂家的木墩', borrow: true }],
  // 篱笆外东边的草垛（排在花丛前面：翻找照这个顺序，开春草垛、稻草人、瓜棚都翻不出东西，别让它们挨着）
  ['haystack', 19, 10],
  ['flowers', 4, 11],
  ['flowers', 6, 11],
  ['flowers', 13, 11],
  ['well', 18, 18],
  ['scarecrow', 5, 21],
  ['trellis', 4, 24],
  ['tree.camphor', 22, 13],
  ['rack', 33, 11],
  ['jars', 28, 10],
  ['flowers', 27, 13],
  ['flowers', 34, 13],
  ['route', 42, 14, { to: 'tea', arrival: 'west', label: '去樟树茶摊' }],
  ['route', 2, 14, { to: 'market', arrival: 'west', label: '去村口杂货铺' }],
  ['route', 19, 4, { to: 'creek', arrival: 'west', label: '去溪边竹径' }],
  // 北边的林子：前后两排，围住院子
  ['tree.broad', 1, 3],
  ['bamboo', 3, 2],
  ['tree.pine', 10, 2],
  ['tree.broad', 13, 3],
  ['bamboo', 16, 3],
  ['tree.broad', 18, 2],
  ['tree.pine', 20, 4],
  ['tree.peach', 24, 4],
  ['tree.broad', 26, 2],
  ['bamboo', 28, 3],
  ['tree.broad', 31, 2],
  ['tree.broad', 35, 3],
  ['tree.willow', 36, 6],
  ['bamboo', 43, 4],
  ['forage', 36, 17, { station: 'forage', label: '溪边野菜' }],
  // 院外只留离家最近的一处枯木好捡柴；竹笋、菌子、茶、栗子在溪边和后山
  ['woodpile', 21, 7, { station: 'wood', label: '林边枯木' }],
  ['tree.broad', 24, 7],
  ['bush', 26, 6],
  ['fern', 19, 7],
  ['fishing', 38, 20, { station: 'fish', label: '溪湾钓点' }],
  // 院外的零碎：晒着的簸箕、粮袋、柴垛、邻家门口的木桶木箱，路边的蕨和乱石
  ['sacks', 19, 12],
  ['firewood', 21, 11],
  ['barrels', 34, 12],
  ['crates', 32, 13],
  ['trays', 3, 18],
  ['bench', 13, 17],
  ['fern', 21, 4],
  ['fern', 36, 24],
  ['fern', 12, 29],
  ['rockPile', 35, 22],
  // 溪边
  ['tree.willow', 37, 12],
  ['reeds', 37, 18],
  ['reeds', 38, 21],
  ['tree.willow', 37, 23],
  ['reeds', 37, 28],
  ['bamboo', 43, 9],
  ['tree.broad', 43, 19],
  ['bamboo', 43, 24],
  ['rock', 36, 18],
  // 西边和南边
  ['tree.broad', 1, 8],
  ['bush', 1, 12],
  ['tree.pine', 1, 19],
  ['tree.broad', 2, 23],
  ['bamboo', 1, 28],
  ['bamboo', 3, 29],
  ['bamboo', 5, 30],
  ['bamboo', 7, 29],
  ['rock', 9, 29],
  ['tree.broad', 12, 30],
  ['bush', 15, 29],
  ['tree.peach', 18, 30],
  ['tree.broad', 23, 30],
  ['bush', 26, 29],
  ['tree.pine', 29, 30],
  ['tree.broad', 33, 29],
  ['bush', 36, 30],
  ['bush', 16, 17],
  ['rock', 23, 18],
  ['reeds', 10, 26],
  ['reeds', 30, 26],
];

export const yard = Object.freeze({
  id: 'yard',
  cupboardSeeds: true,
  name: '小院',
  width: W,
  height: H,
  ground: Object.freeze(ground()),
  objects: Object.freeze(objects),
  // 有名字的位置：作息表和开局位置用名字指过来。[x, y, 面朝方向]
  spots: Object.freeze({
    west: [2, 15, 'right'],
    east: [42, 15, 'left'],
    'creek.entry': [19, 5, 'down'],
    'aman.field': [20, 20, 'left'],
    'shi.yard': [21, 13, 'right'], // 石伯没有自家院子，傍晚在院外老樟树下编筐，不进你的篱笆
    'gui.yard': [30, 10, 'down'],
    start: [8, 9, 'down'],
    'hero.bed': [8, 8, 'down'],
    'shi.field': [23, 22, 'right'],
    'shi.paddy': [PADDY.strips[0].left - 1, PADDY.north + 1, 'right'],
    // 院门外围着的人（满院飘香、彩头台围观），让开院门正中那两格
    'zhou.lesson': [37, 19, 'right'],
    'gate.0': [7, 15, 'up'],
    'gate.1': [10, 15, 'up'],
    'gate.2': [12, 15, 'up'],
    'gate.3': [5, 15, 'up'],
    // 添好的地方招进院来的人站在哪儿（content/yard-fix.js），都不压过道
    'guest.bench': [7, 11, 'up'],
    'guest.drying': [6, 9, 'left'],
    'guest.stone': [13, 9, 'left'],
    'guest.coop': [15, 12, 'right'],
    'guest.rack': [13, 15, 'up'],
    'guest.shed': [14, 9, 'up'],
  }),
  // 自家的院子（篱笆以内）：[x0, y0, x1, y1]。站在这里面，才够得着家里存的东西
  home: Object.freeze([4, 8, 17, 13]),
});
