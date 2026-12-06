import { feastDinerBowl } from './feast-table.js';
import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

export const FEAST_SEALS = ['one', 'two', 'give'];

function rim(w, h, x, y, rx, ry, inside, outside = P.ink0) {
  const g = new Grid(w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const edge = (a, b) => ((i - x) / a) ** 2 + ((j - y) / b) ** 2 <= 1;
      if (edge(rx, ry) && !edge(rx - 2, ry - 2))
        g.set(i, j, edge(rx - 1, ry - 1) ? inside : outside);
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
  return rim(w, h, 6, 4, 6, 4, P.paper0, given ? P.c2 : P.ink0);
}

export const feastArcDot = () => new Grid(2, 2).rect(0, 0, 2, 2, P.c2).set(1, 1, P.paper0);

export function feastSeal(kind) {
  const ink = kind === 'give' ? P.c2 : P.c3;
  const g = new Grid(7, 7).rect(1, 0, 5, 7, ink).rect(0, 1, 7, 5, ink);
  if (kind === 'one') g.hline(1, 5, 2, P.paper0);
  if (kind === 'two') g.hline(2, 4, 1, P.paper0).hline(1, 5, 3, P.paper0);
  if (kind === 'give') g.line(1, 5, 5, 1, P.paper0).line(2, 6, 6, 2, P.paper0);
  return g;
}
