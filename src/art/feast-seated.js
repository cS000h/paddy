// 宴席坐姿贴图：22×31，坐上木凳后不再借用站姿的举手或挥锄帧。
// 四个朝向各自重画手臂、坐腿与手边器物，背对镜头的朝向（up）按手与道具高度分出五种动作。
import { Grid } from './pixel.js';
import { P } from './palette.js';
import { personFrame, lookColors } from './people.js';

const W = 22;
const H = 31;
const OX = 3;

export const SEATED_POSES = Object.freeze(['rest', 'bite', 'reach', 'pass', 'raise']);

// 叠层字符色表：
// - k/l：肤色（k=阴影面 P.k1，l=亮面 P.k0）
// - i：深墨描边（P.ink1）
// - h/4：浅竹筷身（h=P.paper1，与桌面对比度不低于 3:1）与 1px 深木筷尖（4=P.t4）
// - p/v：碗中米饭（p=P.paper0）与青菜点缀（v=P.g5）
// - w/1/2/5/6：白瓷茶杯与小碗的明暗色阶（w=P.w0, 1=P.w1, 2=P.w2, 5=P.w3, 6=P.w4）
const FIXED = {
  k: P.k1,
  l: P.k0,
  i: P.ink1,
  4: P.t4,
  h: P.paper1,
  p: P.paper0,
  v: P.g5,
  w: P.w0,
  1: P.w1,
  2: P.w2,
  5: P.w3,
  6: P.w4,
};

function patch(g, x0, y0, rows, C) {
  for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      g.set(x0 + c, y0 + r, ch === 'c' ? C.cloth : ch === 's' ? C.shade : FIXED[ch]);
    }
}

const LEFT_ARMS = {
  down: { x: 4, y: 17, rows: ['isc', 'isc', 'isc', 'isc', '.ics', '..iskk', '...iii'] },
  up: { x: 4, y: 17, rows: ['isc', 'isc', 'isc', 'isc', '.is'] },
};

// prettier-ignore
const OVERLAYS = {
  down: {
    rest: {
      x: 12, y: 17,
      rows: ['...csi', '...csi', '...csi', '...csi', '..sci', 'kksi', 'iii'],
    },
    bite: {
      x: 12, y: 14,
      rows: [
        '4', '.h', '..hl', '...hki', '...csi', '...csi', '...csi', '...ii',
      ],
    },
    reach: {
      x: 15, y: 17,
      rows: ['cii', 'hcsi', '.hli', '.khi', '..h', '...h', '....4'],
    },
    pass: {
      x: 15, y: 16,
      rows: ['...ppvp', 'ci22ww5', '.cc666', '.sski', '.iii'],
    },
    raise: {
      x: 15, y: 11,
      rows: [
        '...2p2', '...w15', '...566', '....i', '..ikki',
        '.icsi', '.icsi', 'cccsi', '.csi', '..i',
      ],
    },
  },
  up: {
    rest: { x: 15, y: 17, rows: ['csi', 'csi', 'csi', 'si'] },
    bite: {
      // 只在嘴颊高度微展手肘与肩侧小筷，整条手臂不抬过耳朵（y >= 13）。
      x: 15, y: 13,
      rows: ['..h', '.kh', 'icci', 'ccssi', 'cssi', 'csii', 'ii'],
    },
    reach: {
      // 背对镜头时往上伸过头顶（y = 3..8），露出浅竹色筷身与 1px 筷尖。
      x: 15, y: 3,
      rows: [
        '..4', '..h', '..h', '..h', '..h', '..h',
        '.lki', '.cci', 'icci', 'ccsi', 'ccsi', 'csi', 'csi', 'si', 'i',
      ],
    },
    pass: {
      x: 15, y: 15,
      rows: ['...ppvp', '.i22ww5', 'ccc666', 'isskki', 'iiiii'],
    },
    raise: {
      // 屈肘外折抬腕持杯，上臂自肩部（y = 17）外展接前臂上举，比例匀称并与 bite/reach 分明。
      x: 15, y: 5,
      rows: [
        '...2p2', '...w15', '...566', '..ilki', '..icsi', '..icsi',
        '..icsi', '..icsi', '..icsi', '.iccsi', 'icccsi', 'ccssii', 'iiiii',
      ],
    },
  },
  right: {
    rest: {
      x: 9, y: 18,
      rows: ['cs', 'cs', 'cs', 'iccc', 'i.sss', '.iiiikki'],
    },
    bite: {
      x: 9, y: 14,
      rows: [
        '.....4', '.....lh', '.....kkih', '...ccii..h',
        'cc.cs', 'icccsi', 'isscii', '.iiisi',
      ],
    },
    reach: {
      // 压平到约 20° 向前略向下，筷尖停在 y = 21 桌面高度，不戳向小腿。
      x: 9, y: 18,
      rows: ['ccccsii', 'cccccch', 'ccsssskhh', 'cciiiiikh4'],
    },
    pass: {
      x: 9, y: 15,
      rows: [
        '........ppvp', '.......22ww5', '..iiiii.666',
        'cccccccckk', 'cssssssskki', 'ciiiiiiiii',
      ],
    },
    raise: {
      x: 9, y: 11,
      rows: [
        '.........2p2', '.........w15', '.........566', '........lkki',
        '.......ccsi', '.....cccsi', '.....sccsi', '..sssssi', '...iiii',
      ],
    },
  },
};

/** 去掉正面/背面站姿下垂手臂并补齐衣侧描边，供坐姿叠层与 L1 校验复用。 */
export function stripFacingArms(g, C) {
  const removable = new Set([C.cloth, C.shade, C.trim, P.k1, P.ink1]);
  for (let y = 17; y <= 23; y++)
    for (const x of [4, 5, 6, 15, 16, 17]) if (removable.has(g.get(x, y))) g.set(x, y, 0);
  for (const x of [4, 5, 16, 17]) if (g.get(x, 16) === P.ink1) g.set(x, 16, 0);
  for (let y = 17; y <= 23; y++) {
    if (g.opaque(7, y) && !g.opaque(6, y)) g.set(6, y, P.ink1);
    if (g.opaque(14, y) && !g.opaque(15, y)) g.set(15, y, P.ink1);
  }
}

function stripSideArm(g) {
  for (let y = 18; y <= 23; y++) {
    const back = g.get(9, y);
    const front = g.get(12, y);
    g.set(10, y, back);
    g.set(11, y, front && front !== P.k1 ? front : back);
  }
}

/** 正面坐姿小腿深一阶配色，覆盖 LOOKS 与 garments.js coats 的全部裤色。 */
export const SHIN_SHADE = new Map([
  [P.ink3, P.ink2],
  [P.ink2, P.r3],
  [P.ink1, P.ink0],
  [P.u1, P.u2],
  [P.u2, P.ink1],
  [P.t2, P.t3],
  [P.t3, P.t4],
  [P.r2, P.r3],
  [P.r3, P.r4],
  [P.i2, P.i3],
  [P.i3, P.ink1],
  [P.n3, P.ink1],
  [P.p2, P.p3],
]);

function drawLegs(g, dir, C) {
  if (dir === 'up') {
    for (let x = 6; x <= 15; x++) if (g.opaque(x, 23)) g.set(x, 24, P.ink1);
    return;
  }
  if (dir === 'down') {
    // 正面坐姿：双膝向外撑宽前伸（y = 24..25），膝下暗色小腿收窄垂落并留出凳面间隙。
    const shin = SHIN_SHADE.get(C.pants) ?? C.pants;
    g.hline(10, 11, 24, P.ink1);
    for (const [kx, cx] of [
      [6, 7],
      [13, 13],
    ]) {
      g.rect(kx, 24, 3, 2, C.pants)
        .vline(kx - 1, 24, 25, P.ink1)
        .vline(kx + 3, 24, 25, P.ink1)
        .rect(cx, 26, 2, 2, shin)
        .rect(cx, 28, 2, 1, C.shoe)
        .vline(cx - 1, 26, 28, P.ink1)
        .vline(cx + 2, 26, 28, P.ink1)
        .hline(cx, cx + 1, 29, P.ink1);
    }
    return;
  }
  // 侧坐腿：大腿平搭在凳面上，膝头实心接小腿落地，避免膝弯处出现透底缺口。
  g.rect(8, 24, 8, 1, C.pants)
    .rect(8, 25, 9, 1, C.pants)
    .rect(13, 26, 4, 1, C.pants)
    .rect(14, 27, 3, 2, C.pants)
    .rect(14, 29, 4, 1, C.shoe);
  g.vline(7, 24, 25, P.ink1)
    .hline(8, 12, 26, P.ink1)
    .vline(13, 27, 29, P.ink1)
    .hline(14, 17, 30, P.ink1)
    .set(18, 29, P.ink1)
    .vline(17, 25, 28, P.ink1)
    .set(16, 24, P.ink1)
    .set(15, 23, P.ink1);
}

/** 画出某外观、朝向、动作的坐姿贴图（22×31）。 */
export function feastSeated(look, dir, pose = 'rest') {
  if (dir === 'left') {
    return new Grid(W, H).blit(feastSeated(look, 'right', pose), 0, 0, { flipX: true });
  }
  const kind = SEATED_POSES.includes(pose) ? pose : 'rest';
  const frame = personFrame(look, dir, 'stand');
  const g = new Grid(W, H);
  const maxY = dir === 'up' ? 23 : 24;
  for (let y = 0; y <= maxY; y++)
    for (let x = 0; x < frame.w; x++) {
      const c = frame.get(x, y);
      if (c) g.set(x + OX, y, c);
    }
  const C = lookColors(look);
  if (dir === 'right') stripSideArm(g);
  else stripFacingArms(g, C);
  drawLegs(g, dir, C);
  if (LEFT_ARMS[dir]) patch(g, LEFT_ARMS[dir].x, LEFT_ARMS[dir].y, LEFT_ARMS[dir].rows, C);
  const spec = OVERLAYS[dir][kind];
  patch(g, spec.x, spec.y, spec.rows, C);
  return g;
}
