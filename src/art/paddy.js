import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

export const PADDY_WATERS = ['dry', 'shallow', 'deep'];
export const PADDY_CROPS = ['seedling', 'tiller', 'heading', 'filling', 'ripe', 'stubble'];

export function paddyGround(water, variant = 0) {
  const g = new Grid(16, 16);
  const offset = variant % 3;
  if (water === 'dry') {
    return g
      .rect(0, 0, 16, 16, P.e3)
      .line(1, 3 + offset, 5, 5 + offset, P.e4)
      .line(5, 5 + offset, 9, 3 + offset, P.e4)
      .line(5, 5 + offset, 6, 9 + offset, P.d2)
      .line(6, 9 + offset, 3, 12 + offset, P.e4)
      .line(6, 9 + offset, 11, 10 + offset, P.e4)
      .line(11, 10 + offset, 14, 8 + offset, P.d2)
      .hline(10 - offset, 13 - offset, 14, P.e2);
  }
  const deep = water === 'deep';
  return g
    .rect(0, 0, 16, 16, deep ? P.w4 : P.w2)
    .hline(2 + offset, 6 + offset, 3, deep ? P.w2 : P.w0)
    .hline(9 - offset, 14 - offset, 8, deep ? P.w3 : P.w1)
    .hline(1 + offset, 5 + offset, 12, deep ? P.w5 : P.w3)
    .hline(9, 12 + offset, 14, deep ? P.w3 : P.w1)
    .set(12, 4 + offset, deep ? P.w3 : P.w1);
}

// 底色和植株分画，同一排稻不用为不同水位重画。
export function paddyCrop(stage, variant = 0, breeze = 0) {
  const g = new Grid(16, 16);
  const offset = (variant % 3) - 1;
  for (const [x, y] of [
    [4 + offset, 8],
    [11, 9 - offset],
    [7 - offset, 15],
  ]) {
    if (stage === 'stubble') {
      g.hline(x - 2, x + 2, y, P.e4)
        .line(x, y, x, y - 3, P.h3)
        .line(x + 1, y, x + 2, y - 2, P.h2)
        .set(x, y - 3, P.h0);
      continue;
    }
    const young = stage === 'seedling';
    const ripe = stage === 'ripe';
    const grains = stage === 'heading' || stage === 'filling' || ripe;
    const tip = y - (young ? 3 : 6);
    const leaf = ripe ? P.h3 : P.g6;
    g.hline(x - 1, x + 1, y, ripe ? P.e4 : P.n1)
      .line(x, y - 1, x - (young ? 1 : 3), tip + 1, leaf)
      .line(x, y - 1, x + 2, tip + 1, ripe ? P.h2 : P.g4)
      .vline(x, tip, y - 1, young ? P.g5 : leaf);
    if (young) g.set(x, tip, P.b1);
    if (grains) {
      const bend = ripe ? 1 + (breeze % 2) : 1;
      const stalk = stage === 'heading' ? P.b1 : stage === 'filling' ? P.h1 : P.y2;
      g.line(x, tip + 1, x + bend, tip - 1, stalk)
        .line(x + bend, tip - 1, x + bend + 1, tip + (ripe ? 2 : 0), stalk)
        .set(x + bend, tip - 1, ripe ? P.y0 : P.h0);
      if (ripe) g.set(x + bend + 1, tip + 1, P.y1).set(x - 2, tip + 2, P.h1);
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

export function riceSheaf() {
  return new Grid(10, 9)
    .ellipse(5, 7, 4, 1, SHADOW)
    .line(1, 6, 8, 3, P.h3)
    .line(1, 5, 8, 2, P.h1)
    .line(2, 6, 8, 4, P.y1)
    .vline(5, 3, 6, P.e4)
    .set(8, 2, P.y0);
}
