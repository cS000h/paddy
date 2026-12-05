import { Grid, hash2 } from './pixel.js';
import { P, SHADOW } from './palette.js';

export const PADDY_WATERS = ['dry', 'shallow', 'deep'];
export const PADDY_CROPS = ['seedling', 'tiller', 'heading', 'filling', 'ripe', 'stubble'];

export function paddyGround(water, variant = 0) {
  const g = new Grid(16, 16);
  const ox = (variant % 4) * 16;
  const oy = Math.floor(variant / 4) * 16;
  const dry = water === 'dry';
  const deep = water === 'deep';
  const base = dry ? P.j2 : deep ? P.x3 : P.x1;
  const shade = dry ? P.e3 : deep ? P.x4 : P.x2;
  const light = dry ? P.j1 : deep ? P.x2 : P.w2;
  // 反光随整片水面走，跨格相接；干泥用相同的大色块露出起伏。
  const angle = Math.PI / 32;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const u = (ox + x) * angle;
      const v = (oy + y) * angle;
      const band = dry
        ? Math.cos(u + Math.sin(v)) * Math.sin(v + Math.cos(u)) * 1.4
        : Math.sin(v * 3 + Math.sin(u)) + 0.6 * Math.cos(u - v);
      g.set(x, y, band > 1.03 ? shade : band < -1.18 ? light : base);
    }
  }
  const n = Math.floor(hash2(variant, 2) * 8);
  if (dry && variant % 3 === 0) {
    g.line(1, 7 + n, 6, 5 + n, P.j3)
      .line(6, 5 + n, 10, 6 + n, P.j3)
      .line(6, 5 + n, 7, 3 + n, P.j3);
  } else if (!dry && variant % 3 === 1) {
    g.hline(2, 5 + n, 6 + n, deep ? P.x1 : P.w1).hline(8, 10, 5 + n, light);
  }
  return g;
}

function tuft(g, x, y, stage, turn, lift, lit) {
  if (stage === 'stubble') {
    g.hline(x - 3, x + 2, y, P.j3)
      .line(x - 1, y, x - 2, y - 2, P.e5)
      .vline(x, y - 3, y - 1, P.h3)
      .set(x, y - 3, P.h0)
      .set(x + 2, y - 1, P.h2);
    return;
  }
  const young = stage === 'seedling';
  const ripe = stage === 'ripe';
  const filling = stage === 'filling';
  const height = (young ? 4 : stage === 'tiller' ? 7 : 10) + lift;
  const spread = young ? 3 : stage === 'tiller' ? 5 : 7;
  const tip = y - height;
  const dark = ripe ? (lit ? P.h2 : P.h3) : P.g6;
  const blade = ripe ? P.h2 : filling ? P.b2 : P.g4;
  const sun = ripe ? (lit ? P.h1 : P.h2) : filling ? P.b1 : P.g3;
  g.hline(x - 2, x + 2, y, ripe ? P.j3 : P.n0);
  // 叶片从同一处生出，叶尖分开；长成后相邻行的叶片在水面上交叠。
  g.poly(
    [
      [x - spread, tip + 2],
      [x - 2, tip + 4],
      [x + 1, y],
      [x - 1, y],
    ],
    dark,
  )
    .poly(
      [
        [x + spread, tip + 1],
        [x + 3, tip + 5],
        [x, y],
        [x - 1, y - 1],
      ],
      blade,
    )
    .line(x, y - 1, x + turn, tip, blade);
  if (young) return;
  g.poly(
    [
      [x - 4, tip],
      [x - 1, tip + 2],
      [x + 1, y - 1],
      [x - 1, y - 3],
    ],
    sun,
  ).line(x + 1, y - 3, x + 4, tip + 2, blade);
  if (stage === 'tiller') return;
  // 从直立开花到弓形垂穗。熟穗用成串谷粒的宽轮廓压住下面的叶色。
  const bend = (stage === 'heading' ? 2 : ripe ? 5 : 3) + turn;
  const top = tip - 1;
  const end = top + (ripe ? 5 : filling ? 3 : 1);
  g.line(x, y - 3, x + turn, top + 1, dark)
    .line(x + turn, top + 1, x + bend - 1, top, sun)
    .line(x + bend - 1, top, x + bend + 1, end, ripe ? P.h2 : blade);
  if (stage === 'heading') {
    g.set(x + bend - 1, top, P.g0).set(x + bend + 1, end, P.b0);
  } else {
    const grain = ripe ? (lit ? P.y1 : P.h1) : P.h1;
    g.hline(x + bend - 2, x + bend, top, grain)
      .line(x + bend - 1, top + 1, x + bend, end, grain)
      .line(x + bend, top + 1, x + bend + 2, end - 1, grain)
      .set(x + bend - 1, top, ripe ? P.y0 : P.b0);
  }
}

export function paddyCrop(stage, variant = 0, breeze = 0) {
  const g = new Grid(16, 16);
  const ox = (variant % 4) * 16;
  const oy = Math.floor(variant / 4) * 16;
  // 熟田先铺相互遮搭的叶层。深处只在垄缝露水，远看穗浪才连成一片。
  if (stage === 'ripe' || stage === 'filling' || stage === 'heading') {
    const under = stage === 'ripe' ? P.h2 : stage === 'filling' ? P.b3 : P.g5;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const fold = Math.cos(((ox + x) * Math.PI) / 8 + Math.sin(((oy + y) * Math.PI) / 32));
        if (fold < (stage === 'ripe' ? 0.92 : 0.55)) g.set(x, y, under);
      }
    }
  }
  // 从相邻格借入伸过来的叶尖，同一丛的上下半截使用同一颗种子。
  for (let row = oy / 8; row <= oy / 8 + 3; row++) {
    for (let col = ox / 8 - 1; col <= ox / 8 + 2; col++) {
      const r = hash2((col + 8) % 8, row % 8, 19);
      const x = col * 8 + 2 + (row % 2) * 2 + Math.floor(r * 3) - ox;
      const y = row * 8 + 4 + Math.floor(hash2((col + 8) % 8, row % 8) * 3) - oy;
      const lit = Math.cos(((col + row / 2) * Math.PI) / 2) + Math.sin((row * Math.PI) / 4) > -0.2;
      tuft(g, x, y, stage, (r > 0.55 ? 2 : 0) + breeze, Math.floor(r * 3) - 1, lit);
    }
  }
  return g;
}

export function seedlingTray() {
  const grid = new Grid(18, 15);
  grid
    .ellipse(9, 12, 8, 2, SHADOW)
    .rect(1, 5, 16, 7, P.t3)
    .rect(1, 4, 16, 7, P.t0)
    .rect(2, 5, 14, 5, P.wet0)
    .hline(2, 15, 10, P.h1);
  for (const y of [6, 9]) {
    for (const x of [4, 7, 10, 13]) {
      grid.line(x, y, x - 1, y - 2, P.g6).set(x + 1, y - 1, P.b1);
    }
  }
  return { grid, ax: 9, ay: 13 };
}

export function threshingTub() {
  const grid = new Grid(19, 19);
  grid
    .ellipse(9, 16, 9, 2, SHADOW)
    .ellipse(9, 14, 7, 3, P.t3)
    .rect(2, 6, 15, 8, P.t1)
    .vline(5, 8, 15, P.t2)
    .vline(10, 8, 16, P.t2)
    .vline(14, 8, 15, P.t2)
    .hline(2, 16, 12, P.n2)
    .ellipse(9, 6, 8, 4, P.t3)
    .ellipse(9, 5, 7, 3, P.h1)
    .ellipse(9, 6, 6, 2, P.wet2)
    .hline(6, 13, 7, P.h2);
  return { grid, ax: 9, ay: 17 };
}

export function riceMortar() {
  const grid = new Grid(18, 19);
  grid
    .ellipse(9, 16, 8, 2, SHADOW)
    .ellipse(9, 14, 6, 3, P.s4)
    .rect(3, 8, 13, 6, P.s2)
    .hline(5, 13, 14, P.s3)
    .ellipse(9, 8, 7, 4, P.s4)
    .ellipse(9, 7, 7, 3, P.s1)
    .ellipse(9, 7, 4, 2, P.s5)
    .line(9, 8, 12, 1, P.t2)
    .line(10, 8, 13, 1, P.t0);
  return { grid, ax: 9, ay: 17 };
}

export function paddyGate(mode = 'shut') {
  const grid = new Grid(20, 22);
  grid
    .rect(6, 4, 8, 18, P.j3)
    .rect(7, 5, 6, 17, mode === 'shut' ? P.j2 : P.x2)
    .line(4, 7, 4, 20, P.s5)
    .line(15, 7, 15, 20, P.s5)
    .rect(3, 9, 3, 10, P.s2)
    .rect(14, 9, 3, 10, P.s2)
    .hline(3, 5, 9, P.s1)
    .hline(14, 16, 9, P.s1);
  if (mode === 'shut') {
    grid
      .rect(5, 9, 10, 6, P.t2)
      .hline(5, 14, 9, P.h1)
      .hline(6, 13, 12, P.t3)
      .rect(9, 6, 2, 4, P.t1);
  } else {
    grid
      .rect(5, 4, 10, 4, P.t2)
      .hline(5, 14, 4, P.h1)
      .vline(8, 9, 20, P.x1)
      .vline(11, 10, 21, P.w2);
    const dy = mode === 'in' ? -1 : 1;
    grid.line(7, 15 - dy, 9, 15 + dy, P.w1).line(9, 15 + dy, 12, 15 - dy, P.w1);
  }
  return { grid, ax: 10, ay: 18 };
}

export function riceSheaf() {
  return new Grid(10, 9)
    .ellipse(5, 7, 4, 1, SHADOW)
    .line(1, 6, 8, 3, P.h3)
    .line(1, 5, 8, 2, P.h1)
    .line(2, 6, 8, 4, P.y1)
    .vline(5, 3, 6, P.e4)
    .set(8, 2, P.y0);
}
