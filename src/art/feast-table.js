import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';
import { drawFood } from './dish-food.js';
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

export function feastTableSetting(state, variant = 0, portions = 4, selection = null) {
  if (state === 'emptyBowl') {
    const { grid } = wareArt('bowl_table');
    return grid.hline(2, 6, 2, P.w2).hline(2, 6, 3, P.w2).hline(3, 5, 3, P.paper0);
  }
  const g = new Grid(16, 11);
  if (state === 'fullPlate') {
    const plate = wareArt('plate_table').grid;
    g.blit(plate, (g.w - plate.w) >> 1, (g.h - plate.h) >> 1);
    const food = [P.h0, P.g4, P.c0][variant % 3];
    g.ellipse(8, 5, Math.min(4, portions + 1), portions > 1 ? 2 : 1, food);
    if (selection) {
      const details = new Grid(64, 50);
      drawFood(details, selection, 0, true);
      const radius = Math.min(portions + 1, 4);
      for (let dx = -radius; dx <= radius; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const ink = details.get(31 + dx * 3, 25 + dy * 2);
          if (ink) g.set(8 + dx, 5 + dy, ink);
        }
    }
    if (!selection && portions > 2) g.line(6, 5, 9, 4, P.paper0).set(10, 6, P.h2);
  }
  if (state === 'teaBowl') {
    g.ellipse(8, 6, 3, 2, P.n2).ellipse(8, 5, 3, 2, P.w1).hline(7, 9, 5, P.t1);
  }
  return g;
}
