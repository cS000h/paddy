import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

const colors = {
  rice: [P.h2, P.h0, P.e5],
  mochi: [P.e4, P.paper0, P.c3],
  fish: [P.e6, P.c1, P.y0],
  broth: [P.t2, P.y2, P.h0],
  pumpkin: [P.g7, P.y2, P.y0],
  chicken: [P.t3, P.h2, P.h0],
  meat: [P.c3, P.c1, P.k1],
  mushrooms: [P.e6, P.e4, P.h0],
  greens: [P.g7, P.g5, P.g2],
};

// 每种菜从后向前叠放，最前的一口先夹走；吃过后余下的菜仍在原处。
const clusters = {
  rice: [
    [10, 6],
    [15, 6],
    [7, 8],
    [12, 9],
  ],
  mochi: [
    [13, 4],
    [7, 6],
    [18, 7],
    [10, 8],
  ],
  chicken: [
    [10, 4],
    [16, 6],
    [8, 8],
    [12, 8],
  ],
  meat: [
    [16, 5],
    [12, 6],
    [8, 7],
    [6, 9],
  ],
  mushrooms: [
    [7, 6],
    [12, 5],
    [16, 7],
    [10, 9],
  ],
  pumpkin: [
    [8, 5],
    [13, 6],
    [16, 8],
    [9, 8],
  ],
  greens: [
    [15, 5],
    [10, 6],
    [7, 8],
    [13, 8],
  ],
};

/** @param {{base?:string, items?:string[]}} dish */
export function feastFoodKind({ base = '', items = [] } = {}) {
  if (base === '糍团') return 'mochi';
  if (/[汤粥羹]/.test(base)) return 'broth';
  if (items.includes('fish')) return 'fish';
  if (items.some(i => /rice/i.test(i))) return 'rice';
  if (items.includes('pumpkin')) return 'pumpkin';
  if (items.includes('mushroom')) return 'mushrooms';
  if (items.includes('chicken')) return 'chicken';
  if (items.some(i => /pork|duck|bacon|liver/.test(i))) return 'meat';
  return 'greens';
}

function biteShape(g, x, y, kind, burnt, accent, layer = 0) {
  const [edge, middle, light] = burnt ? [P.ink0, P.e6, P.t2] : colors[kind];
  if (kind === 'mochi')
    return g
      .ellipse(x, y, 3, 3, edge)
      .ellipse(x, y - 1, 2, 2, middle)
      .rect(x, y - 1, 2, 2, accent ? light : P.h1);
  if (kind === 'fish')
    return g
      .rect(x - 2, y - 1, 5, 3, edge)
      .hline(x - 1, x + 1, y - 1, light)
      .hline(x - 1, x + 1, y, middle);
  if (kind === 'chicken') {
    if (layer % 2) return g.ellipse(x, y, 2, 2, edge).hline(x - 1, x + 1, y - 1, middle);
    return g
      .line(x, y, x + 4, y - 2, light)
      .ellipse(x - 1, y, 3, 2, edge)
      .ellipse(x - 1, y - 1, 2, 1, middle)
      .set(x + 4, y - 3, light);
  }
  if (kind === 'meat')
    return g
      .poly(
        [
          [x - 4, y],
          [x - 2, y - 2],
          [x + 2, y - 2],
          [x + 4, y],
          [x + 2, y + 2],
          [x - 2, y + 2],
        ],
        edge,
      )
      .line(x - 2, y - 1, x + 1, y - 2, middle)
      .hline(x - 2, x + 2, y, middle)
      .line(x - 1, y + 1, x + 2, y, light);
  if (kind === 'rice')
    return g
      .ellipse(x, y, 4, 2, edge)
      .ellipse(x, y - 1, 3, 2, middle)
      .hline(x - 2, x, y - 1, burnt ? P.t2 : P.paper0)
      .hline(x + 1, x + 2, y, accent ? light : middle);
  if (kind === 'pumpkin')
    return g
      .line(x - 3, y, x + 2, y - 2, edge)
      .line(x - 2, y, x + 2, y - 1, middle)
      .line(x - 1, y + 1, x + 2, y, light)
      .hline(x - 1, x + 2, y + 2, edge);
  if (kind === 'mushrooms')
    return g
      .ellipse(x, y - 1, 3, 2, edge)
      .hline(x - 2, x + 1, y - 1, middle)
      .rect(x, y, 2, 3, light);
  if (kind === 'greens')
    return g
      .ellipse(x, y, 4, 2, edge)
      .line(x - 3, y + 1, x + 2, y - 1, middle)
      .line(x - 1, y, x + 2, y - 2 + (layer % 2), light)
      .set(x + 1, y + 1, middle);
  return g
    .ellipse(x, y, 3, 2, edge)
    .hline(x - 2, x + 1, y - 1, middle)
    .set(x + 1, y, kind === 'rice' && accent ? P.c2 : light);
}

export const feastFoodKinds = Object.keys(colors);

function insideEdge(grid, ink) {
  return grid.each((x, y) => {
    if (!grid.get(x - 1, y) || !grid.get(x + 1, y) || !grid.get(x, y - 1) || !grid.get(x, y + 1))
      return ink;
  });
}

function drawBite(g, x, y, kind, burnt, accent, layer = 0) {
  const bite = biteShape(new Grid(11, 9), 5, 4, kind, burnt, accent, layer);
  insideEdge(bite, burnt ? P.ink0 : P.e6).set(5, 3, burnt ? P.t2 : P.paper0);
  return g.blit(bite, x - 5, y - 4);
}

export const feastMorsel = (kind, burnt = false) =>
  drawBite(new Grid(9, 9), 4, 4, kind, burnt, true);

// 刚扣掉的一口原来画在哪儿。坐标是盘或锅的中心的相对偏移。
export function feastBiteOffset(kind, portions, left, pot) {
  if (kind === 'fish')
    return [
      [-5, 0],
      [-2, 0],
      [1, -1],
      [4, 0],
    ][3 - left];
  if (kind === 'broth') return [0, 0];
  const [x, y] = portions === 1 ? [12, 7] : clusters[kind][Math.min(3, left)];
  return [x - 12, y - (pot ? 11 : 7)];
}

/** @param {{base?:string, items?:string[], quality?:string}|undefined} dish */
export function feastDishArt(dish, portions, left, pot = false) {
  const kind = feastFoodKind(dish);
  const burnt = dish?.quality === 'burnt';
  const g = new Grid(25, pot ? 20 : 15);
  const deep = pot || kind === 'broth' || kind === 'pumpkin';
  g.ellipse(12, deep ? 12 : 10, 11, 3, SHADOW);
  if (pot) g.rect(0, 8, 4, 3, P.e6).rect(21, 8, 4, 3, P.e6);
  if (deep) {
    g.ellipse(12, 11, 10, 5, P.e6)
      .ellipse(12, 10, 9, 5, P.t2)
      .hline(6, 18, 13, P.t0)
      .ellipse(12, 6, 10, 5, P.e6)
      .ellipse(12, 6, 9, 4, P.t0)
      .ellipse(12, 7, 8, 3, P.t3);
  } else {
    g.ellipse(12, 8, 11, 5, P.n2)
      .ellipse(12, 7, 11, 4, P.w3)
      .ellipse(12, 7, 9, 3, P.w0)
      .hline(6, 17, 4, P.paper0);
  }

  insideEdge(g, P.ink0);
  if (deep) g.hline(7, 9, 3, P.paper0);
  else g.hline(6, 8, 4, P.paper0);
  if (kind === 'fish') {
    if (left === 0) {
      g.line(5, 7, 19, 7, P.e3).line(9, 5, 10, 8, P.e3).line(14, 5, 15, 8, P.e3);
      return g;
    }
    g.poly(
      [
        [3, 4],
        [6, 6],
        [8, 7],
        [3, 10],
        [4, 7],
      ],
      P.e5,
    )
      .line(4, 5, 7, 7, P.t1)
      .poly(
        [
          [16, 5],
          [20, 5],
          [22, 7],
          [20, 9],
          [16, 9],
        ],
        P.c2,
      )
      .set(19, 6, P.h1)
      .set(20, 6, P.e6)
      .set(22, 7, P.e6);
    const cuts = [
      [7, 6, 2],
      [9, 5, 3],
      [12, 4, 3],
      [15, 5, 3],
    ].slice(4 - portions);
    cuts.forEach(([x, y, width], i) => {
      if (i < cuts.length - left) {
        g.line(x, 7, x + width - 1, 8, P.e3).set(x + 1, 9, P.e4);
      } else {
        g.rect(x, y, width, 10 - y, burnt ? P.e6 : P.c2)
          .hline(x, x + width - 1, y, burnt ? P.t2 : P.y0)
          .hline(x, x + width - 1, 7, burnt ? P.ink0 : P.c1);
      }
    });
    return g;
  }

  if (kind === 'broth') {
    if (left > 0) {
      const wide = [0, 4, 6, 7, 8][Math.min(4, left)];
      const pumpkin = dish?.items?.includes('pumpkin');
      g.ellipse(12, 7, wide, left > 2 ? 3 : 2, P.h1)
        .line(12 - wide + 2, 7, 11, 5, P.h0)
        .hline(11, 15, 5, P.h0)
        .line(15, 6, 13, 8, P.y1)
        .hline(11, 13, 8, P.y1);
      if (pumpkin) {
        g.rect(10, 6, 2, 2, P.y2).rect(14, 7, 2, 2, P.y2);
        if (left > 2) g.rect(7, 7, 2, 2, P.y2);
        g.set(12, 6, P.g4).set(13, 8, P.g5);
      }
    } else g.hline(10, 14, 8, P.t1);
    return g;
  }

  const spots = portions === 1 ? [[12, 7]] : clusters[kind];
  const count = Math.min(spots.length, portions, left);
  for (let i = 0; i < count; i++) {
    const [x, y] = spots[i];
    const accent =
      kind === 'mochi'
        ? i === 0
        : pot || !!dish?.items?.some(key => /bean|pork|bacon|egg/.test(key));
    drawBite(g, x, pot ? y - 1 : y, kind, burnt, accent, i);
  }
  return g;
}
