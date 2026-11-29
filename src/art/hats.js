// 头上戴的斗笠、草帽（A-40 回稿第一节）：和发式同一个 16×32 格子，盖在人物和发式上面。
// 戴帽时帽檐以上的头发去掉（几种高髻顶出帽子），垂在帽檐下的辫子、马尾照常露着。
import { Grid, fromText } from './pixel.js';
import { P } from './palette.js';
import { LEGEND } from './yard-fix.js';
import { HAT_SKETCHES as H } from './hat-sketches.js';

export const HAT_IDS = ['douli', 'straw'];
// 帽檐压在第 7 行；这一行以上的头发让给帽子
const BRIM_TOP = 7;
// 帽檐在额头上的肉色投影不描边，不然额头会多一道墨线压住眉眼
const SKIN = new Set(['5', '6', '7']);

function layer(rows) {
  const plain = rows.map(r => [...r].map(c => (SKIN.has(c) ? '.' : c)).join(''));
  const skin = rows.map(r => [...r].map(c => (SKIN.has(c) ? c : '.')).join(''));
  const w = rows[0].length;
  return new Grid(w, rows.length)
    .blit(fromText(plain, LEGEND), 0, 0)
    .outline(P.ink1)
    .blit(fromText(skin, LEGEND), 0, 0);
}

/** 一顶帽子戴在头上的一层：view 是 down、up、right（朝左由人物那边整帧翻过去）。 */
export function hatLayer(id, view) {
  const rows = H[`hat_${id}_${view}`];
  if (!rows) throw new Error('没有这顶帽子的图：' + id + '/' + view);
  return layer(rows);
}

/** 给画好的一帧戴上帽子：drop 是落锄那帧头往下沉的那 1 像素。 */
export function wearHat(g, id, view, drop = 0) {
  for (let y = 0; y < BRIM_TOP + drop; y++) for (let x = 0; x < g.w; x++) g.set(x, y, 0);
  return g.blit(hatLayer(id, view), 0, drop);
}

/** 布摊上的图标（16×16），和戴在头上的是同一顶。 */
export function hatIcon(id) {
  const rows = H['icon_' + id];
  if (!rows) throw new Error('没有这顶帽子的图标：' + id);
  return layer(rows);
}
