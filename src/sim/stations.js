// 每个地点有走得到的物件；命令、提示用同一份距离检查。
import { MAPS, actAt } from '../content/maps/index.js';
import { near } from './plugins/people.js';

/** 跟前那件做得了 station 这类事的物件（地图上写的那一份：label、build、borrow……），没有是 null。 */
export function stationAt(w, people, station, at = null) {
  const p = people.me(w),
    here = at || p;
  for (const [, x, y] of MAPS[p.map].objects) {
    const thing = actAt(MAPS[p.map], x, y);
    if (thing?.station === station && near(here, { x, y })) return thing;
  }
  return null;
}

export const atStation = (w, people, station, at = null) => !!stationAt(w, people, station, at);
