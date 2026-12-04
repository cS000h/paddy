import { CALENDAR } from '../content/calendar.js';
import { FEASTS } from '../content/almanac.js';
import { createGame } from './game.js';

/** 新造一局，不动正在玩的档，也不把跳过的 37 天记进试玩记录。 */
export function createHarvestSave({
  source,
  seed = source?.state.world.meta.root ?? 1,
  sheet,
  debug = false,
}) {
  const game = createGame({ seed, debug });
  try {
    const run = (type, input = {}) => {
      const out = game.dispatch(type, input);
      if (out.ok === false) throw new Error(out.detail || out.reason);
    };
    run('origin.settle', sheet);
    const day = FEASTS.qiushe.season * CALENDAR.seasonDays + FEASTS.qiushe.day;
    for (let i = 1; i < day; i++) run('sleep');
    run('origin.harvest');
    return game.save();
  } finally {
    game.stop();
  }
}
