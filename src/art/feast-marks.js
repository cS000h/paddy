import { Grid } from './pixel.js';
import { P } from './palette.js';

export const FEAST_MARKS = ['focus', 'picked', 'given', 'both'];

const CORNERS = [
  [1, 3, 1, -1],
  [22, 3, -1, -1],
  [1, 11, 1, 1],
  [22, 11, -1, 1],
];

// 四角留在盘面之外；有两种选择时保留两种器物，不靠框的颜色区分。
function corners(g, base, light) {
  for (const [x, y, dx, dy] of CORNERS) {
    g.line(x, y, x, y + 2 * dy, base).line(x, y + 2 * dy, x + 3 * dx, y + 2 * dy, base);
    g.set(x + dx, y + dy, light);
  }
}

function chopsticks(g) {
  g.line(19, 10, 22, 7, P.t3).line(20, 11, 23, 8, P.t1);
}

function tinyBowl(g) {
  g.hline(1, 5, 6, P.h1).hline(2, 4, 7, P.paper0).hline(2, 4, 8, P.h1);
}

export function feastPlateMark(state) {
  const g = new Grid(24, 15);
  const picked = state === 'picked' || state === 'both';
  const given = state === 'given' || state === 'both';
  if (picked) corners(g, P.y1, P.h3);
  else if (given) corners(g, P.h1, P.h1);
  else corners(g, P.ink3, P.paper0);
  if (picked) chopsticks(g);
  if (given) tinyBowl(g);
  return g;
}

// 头顶小签和盘边小碗分开，避免让菜对象不清楚。
export function feastGuestBowl(filled = false) {
  const g = new Grid(7, 7);
  const ink = filled ? P.h1 : P.ink3;
  g.hline(0, 6, 2, ink).hline(1, 5, 3, filled ? P.h1 : P.paper0);
  g.set(1, 4, ink).set(5, 4, ink).hline(2, 4, 5, ink);
  if (filled) g.hline(2, 4, 4, P.h1);
  return g;
}
