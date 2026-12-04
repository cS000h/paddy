import { createPlaylog } from '../platform/playlog.js';

// 规则端口只提供已提交的事实，不把试玩记录混进存档与回放。
export function playtestLog(game) {
  const log = createPlaylog();
  let checkedDay = null;
  function visitFestival() {
    const { day } = game.ask('clock');
    if (day === checkedDay) return;
    checkedDay = day;
    if (game.ask('almanac').today) log.festival(day);
  }
  return {
    ...log,
    clear() {
      if (!log.clear()) return false;
      checkedDay = null;
      return true;
    },
    active(seconds) {
      log.active(seconds);
      visitFestival();
    },
    panelOpened(panel) {
      log.open(panel, game.ask('clock').day);
    },
    connect() {
      return game.onCommit(facts => {
        const meals = facts.filter(f => f.type === 'meal.cooked');
        if (!meals.length) return;
        const who = game.ask('hero').id;
        const { day } = game.ask('clock');
        for (const { data } of meals)
          if (data.who === who) log.cooked(day, data.discovered ?? data.first);
      });
    },
  };
}
