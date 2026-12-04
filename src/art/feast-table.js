import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';
import { wareArt } from './ware.js';

export function feastTablePart(part) {
  const g = new Grid(16, 20);
  const x0 = part === 'left' ? 1 : 0;
  const x1 = part === 'right' ? 14 : 15;
  const width = x1 - x0 + 1;
  g.rect(x0, 16, width, 2, SHADOW)
    .rect(x0, 2, width, 11, P.t0)
    .hline(x0, x1, 2, P.n2)
    .hline(x0, x1, 3, P.h1)
    .hline(x0, x1, 7, P.t1)
    .hline(x0, x1, 11, P.h2)
    .rect(x0, 13, width, 2, P.n1)
    .hline(x0, x1, 15, P.n2);
  if (part !== 'middle') {
    const edge = part === 'left' ? x0 : x1;
    const leg = part === 'left' ? 3 : 11;
    g.vline(edge, 2, 15, P.n2).rect(leg, 15, 2, 4, P.n2);
  }
  return g;
}

export function feastTableSetting(state, variant = 0) {
  if (state === 'emptyBowl') {
    const { grid } = wareArt('bowl_table');
    return grid.hline(2, 6, 2, P.w2).hline(2, 6, 3, P.w2).hline(3, 5, 3, P.paper0);
  }
  const g = new Grid(16, 11);
  if (state === 'fullPlate') {
    const plate = wareArt('plate_table').grid;
    g.blit(plate, (g.w - plate.w) >> 1, (g.h - plate.h) >> 1);
    const food = [P.h0, P.g4, P.c0][variant % 3];
    g.ellipse(8, 5, 4, 2, food).line(6, 5, 9, 4, P.paper0).set(10, 6, P.h2);
  }
  if (state === 'teaBowl') {
    g.ellipse(8, 6, 3, 2, P.n2).ellipse(8, 5, 3, 2, P.w1).hline(7, 9, 5, P.t1);
  }
  return g;
}
