import { feastDinerBowl } from './feast-table.js';
import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

export const FEAST_SEALS = ['one', 'two', 'give'];

function rim(w, h, x, y, rx, ry, inside) {
  const g = new Grid(w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const edge = (a, b) => ((i - x) / a) ** 2 + ((j - y) / b) ** 2 <= 1;
      if (edge(rx, ry) && !edge(rx - 2, ry - 2))
        g.set(i, j, edge(rx - 1, ry - 1) ? inside : P.ink0);
    }
  return g;
}

export function feastPlateRim(pot = false) {
  return rim(pot ? 25 : 24, pot ? 20 : 15, 12, pot ? 8 : 7, 11, pot ? 7 : 5, P.paper0);
}

export function feastLiftShadow() {
  return new Grid(24, 15).ellipse(12, 9, 10, 4, SHADOW);
}

export function feastBowlRim(given = false) {
  const { w, h } = feastDinerBowl();
  return rim(w, h, 6, 4, 6, 4, given ? P.c1 : P.paper0);
}

export const feastArcDot = () => new Grid(3, 3).rect(0, 0, 3, 3, P.c2).set(1, 1, P.paper0);

// 同一张方印的剪影不随状态变；空位只在剪影内把笔画换成虚线。
export function feastSeal(kind, solid = true) {
  const g = new Grid(7, 7).rect(0, 0, 7, 7, P.ink0);
  const ink = kind === 'give' ? P.c2 : P.c3;
  g.rect(1, 1, 5, 5, P.paper0);
  if (solid) g.rect(1, 1, 5, 5, ink);
  else
    for (const [x, y] of [
      [1, 1],
      [3, 1],
      [5, 1],
      [1, 3],
      [5, 3],
      [1, 5],
      [3, 5],
      [5, 5],
    ])
      g.set(x, y, ink);
  const glyph = solid ? P.paper0 : ink;
  if (kind === 'one') g.hline(2, 4, 3, glyph);
  if (kind === 'two') g.hline(2, 4, 2, glyph).hline(2, 4, 4, glyph);
  if (kind === 'give') {
    g.set(1, 2, glyph).set(2, 3, glyph).set(2, 4, glyph).set(1, 5, glyph);
    g.vline(4, 1, 5, glyph).set(5, 3, glyph).hline(3, 5, 5, glyph);
  }
  return g;
}
