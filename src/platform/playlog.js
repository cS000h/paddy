export const PLAYLOG_KEY = 'dao.playlog.v1';
export const MAX_PLAYLOG_EVENTS = 3000;

const DETAILS = {
  start: { startMode: 'startMode' },
  leave: { activeSec: 'number' },
  day: {},
  travel: { map: 'id' },
  cooked: { method: 'method', quality: 'quality', newDish: 'boolean', freshRice: 'boolean' },
  reap: {},
  thresh: {},
  pound: {},
  feastPut: { dishes: 'number' }, // 仍能读取旧记录。
  feastDishServed: { dishes: 'number' },
  feastSat: { guests: 'number' },
  scene: { scene: 'id', pick: 'id' },
  panel: { panel: 'panel', seconds: 'number' },
  stoveHint: { direction: 'id' },
};
const CHOICES = {
  startMode: ['qiushe'],
  method: ['stew', 'fry', 'roast', 'mix'],
  quality: ['plain', 'good', 'raw', 'burnt', 'great', 'under', 'over'],
  panel: ['notes', 'journal', 'chronicle', 'recipes', 'person'],
};
const natural = n => Number.isSafeInteger(n) && n >= 0;
function clean(entry) {
  if (!entry || !Object.hasOwn(DETAILS, entry.what) || !natural(entry.t) || !natural(entry.day))
    return null;
  const out = { t: entry.t, day: entry.day, what: entry.what };
  for (const [key, type] of Object.entries(DETAILS[entry.what])) {
    const value = entry[key];
    const good =
      type === 'number'
        ? natural(value)
        : type === 'boolean'
          ? typeof value === 'boolean'
          : type === 'id'
            ? typeof value === 'string' && /^[\w.-]{1,50}$/.test(value)
            : CHOICES[type].includes(value);
    if (good) out[key] = value;
  }
  return out;
}
export function accumulate(summary, event) {
  summary.day = Math.max(summary.day, event.day);
  if (event.what === 'cooked') {
    summary.cooked++;
    if (event.newDish) summary.newDishes++;
    if (summary.pendingHint) {
      summary.afterHint++;
      if (event.newDish) summary.newAfterHint++;
      summary.pendingHint = false;
    }
  }
  if (event.what === 'stoveHint') summary.pendingHint = true;
  if (['feastSat', 'feastPut', 'feastDishServed'].includes(event.what)) summary.feast = true;
  if (event.what === 'panel' && event.panel === 'chronicle') summary.chronicle++;
  return summary;
}
const initial = () => ({
  day: 0,
  cooked: 0,
  newDishes: 0,
  feast: false,
  chronicle: 0,
  afterHint: 0,
  newAfterHint: 0,
  pendingHint: false,
});
export function createPlaylog({ access = () => globalThis.localStorage } = {}) {
  let store,
    events = [],
    summary = initial(),
    duration = 0,
    elapsed = 0,
    lastSave = 0,
    started = null;
  try {
    store = access();
    const older = JSON.parse(store?.getItem(PLAYLOG_KEY) || 'null');
    if (Array.isArray(older?.events)) {
      events = older.events.slice(-MAX_PLAYLOG_EVENTS).map(clean).filter(Boolean);
      duration = natural(older.duration) ? older.duration : 0;
      for (const event of events) accumulate(summary, event);
      for (const key of Object.keys(summary)) {
        const value = older.summary?.[key];
        if (typeof summary[key] === 'boolean' ? typeof value === 'boolean' : natural(value))
          summary[key] = value;
      }
    }
    lastSave = duration;
  } catch {
    // 储存不可用或读不到数据：不影响试玩。
  }
  function flush() {
    if (!store || !events.length) return;
    lastSave = Math.floor(duration);
    try {
      store.setItem(PLAYLOG_KEY, JSON.stringify({ events, duration: lastSave, summary }));
    } catch {
      // 本地存不进去时，当前页面仍可导出。
    }
  }
  function record(what, day, details = {}) {
    if (!store) return;
    const event = clean({ ...details, what, day, t: Math.floor(elapsed) });
    if (!event) return;
    events.push(event);
    if (events.length > MAX_PLAYLOG_EVENTS) events.shift();
    accumulate(summary, event);
    flush();
  }
  return {
    record,
    flush,
    time: () => elapsed,
    active(seconds) {
      if (!store || !(seconds > 0 && seconds <= 0.25)) return;
      elapsed += seconds;
      duration += seconds;
      if (duration - lastSave >= 10) flush();
    },
    start(day, details) {
      if (started !== null) return;
      started = elapsed;
      record('start', day, details);
    },
    leave(day) {
      if (started === null) return;
      const activeSec = Math.floor(elapsed - started);
      started = null;
      record('leave', day, { activeSec });
    },
    size: () => events.length,
    exportJson() {
      if (!events.length) return null;
      const { pendingHint, ...totals } = summary;
      return JSON.stringify(
        { summary: { durationSec: Math.floor(duration), ...totals }, events },
        null,
        2,
      );
    },
    clear() {
      if (!store) return false;
      try {
        store.removeItem(PLAYLOG_KEY);
      } catch {
        return false;
      }
      events = [];
      summary = initial();
      duration = 0;
      lastSave = 0;
      // 清掉以后导出仍为空；下一条实际操作再开始记。
      started = null;
      return true;
    },
  };
}
