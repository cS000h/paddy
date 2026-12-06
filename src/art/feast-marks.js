import { feastDinerBowl } from './feast-table.js';
import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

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

export const feastRestingChopsticks = () =>
  new Grid(8, 5)
    .hline(0, 7, 1, SHADOW)
    .hline(0, 7, 4, SHADOW)
    .hline(0, 7, 0, P.t3)
    .hline(0, 7, 3, P.t3);

export const feastChopsticksIcon = () =>
  new Grid(16, 16).line(2, 12, 12, 2, P.e4).line(4, 14, 14, 4, P.e4);
