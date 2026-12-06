// 宴席坐姿贴图：22×31，坐上木凳后不再借用站姿的举手或挥锄帧。
// 四个朝向各自重画手臂、坐腿与手边器物，背对镜头的朝向（up）靠手肘与身侧器物分出五种动作。
import { Grid } from './pixel.js';
import { P } from './palette.js';
import { personFrame, lookColors } from './people.js';

const W = 22;
const H = 31;
const OX = 3;

const FIXED = {
  k: P.k1,
  l: P.k0,
  i: P.ink1,
  4: P.t4,
  3: P.t3,
  h: P.h0,
  p: P.paper0,
  r: P.c1,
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
      x: 10, y: 14,
      rows: [
        '..4', '...3l', '....4k', '.....hsi',
        '.....c4i', '.....csi', '.....ii',
      ],
    },
    reach: {
      x: 15, y: 17,
      rows: ['cii', '4csi', '.4li', '.khi', 'i.3', '...4', '....4'],
    },
    pass: {
      x: 15, y: 16,
      rows: ['...prp', 'ci22ww5', '.cc666', '.sski', '.iii'],
    },
    raise: {
      x: 15, y: 11,
      rows: [
        '...2p2', '...w15', '...566', '...kki',
        '.icsi', '.icsi', 'cccsi', '.csi', '..i',
      ],
    },
  },
  up: {
    rest: { x: 15, y: 17, rows: ['csi', 'csi', 'csi', 'si'] },
    bite: {
      x: 15, y: 12,
      rows: [
        '....4', '...h', '.43', '.kki', 'ici',
        'ccci', 'ccssi', 'csssi', 'iiii',
      ],
    },
    reach: {
      x: 15, y: 8,
      rows: [
        '....4', '....4', '....h', '....3', '....4', '...l4',
        '..ckki', '.icci', 'ccsi', 'cci', 'ii',
      ],
    },
    pass: {
      x: 15, y: 15,
      rows: ['...prp', '.i22ww5', 'ccc666', 'isskki', 'iiiii'],
    },
    raise: {
      x: 15, y: 9,
      rows: [
        '...2p2', '...w15', '...566', '...kki', '..cci',
        '..cci', '.ccsi', '.csi', 'cci',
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
        '.....4', '.....l43', '.....kkih4', '...ccii...4',
        'cc.cs', 'icccsi', 'isscii', '.iiisi',
      ],
    },
    reach: {
      x: 9, y: 18,
      rows: [
        'ccccsii', 'cccccc4', 'ccssssk4', 'cciiiiikh',
        '.........3', '..........4', '...........4',
      ],
    },
    pass: {
      x: 9, y: 15,
      rows: [
        '........prp', '.......22ww5', '..iiiii.666',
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

function stripFacingArms(g, C) {
  const removable = new Set([C.cloth, C.shade, C.trim, P.k1, P.ink1]);
  for (let y = 17; y <= 23; y++)
    for (const x of [4, 5, 6, 15, 16, 17]) if (removable.has(g.get(x, y))) g.set(x, y, 0);
  for (const x of [4, 5, 16, 17]) if (g.get(x, 16) === P.ink1) g.set(x, 16, 0);
  // 去掉悬垂站姿手臂后，为露出的衣身两侧补上墨线轮廓。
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

function drawLegs(g, dir, C) {
  if (dir === 'up') {
    for (let x = 6; x <= 15; x++) if (g.opaque(x, 23)) g.set(x, 24, P.ink1);
    return;
  }
  if (dir === 'down') {
    for (const [lx, sx] of [
      [8, 7],
      [12, 12],
    ]) {
      g.rect(lx, 24, 2, 5, C.pants).rect(sx, 29, 3, 1, C.shoe);
      g.vline(lx - 1, 24, 28, P.ink1).vline(lx + 2, 24, 28, P.ink1);
      g.set(sx - 1, 29, P.ink1)
        .set(sx + 3, 29, P.ink1)
        .hline(sx, sx + 2, 30, P.ink1);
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
  const kind = ['rest', 'bite', 'reach', 'pass', 'raise'].includes(pose) ? pose : 'rest';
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
