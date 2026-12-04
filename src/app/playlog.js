import { createPlaylog } from '../platform/playlog.js';

const PANELS = new Set(['notes', 'journal', 'chronicle', 'recipes', 'person']);

export function playtestLog(game, log = createPlaylog()) {
  const day = () => game.ask('clock').day;
  let activePanels = new Map();
  function record(what, at, data) {
    log.start(at);
    log.record(what, at, data);
  }
  function connect() {
    return game.onCommit(facts => {
      if (!facts.length) return;
      const who = game.ask('hero').id;
      const at = day();
      for (const { type, data } of facts) {
        if (type !== 'day.started' && data.who !== who) continue;
        if (type === 'day.started') record('day', at);
        else if (type === 'person.travelled') record('travel', at, { map: data.to });
        else if (type === 'meal.cooked')
          record('cooked', at, {
            method: data.method,
            quality: data.quality,
            newDish: !!(data.newDish ?? data.discovered ?? data.first),
            freshRice: !!(data.freshRice || data.fresh),
          });
        else if (type === 'scene.chosen') record('scene', at, { scene: data.id, pick: data.pick });
        else if (type === 'paddy.reaped') record('reap', at);
        else if (type === 'paddy.threshed') record('thresh', at);
        else if (type === 'paddy.pounded') record('pound', at);
        else if (type === 'feast.put') record('feastDishServed', at, { dishes: data.dishes });
        else if (type === 'feast.sat') record('feastSat', at, { guests: data.guests });
      }
    });
  }
  return {
    ...log,
    connect,
    panels(visible) {
      const at = day();
      const next = new Set(visible.filter(panel => PANELS.has(panel)));
      for (const [panel, start] of activePanels) {
        if (!next.has(panel)) {
          record('panel', start.day, { panel, seconds: Math.floor(log.time() - start.t) });
          activePanels.delete(panel);
        }
      }
      for (const panel of next)
        if (!activePanels.has(panel)) activePanels.set(panel, { day: at, t: log.time() });
    },
    clear() {
      if (!log.clear()) return false;
      activePanels = new Map();
      return true;
    },
    visible() {
      log.start(day());
    },
    hidden(closing = false) {
      if (closing) {
        for (const [panel, start] of activePanels)
          log.record('panel', start.day, { panel, seconds: Math.floor(log.time() - start.t) });
        activePanels.clear();
      }
      log.leave(day());
      log.flush();
    },
  };
}
