import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

// 和各席的饭碗同序，落在桌沿，不占公锅和菜盘的位置。
export const feastTeaCups = [
  [-32, -21],
  [21, -28],
  [-48, 7],
  [26, -7],
  [44, 14],
  [11, 24],
  [-18, 27],
];

export const feastTeaCup = () =>
  new Grid(7, 6)
    .hline(2, 4, 5, SHADOW)
    .ellipse(3, 3, 3, 1, P.e4)
    .hline(2, 4, 4, P.e2)
    .ellipse(3, 2, 3, 1, P.h0)
    .hline(1, 5, 2, P.t2)
    .hline(2, 4, 2, P.y2)
    .set(2, 2, P.y1)
    .hline(2, 4, 1, P.paper0);

export function feastTeaPot() {
  const g = new Grid(16, 11);
  g.ellipse(7, 9, 5, 1, SHADOW)
    .ellipse(12, 6, 3, 2, P.room4)
    .ellipse(12, 6, 2, 1, 0)
    .line(0, 3, 5, 7, P.room4)
    .line(1, 3, 5, 6, P.u1)
    .ellipse(7, 6, 5, 3, P.room4)
    .ellipse(7, 6, 4, 2, P.room0)
    .hline(4, 8, 5, P.u1)
    .hline(6, 10, 7, P.room1)
    .hline(4, 11, 3, P.room4)
    .hline(5, 10, 2, P.u1)
    .rect(6, 1, 3, 2, P.t2)
    .set(7, 0, P.room4);
  return g;
}

export function setFeastTeaPot(counter) {
  const pot = feastTeaPot();
  for (let y = 0; y < pot.h; y++)
    for (let x = 0; x < pot.w; x++) {
      const color = pot.get(x, y);
      if (color) counter.set(x + 3, y + 13, color);
    }
  return counter;
}
