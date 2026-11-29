// 屋里展陈位上摆出来的五样小东西（A-40 回稿第五节）：比背包图标小，带接地影，底边平，搁在任何台面上。
// 字符画在 room-sketches-c.js，用 A-39 室内色、描深木墨。
import { roomSprite } from './room-kit.js';
import { ROOM_SKETCHES as R } from './room-sketches.js';

export const DISPLAY_NAMES = Object.keys(R)
  .filter(k => k.startsWith('disp_'))
  .map(k => k.slice(5));

/** 摆出来的样子：{grid, ax, ay}；没有专门画的返回 null（画面退回去用裁过的物品图标）。 */
export function displayArt(id) {
  const rows = R['disp_' + id];
  return rows ? roomSprite(rows) : null;
}
