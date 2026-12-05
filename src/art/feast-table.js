import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';
import { personFrame } from './people.js';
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
  if (state === 'teaBowl') {
    return new Grid(25, 13)
      .ellipse(12, 7, 6, 3, P.n2)
      .ellipse(12, 6, 5, 3, P.w2)
      .hline(9, 14, 6, P.t1)
      .set(9, 5, P.paper0);
  }
  if (state === 'riceCup') {
    return new Grid(13, 11)
      .ellipse(6, 7, 4, 2, P.n2)
      .ellipse(6, 6, 4, 2, P.w2)
      .ellipse(6, 5, 3, 2, P.paper0)
      .set(6, 4, P.h1);
  }
  const g = new Grid(24, 15);
  const filled = state === 'fullPlate';
  const { grid } = wareArt(filled ? 'plate_table' : 'bowl_table');
  // 留出清楚的青瓷外缘，再用实像素画一粒米、一块肉；不再从整盘贴图稀疏取样。
  g.ellipse(12, 9, 10, 4, P.n2)
    .ellipse(12, 7, 10, 4, P.w2)
    .ellipse(12, 7, 8, 3, P.w0)
    .hline(6, 17, 4, P.paper0);
  g.blit(grid, (g.w - grid.w) >> 1, (g.h - grid.h) >> 1);
  if (!filled) return g.ellipse(12, 7, 7, 2, P.w3).hline(8, 15, 7, P.w1);
  const items = selection?.items || [];
  const meat = items.some(i => /fish|pork|chicken|duck|liver/i.test(i));
  const fish = items.some(i => /fish|carp/i.test(i));
  const rice = items.some(i => /rice|grain/i.test(i));
  const bacon = items.includes('bacon') || items.includes('pork');
  const bean = items.includes('bean');
  const squash = items.includes('pumpkin');
  const burnt = selection?.quality === 'burnt';
  const [base, light, garnish] = burnt
    ? [P.e6, P.t2, P.c2]
    : rice
      ? squash
        ? [P.y2, P.y0, P.c1]
        : [P.h1, P.paper0, bean ? P.c3 : bacon ? P.c1 : P.y2]
      : meat
        ? [P.t3, P.c0, P.g5]
        : [
            [P.g6, P.g3, P.y0],
            [P.c1, P.y1, P.g5],
            [P.t2, P.h0, P.g5],
          ][variant % 3];
  const width = Math.min(8, Math.max(3, portions * 2 + 1));
  g.ellipse(12, 7, width, 3, base);
  if (fish && !rice) {
    g.ellipse(12, 7, width - 1, 2, light)
      .line(5, 5, 8, 7, base)
      .line(5, 9, 8, 7, base);
    g.set(15, 6, P.n3).hline(9, 12, 6, P.paper0);
  }
  for (const [i, [x, y]] of [
    [-6, 0],
    [-3, -1],
    [0, 0],
    [3, -1],
    [6, 0],
    [-4, 1],
    [2, 1],
    [5, 2],
  ].entries()) {
    if (Math.abs(x) > width - 1) continue;
    if (!fish || rice) g.rect(12 + x, 6 + y, rice ? 2 : 3, rice ? 1 : 2, light);
    if (bacon && rice && i % 2 === 0) g.rect(11 + x, 6 + y, 2, 2, garnish);
    else if (i % 2 === 0 || rice) g.set(12 + x, 7 + y, garnish);
    if (bean && i % 2 === 1) g.set(11 + x, 7 + y, garnish);
  }
  return g;
}

export const feastPlates = [
  [-27, -12],
  [-5, -23],
  [21, -17],
  [40, -5],
  [27, 9],
  [-33, 8],
  [-4, 20],
  [-13, 7],
  [8, 7],
];

// 碗坐在桌沿内侧；这里和夹菜落点共用同一组坐标。
export const feastCups = [
  [-22, -24],
  [11, -28],
  [-47, -1],
  [38, -18],
  [43, 6],
  [21, 20],
  [-24, 20],
];

export const feastDinerBowl = () =>
  new Grid(13, 11)
    .ellipse(7, 8, 5, 2, SHADOW)
    .hline(4, 8, 8, P.t2)
    .ellipse(6, 6, 4, 2, P.w4)
    .ellipse(6, 5, 5, 2, P.w2)
    .ellipse(6, 4, 5, 2, P.paper0)
    .ellipse(6, 4, 4, 1, P.w3)
    .hline(4, 7, 3, P.w1);

export const feastTableSize = { rx: 56, ry: 34, originY: 38, height: 86 };

export function feastRoundTable() {
  const g = new Grid(116, 86);
  g.ellipse(58, 68, 52, 14, SHADOW);
  for (const [x, y, length] of [
    [18, 55, 13],
    [40, 65, 15],
    [77, 65, 15],
    [95, 54, 15],
  ]) {
    g.ellipse(x + 1, y + length, 6, 2, SHADOW)
      .rect(x - 3, y, 8, length, P.e6)
      .rect(x - 2, y, 3, length - 1, P.t2)
      .rect(x - 1, y + 2, 1, length - 4, P.t0);
  }
  g.ellipse(58, 46, 56, 33, P.e6)
    .ellipse(58, 43, 56, 33, P.t2)
    .ellipse(58, 38, 56, 34, P.t3)
    .ellipse(58, 37, 55, 33, P.t0)
    .ellipse(58, 36, 53, 31, P.t1);
  for (let y = 10; y < 66; y += 7) {
    const span = Math.floor(51 * Math.sqrt(1 - ((y - 36) / 31) ** 2));
    g.hline(58 - span, 58 + span, y, P.t2).hline(61 - span, 57 + span, y + 1, P.t0);
  }
  return g.hline(39, 77, 66, P.t0).hline(40, 76, 69, P.h2);
}

export function feastStool(player = false) {
  return new Grid(20, 16)
    .ellipse(10, 14, 9, 2, SHADOW)
    .rect(3, 7, 3, 8, P.e6)
    .rect(14, 7, 3, 8, P.e6)
    .vline(3, 9, 13, P.t1)
    .vline(14, 9, 14, P.t1)
    .rect(1, 3, 18, 6, P.t3)
    .rect(2, 2, 16, 5, player ? P.h1 : P.t0)
    .hline(3, 16, 3, player ? P.h0 : P.t1)
    .hline(4, 15, 6, player ? P.t0 : P.t2);
}

export function feastPot() {
  return new Grid(23, 21)
    .ellipse(11, 17, 9, 3, SHADOW)
    .rect(0, 10, 4, 3, P.e6)
    .rect(19, 10, 4, 3, P.e6)
    .ellipse(11, 11, 9, 7, P.t3)
    .ellipse(11, 12, 8, 5, P.t2)
    .hline(6, 14, 15, P.t0)
    .ellipse(11, 8, 9, 5, P.e6)
    .ellipse(11, 7, 8, 4, P.t0)
    .hline(6, 15, 7, P.h1)
    .rect(9, 1, 5, 3, P.t3)
    .hline(9, 13, 1, P.h0);
}

export function feastSteam(frame) {
  const g = new Grid(18, 21);
  for (const [x, y, a] of [
    [6, 17, 0.9],
    [7, 15, 0.86],
    [8, 12, 0.7],
    [7, 9, 0.55],
    [6, 6, 0.4],
    [8, 4, 0.27],
  ]) {
    g.wash(x + frame, y - frame * 2, P.paper0, a);
    g.wash(x + frame + 1, y - frame * 2 + 1, P.w0, a * 0.65);
    g.wash(17 - x - frame, y - frame, P.paper0, a * 0.7);
  }
  return g;
}

export function feastSeated(look, dir, pose) {
  const frame = personFrame(
    look,
    dir,
    pose === 'bite' ? 'raise' : pose === 'reach' ? 'strike' : 'stand',
  );
  const g = new Grid(22, 31);
  for (let y = 0; y <= (dir === 'up' ? 23 : 24); y++)
    for (let x = 0; x < frame.w; x++) {
      const c = frame.get(x, y);
      if (c) g.set(x + 3, y, c);
    }
  const cuff = frame.get(8, 25) || P.e4;
  if (dir === 'left' || dir === 'right') {
    // 大腿搭在凳面上，膝盖前送，鞋跟落在凳腿前。
    const toe = dir === 'left' ? 5 : 15;
    g.hline(Math.min(toe, 10), Math.max(toe + 2, 12), 24, P.ink1)
      .rect(toe, 25, 3, 3, cuff)
      .rect(toe, 28, 3, 2, P.ink1);
  } else if (dir === 'up') {
    // 背对镜头时，腿在凳面与桌子的另一侧；镜头只看得到落在凳面上的衣摆。
    g.hline(7, 14, 24, P.ink1);
  } else {
    g.rect(6, 24, 3, 4, cuff)
      .rect(13, 24, 3, 4, cuff)
      .hline(5, 8, 29, P.ink1)
      .hline(13, 16, 29, P.ink1);
  }
  if (pose !== 'rest') {
    const chop = pose === 'reach' ? 4 : 2;
    if (dir === 'right') g.line(16, 19, 16 + chop, 17, P.h0);
    if (dir === 'left') g.line(5, 19, 5 - chop, 17, P.h0);
    if (dir === 'down') g.line(13, 18, 17, 18 + chop, P.h0);
    if (dir === 'up') g.line(15, 17, 17, 15 - chop, P.h0);
  }
  return g;
}

export function feastLanterns() {
  const g = new Grid(27, 36);
  g.ellipse(13, 33, 8, 2, SHADOW)
    .rect(12, 4, 3, 29, P.e6)
    .vline(12, 7, 30, P.t1)
    .rect(3, 3, 21, 3, P.t3)
    .hline(3, 23, 3, P.t0);
  for (const [x, y] of [
    [6, 11],
    [20, 13],
  ]) {
    g.vline(x, 5, y, P.t4)
      .ellipse(x, y + 4, 5, 5, P.c3)
      .ellipse(x, y + 4, 4, 4, P.c1)
      .vline(x - 2, y + 2, y + 6, P.c0)
      .hline(x - 2, x + 2, y + 9, P.h1)
      .vline(x, y + 10, y + 13, P.c2);
  }
  return g;
}

export function feastSideStand(festive) {
  const g = new Grid(38, 28);
  g.ellipse(18, 24, 17, 3, SHADOW)
    .rect(5, 13, 4, 12, P.e6)
    .rect(28, 13, 4, 12, P.e6)
    .rect(2, 9, 34, 7, P.t2)
    .rect(3, 8, 32, 4, P.t0)
    .hline(3, 34, 14, P.t3);
  if (festive)
    g.rect(5, 8, 28, 11, P.c2)
      .rect(6, 8, 26, 5, P.c1)
      .hline(6, 31, 17, P.h1)
      .hline(8, 29, 19, P.c3);
  for (const x of [10, 28]) {
    g.ellipse(x, 8, 6, 3, P.n2).ellipse(x, 6, 5, 3, P.w2);
    if (festive) {
      g.ellipse(x, 5, 4, 2, P.h0)
        .set(x - 2, 4, P.c1)
        .set(x + 2, 5, P.c1);
    } else {
      g.ellipse(x, 5, 3, 1, P.t1).set(x - 2, 4, P.paper0);
    }
  }
  return g;
}

export function feastHarvestBundle() {
  const g = new Grid(22, 21);
  g.ellipse(11, 18, 10, 2, SHADOW)
    .ellipse(11, 13, 9, 5, P.h3)
    .ellipse(11, 11, 9, 4, P.t1)
    .hline(3, 18, 12, P.h2)
    .hline(4, 17, 14, P.h2)
    .hline(6, 15, 16, P.h1);
  for (const [x, y] of [
    [4, 5],
    [7, 3],
    [10, 2],
    [14, 3],
    [17, 5],
  ]) {
    g.line(11, 13, x, y, P.h3).line(x, y, x + 1, y + 4, P.h0);
    g.set(x - 1, y + 2, P.h1).set(x + 2, y + 2, P.y1);
  }
  return g;
}
