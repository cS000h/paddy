// 饭桌上和手上的碗锅（A-40 回稿第四节）：砂锅、铁锅、海碗、浅盘各有端在手上和摆在桌上两样，
// 还有吃完的脏碗盘和抱在手上的一摞。照实际大小画，画面不再缩放。字符画在 yard-sketches.js。
import { yardSprite } from './yard-build.js';
import { YARD_SKETCHES as Y } from './yard-sketches.js';

export const WARE_NAMES = Object.keys(Y)
  .filter(k => k.startsWith('ware_'))
  .map(k => k.slice(5));

/** 一样碗锅：{grid, ax, ay}，name 如 'bowl_table'、'plate_held'、'dirty_stack'。 */
export function wareArt(name) {
  const rows = Y['ware_' + name];
  if (!rows) throw new Error('没有这样碗锅的图：' + name);
  return yardSprite(rows);
}
