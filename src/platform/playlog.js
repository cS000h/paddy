export const PLAYLOG_KEY = 'dao.playlog.v1';
export const MAX_PLAYLOG_EVENTS = 250;
const MODES = ['default', 'qiushe'];
const COUNTS = [
  'cookedTotal',
  'cookedNew',
  'stoveHintShown',
  'stoveHintFollowedNew',
  'journalOpened',
  'chronicleOpened',
];
const FLAGS = ['festivalExperienced', 'feastDishServed'];
const TYPES = new Set([...COUNTS, ...FLAGS]);
const count = value => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
const date = value => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value);
const id = value => /^[0-9a-f]{32}$/.test(value);

// 只保留允许的字段：文件里没有账号、设备、作品进度或浏览器信息。
function clean(raw) {
  if (!raw || !id(raw.sessionId) || !date(raw.startedAt)) return null;
  return {
    sessionId: raw.sessionId,
    startedAt: raw.startedAt,
    durationSec: count(raw.durationSec),
    startMode: MODES.includes(raw.startMode) ? raw.startMode : 'default',
    ...Object.fromEntries(COUNTS.map(key => [key, count(raw[key])])),
    ...Object.fromEntries(FLAGS.map(key => [key, raw[key] === true])),
    events: Array.isArray(raw.events)
      ? raw.events
          .slice(-MAX_PLAYLOG_EVENTS)
          .filter(e => e && TYPES.has(e.type))
          .map(e => ({ tSec: count(e.tSec), day: count(e.day), type: e.type }))
      : [],
  };
}

const randomId = () =>
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), n =>
    n.toString(16).padStart(2, '0'),
  ).join('');

export function createPlaylog({
  access = () => (typeof window === 'undefined' ? null : window.localStorage),
  now = () => new Date().toISOString(),
  makeId = randomId,
} = {}) {
  let store = null;
  let data = null;
  let fraction = 0;
  let savedAt = 0;
  let pendingHint = false;
  try {
    store = access();
    data = clean(JSON.parse(store?.getItem(PLAYLOG_KEY) ?? 'null'));
    savedAt = data?.durationSec || 0;
  } catch {
    // 储存不可用或旧记录读不了：不影响世界和存档。
  }

  function begin(mode = 'default') {
    if (!store) return null;
    try {
      data ||= clean({ sessionId: makeId(), startedAt: now(), startMode: mode });
    } catch {
      // 不能生成随机编号时，不记数据。
    }
    return data;
  }

  function flush() {
    if (!data) return;
    try {
      store.setItem(PLAYLOG_KEY, JSON.stringify(data));
      savedAt = data.durationSec;
    } catch {
      // 写满了也不影响试玩，当前记录仍可导出。
      savedAt = data.durationSec;
    }
  }

  function record(type, day, persist = true) {
    if (!TYPES.has(type) || !begin()) return;
    if (FLAGS.includes(type)) {
      if (data[type]) return;
      data[type] = true;
    } else {
      data[type]++;
    }
    data.events.push({ tSec: data.durationSec, day: count(day), type });
    if (data.events.length > MAX_PLAYLOG_EVENTS) data.events.shift();
    if (persist) flush();
  }

  return {
    active(seconds) {
      if (!store || !(seconds > 0 && seconds <= 0.25)) return;
      fraction += seconds;
      if (fraction < 1 || !begin()) return;
      const whole = Math.floor(fraction);
      fraction -= whole;
      data.durationSec += whole;
      if (data.durationSec - savedAt >= 10 || data.durationSec === 1) flush();
    },
    flush,
    startMode(mode) {
      if (!MODES.includes(mode) || !begin(mode)) return;
      data.startMode = mode;
      flush();
    },
    festival(day) {
      record('festivalExperienced', day);
    },
    cooked(day, first) {
      if (!begin()) return;
      record('cookedTotal', day, false);
      if (first) record('cookedNew', day, false);
      if (first && pendingHint) record('stoveHintFollowedNew', day, false);
      pendingHint = false;
      flush();
    },
    stoveHint(day) {
      if (!begin()) return;
      pendingHint = true;
      record('stoveHintShown', day);
    },
    feast(day) {
      record('feastDishServed', day);
    },
    open(panel, day) {
      if (panel === 'journal') record('journalOpened', day);
      if (panel === 'chronicle') record('chronicleOpened', day);
    },
    exportJson: () => (data ? JSON.stringify(data, null, 2) : null),
    clear() {
      if (!store) return false;
      try {
        store.removeItem(PLAYLOG_KEY);
      } catch {
        return false;
      }
      data = null;
      fraction = 0;
      savedAt = 0;
      pendingHint = false;
      return true;
    },
  };
}
