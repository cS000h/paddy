// 存档的逐级升级：MIGRATIONS[n] 把版本 n 的 state 变成版本 n+1 的。读档、版本号在 save.js。
// 升级里的数值一律写死，不引用 content 里“现在”的数：旧档升到某一版的结果不能跟着以后的调整变。
import { migratePaddy } from './migrations-paddy.js';
import { RECENT } from './migrations-recent.js';

export const MIGRATIONS = {
  ...RECENT,
  61(state) {
    const w = state.world;
    w.meta.version = 62;
    for (const h of Object.values(w.hopes || {})) h.aiWant = null;
    w.hopeSlots = [];
    return state;
  },
  60(state) {
    const w = state.world;
    w.meta.version = 61;
    for (const item of w.witness?.list || []) item.why = [];
    return state;
  },
  59(state) {
    const w = state.world;
    w.meta.version = 60;
    for (const [id, g] of Object.entries(w.growth)) {
      const p = w.fishing[id];
      const n = k => p.records[k]?.n ?? 0;
      const count = V59_FISH.reduce((sum, k) => sum + n(k), 0);
      const deep = ['carp', 'grass', 'mandarin'].some(k => n(k) > 0);
      const origin = g.origin?.origin;
      g.crafts = Object.hasOwn(V59_CRAFTS, origin) ? [...V59_CRAFTS[origin]] : [];
      if (count > 0 && !g.crafts.includes('fishing')) g.crafts.push('fishing');
      g.xp.fishing = deep ? 60 : Math.min(60, count * 2);
      g.today.fishing = 0;
      p.lesson = null;
      p.later = 0;
    }
    return state;
  },
  53: migratePaddy,
};

// 冻结 v59 的来历、鱼种。只认钓鱼纪录，不从鱼篓、家当或图鉴猜。
const V59_FISH = [
  'bleak',
  'crucian',
  'yellowcat',
  'carp',
  'grass',
  'mandarin',
  'sleeper',
  'bitterling',
  'topmouth',
  'bream',
  'culter',
  'yellowtail',
  'catfish',
];
const V59_CRAFTS = {
  'inn-cook': ['pickling'],
  'uncle-field': ['weather'],
  'flood-boat': ['fishing'],
  'retired-herbal': ['herbs'],
  'tired-peddler': ['haggle'],
  'former-broker': ['appraisal'],
  'resting-scholar': ['weather'],
  'former-server': ['readMood'],
  'mountain-forager': ['woodcutting', 'foraging'],
  'old-friends': [],
  'former-performer': ['singing'],
  'former-escort': ['woodcutting'],
  'former-tiler': ['repairs'],
};
