import { FEASTS } from '../content/almanac.js';
import { CALENDAR, dateOf } from '../content/calendar.js';
import { HARVEST_CLOSE, HARVEST_STEPS } from '../content/harvest-steps.js';
import { PADDY } from '../content/paddy.js';
import { plainOf } from '../content/pantry.js';

const step = id => ({ id: 'harvest.' + id, ...HARVEST_STEPS[id] });

/**
 * 非秋社日只用日期和时间，秋社日再由端口提供田地、行囊和宴席信息。
 * @param {{today: string, yesterday: string, minute: number,
 * paddy?: {poundItem: string, sheaves: {japonica: number, glutinous: number},
 * strips: Array<{canReap: boolean, cutBy?: string}>},
 * pack?: {newRice: number, stickyRice: number, grain: number, stickyGrain: number},
 * table?: {hands: object[], dishes: object[]}, dishes?: object[],
 * banquet?: {result: object, open: boolean}}} view
 */
export function harvestStep({ today, yesterday, minute, paddy, pack, table, dishes, banquet }) {
  if (today !== 'qiushe')
    return yesterday === 'qiushe' && minute < CALENDAR.morningEnd ? step('news') : null;
  if (banquet.result) return step('sleep');
  if (minute >= HARVEST_CLOSE) return step('closed');
  if (table.hands.length) return step(banquet.open ? 'serve' : 'wait');

  const late = minute > HARVEST_CLOSE - 120 && minute < HARVEST_CLOSE;
  const prepare = id => step(late ? 'late' : id);
  if (dishes.length || table.dishes.length) return prepare('carry');
  if (pack.newRice || pack.stickyRice) return prepare('cook');
  if (paddy.poundItem || pack.grain >= PADDY.grainN || pack.stickyGrain >= PADDY.grainN)
    return prepare('mill');
  if (paddy.sheaves.japonica || paddy.sheaves.glutinous) return prepare('thresh');
  if (paddy.strips.some(strip => strip.canReap && !strip.cutBy)) return prepare('reap');
  return step('sit');
}

export function harvestStepFor(game) {
  const { day, minute } = game.ask('clock');
  const { today } = game.ask('almanac');
  const previous = day > 1 ? dateOf(day - 1) : null;
  const feast = FEASTS.qiushe;
  const yesterday =
    previous?.season === feast.season && previous.dayOfSeason === feast.day ? 'qiushe' : null;
  if (today?.id !== 'qiushe') return harvestStep({ today: today?.id, yesterday, minute });

  const pack = { grain: 0, stickyGrain: 0, newRice: 0, stickyRice: 0 };
  for (const { id, n } of game.ask('pack').items) {
    const kind = plainOf(id);
    if (Object.hasOwn(pack, kind)) pack[kind] += n;
  }
  return harvestStep({
    today: today.id,
    yesterday,
    minute,
    pack,
    paddy: game.ask('paddy'),
    table: game.ask('table'),
    dishes: game.ask('kitchen').dishes,
    banquet: game.ask('banquet'),
  });
}
