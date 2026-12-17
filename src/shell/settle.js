// 来历是一整页：留下认得的人和旧物，不再把互不相干的几户拼成一户。
import { ORIGINS } from '../content/settle.js';
import { TEMPERS } from '../content/traits.js';

export const ORIGIN_IDS = Object.freeze(Object.keys(ORIGINS));

// 调试和回放都从这一户起步，方便照旧跟着石伯进院。
export const FIRST_SHEET = Object.freeze({
  origin: 'uncle-field',
  family: 'calm',
  own: 'shy',
});

/** 家里已经带来的性子不能再算一回，同一对的另一面也不能挑。 */
export const locked = (sheet, id) => TEMPERS[id].pair === TEMPERS[sheet.family].pair;

// 换一页或重选家传性子时，自己的选择只要还合得来，就原样留下。
function fit(origin, family, own) {
  const sheet = { origin, family, own };
  if (!own || locked(sheet, own)) sheet.own = Object.keys(TEMPERS).find(id => !locked(sheet, id));
  return sheet;
}

export function startSheet() {
  const origin = ORIGIN_IDS[0];
  return fit(origin, ORIGINS[origin].families[0].temper, null);
}

export function cycleSheet(sheet, dir) {
  const at = ORIGIN_IDS.indexOf(sheet.origin);
  const n = ORIGIN_IDS.length;
  const origin = ORIGIN_IDS[(at + (dir < 0 ? -1 : 1) + n) % n];
  const families = ORIGINS[origin].families;
  const prior = families.find(f => f.temper === sheet.family);
  return fit(origin, (prior ?? families[0]).temper, sheet.own);
}

export function pickTemper(sheet, key, id) {
  if (key === 'family' && ORIGINS[sheet.origin].families.some(f => f.temper === id)) {
    return fit(sheet.origin, id, sheet.own);
  }
  if (key === 'own' && Object.hasOwn(TEMPERS, id) && !locked(sheet, id)) {
    return { ...sheet, own: id };
  }
  return sheet;
}
