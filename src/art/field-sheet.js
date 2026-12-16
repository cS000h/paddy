// 册页里放大看一畦。保持地里的四段长势；种子和小苗不提前画成成菜。
import { Grid, fromText, hash2, mix } from './pixel.js';
import { P, SHADOW } from './palette.js';
import { soilTile } from './tiles.js';
import { cropSet, wiltedCrop } from './crops.js';
import { plotMark } from './plot-marks.js';

function stake(g, x, y) {
  g.rect(x, y, 5, 9, P.t4)
    .rect(x + 1, y + 2, 3, 6, P.t2)
    .vline(x + 1, y + 2, y + 7, P.t0);
  g.rect(x, y, 5, 2, P.t3)
    .hline(x + 1, x + 3, y - 1, P.t3)
    .hline(x + 1, x + 3, y, P.h0);
  g.set(x + 2, y + 1, P.t1).set(x + 2, y + 5, P.t4);
}

function bed(g, soil) {
  const tile = soilTile(15, soil);
  g.ellipse(36, 49, 35, 5, SHADOW).ellipse(36, 51, 27, 4, SHADOW);
  g.rect(12, 18, 48, 5, P.t3).rect(13, 19, 46, 2, P.t0).hline(14, 41, 19, P.h0);
  stake(g, 10, 16);
  stake(g, 57, 16);
  // 畦面近宽远窄，取地图上同样的土色和水痕，松土和碎石只作点缀。
  for (let y = 22; y <= 43; y++) {
    const left = 14 - Math.floor((y - 22) / 3);
    g.hline(left - 4, 75 - left, y, P.t3).hline(left - 3, left - 2, y, P.t0);
    g.hline(72 - left, 74 - left, y, P.t1).set(72 - left, y, P.h1);
    for (let x = left; x <= 71 - left; x++) {
      const u = Math.floor(((x - left) * 16) / (72 - 2 * left));
      const v = Math.floor(((y - 22) * 16) / 22);
      const c = tile.get(u, v);
      g.set(x, y, mix(c, P.e5, hash2(x, y) * 0.2));
    }
  }
  for (let i = 0; i < 34; i++) {
    const x = 15 + Math.floor(hash2(i, 1) * 42);
    const y = 23 + Math.floor(hash2(i, 2) * 20);
    g.wash(x, y, P.t4, 0.5)
      .wash(x + 1, y, P.t4, 0.5)
      .wash(x, y - 1, P.h1, 0.52);
  }
  g.rect(3, 44, 66, 7, P.t4).rect(4, 45, 64, 4, P.t2).rect(4, 44, 64, 2, P.t0);
  g.hline(7, 42, 44, P.h0).hline(44, 67, 44, P.h1).hline(9, 25, 46, P.t1);
  g.hline(19, 36, 48, P.t3).hline(39, 44, 47, P.t1).hline(48, 65, 46, P.t3);
  g.hline(52, 62, 47, P.t1).hline(8, 63, 49, P.t3);
  stake(g, 5, 43);
  stake(g, 61, 43);
}

// 青菜的嫩心、外叶和白梗在特写里分开画。叶脉从同一根脚向外舒展。
function greens(g, ripe) {
  const leaf = (x, y, r, light, shade) => {
    const mid = mix(light, shade, 0.53);
    g.ellipse(x, y, r, r + 1, shade).ellipse(x - 1, y - 1, r - 1, r, mid);
    g.ellipse(x - 2, y - 3, r - 3, r - 3, light).hline(x - 2, x, y - r, P.g2);
    g.line(35, 36, x, y + 1, P.g2).line(36, 36, x + 1, y + 3, P.g3);
    g.line(x, y + 2, x - 3, y, P.g2).line(x, y + 3, x + 3, y + 1, P.g3);
    g.set(x + 2, y - 3, light).set(x + 3, y - 2, light);
  };
  if (ripe) {
    leaf(32, 12, 8, P.g4, P.g8);
    leaf(43, 14, 8, P.g3, P.g7);
    leaf(22, 20, 8, P.g3, P.g7);
    leaf(49, 23, 7, P.g4, P.g8);
  }
  leaf(36, ripe ? 16 : 20, 7, P.g2, P.g6);
  leaf(26, 23, 7, P.g3, P.g7);
  leaf(44, 25, 7, P.g2, P.g7);
  g.ellipse(35, 32, ripe ? 7 : 4, 6, P.g3);
  for (const x of [26, 36, 44]) {
    const y = x === 36 ? 22 : 28;
    g.line(35, 36, x, y, P.g1).line(36, 36, x + 1, y, P.g0);
    if (ripe) g.line(37, 36, x + 2, y + 1, P.l0).line(34, 36, x - 1, y + 1, P.l1);
  }
  leaf(33, ripe ? 24 : 27, 5, P.g1, P.g6);
  g.line(35, 36, 33, ripe ? 25 : 28, P.g0).line(36, 36, 34, ripe ? 27 : 30, P.g1);
}

// 地图上的种粒和芽尖只占一格，特写要让种粒埋在土里、幼苗扎在垄上。
function seedling(g, frame, stage) {
  frame.each((x, y, c) => {
    if (stage === 0 && c === P.e0) {
      const u = 37 + 4 * (x - 8);
      const v = 26 + 3 * (y - 10);
      g.ellipse(u, v + 2, 5, 1, P.wet2).ellipse(u, v, 3, 2, P.t3);
      g.ellipse(u, v, 2, 1, P.h1)
        .hline(u - 1, u, v - 1, P.h0)
        .set(u + 1, v + 1, P.h2);
    }
    if (stage === 1 && c === P.g5 && !frame.get(x, y + 1)) {
      const u = 36 + 5 * (x - 7);
      const v = 37 + 2 * (y - 15);
      g.ellipse(u, v, 6, 1, P.wet2)
        .rect(u - 1, v - 10, 3, 10, P.g7)
        .vline(u, v - 9, v - 1, P.g3);
      for (const sign of [-1, 1]) {
        const lx = u + sign * 4;
        const ly = v - 10 - sign;
        g.ellipse(lx, ly, 4, 3, P.g7).ellipse(lx, ly - 1, 3, 2, sign === 1 ? P.g4 : P.g5);
        g.hline(lx - 1, lx + 1, ly - 3, P.g2).line(u, v - 7, lx, ly, P.g2);
      }
    }
  });
}

function plant(g, { crop, stage, soil, paused }) {
  const frame = cropSet(crop)[stage];
  const dry = soil === 'dry' && !paused;
  const stem = new Grid(72, 56);
  if (stage < 2 && !dry) seedling(stem, frame, stage);
  else if (crop === 'qingcai' && stage >= 2 && !dry) greens(stem, stage === 3);
  else {
    const src = dry ? wiltedCrop(frame, stage) : frame;
    const n = stage < 2 ? 4 : 3;
    src.each((x, y, c) => {
      const u = 36 + (x - 8) * n;
      const v = 39 + (y - 16) * n;
      stem.rect(u, v, n, n, c).wash(u, v, P.h0, 0.3);
    });
  }
  if (stage > 1) g.ellipse(36, 37, 14, 3, mix(g.get(36, 37), P.t4, 0.58));
  if (paused) stem.each((x, y, c) => mix(c, P.paper2, 0.48));
  g.blit(stem, 0, 0);
}

export function fieldSheetArt(state) {
  const g = new Grid(72, 56);
  bed(g, state.soil);
  if (state.weeds)
    plotMark('weeds').each((x, y, c) => {
      g.rect(12 + 3 * x, 12 + 2 * y, 3, 2, c);
    });
  if (state.crop && state.stage >= 0) plant(g, state);
  if (state.bugs)
    plotMark('bugs').each((x, y, c) => {
      if (c !== P.c2) return;
      const u = 22 + 2 * x;
      const v = 14 + 2 * y;
      g.ellipse(u, v, 2, 2, P.t4).rect(u - 1, v - 1, 3, 3, P.c1);
      g.set(u - 1, v - 1, P.c0)
        .set(u + 1, v, P.t4)
        .set(u, v + 1, P.c2);
    });
  return g;
}

// 小图要在十几像素下分出轮廓，水滴、肥土、菜虫和草各用不同的重色。
// prettier-ignore
const ICONS = {
  water: [
    '......b.....',
    '.....bb.....',
    '.....bwb....',
    '....bwwb....',
    '...bwllwb...',
    '...bwlwwbb..',
    '..bwlwwwwb..',
    '..bwlwwwsb..',
    '..bwwwwssb..',
    '...bwsssb...',
    '....bbbb....',
    '............',
  ],
  fert: [
    '.........tt.',
    '........tTt.',
    '.......tTt..',
    '......tTt...',
    '....bbbT....',
    '...bllsb....',
    '..blwsb.....',
    '..bssbtTTt..',
    '.ttttTTttTt.',
    'tTTTtttTTTtt',
    'tttttttttttt',
    '............',
  ],
  bugs: [
    '............',
    '.......g..g.',
    '........gg..',
    '.......gGGg.',
    '....gggGgGGg',
    '.gggGgGGLGGg',
    'gGLgLGgGggg.',
    'gGGgGGgg....',
    '.gggggg.....',
    '..g.g.g.....',
    '............',
    '............',
  ],
  weeds: [
    '............',
    '......g.....',
    '.....Gg...G.',
    '.G...Gg..Gg.',
    '.gG..Gg.Gg..',
    '..gG.GgGg...',
    '..gGggGg.GG.',
    '...gGgGgGg..',
    '.GGggGgg....',
    '...gggg.....',
    '....ttt.....',
    '............',
  ],
};

export function fieldStatusIcon(kind) {
  return fromText(ICONS[kind], {
    b: P.i3,
    w: P.w3,
    s: P.w5,
    l: P.w0,
    g: P.g7,
    G: P.g4,
    L: P.b0,
    t: P.t4,
    T: P.t1,
  });
}
