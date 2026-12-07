import { FEASTS } from './almanac.js';
import { BANQUET } from './banquet.js';
import { ROUTINE_DAY } from './people.js';

const hm = minute =>
  String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
export const HARVEST_OPEN = ROUTINE_DAY.slots[FEASTS.qiushe.slots[0]];
export const HARVEST_CLOSE = BANQUET.close;

export const HARVEST_STEPS = Object.freeze({
  news: { text: '翻翻今早的便条，看村口风闻', hint: '在清早便条里看村口风闻' },
  sleep: { text: '回家睡一觉，明早听村里怎么说', hint: '回屋到床边{do}' },
  closed: { text: '长桌已经收了，回家睡一觉，明早听村里怎么说', hint: '回屋到床边{do}' },
  wait: {
    text: `长桌 ${hm(HARVEST_OPEN)} 摆开，先到樟树下等着`,
    hint: '出院往东，去樟树下的长桌',
  },
  serve: { text: '把菜端到樟树下的长桌', hint: '走到长桌边{do}，把手里的菜摆上桌' },
  carry: { text: '把做好的菜端起来', hint: '走到灶台边{do}，选端起' },
  cook: { text: '回院子，在东檐灶台做一道新米菜', hint: '走到东檐灶台{do}，选新米和做法' },
  mill: { text: '到石臼舂米，3 份谷舂出 2 份新米', hint: '面朝樟树旁的石臼{do}' },
  thresh: { text: '到樟树旁的稻桶掼稻，一个稻把掼出 3 份谷', hint: '面朝稻桶{do}' },
  reap: { text: '去东边水田割一垄稻，一垄就够舂一回', hint: '站到田埂上，面朝熟稻{do}' },
  late: {
    text: `来不及做菜也能空手去入座，长桌 ${hm(HARVEST_CLOSE)} 收`,
    hint: '到樟树下的长桌边{do}，挑个座位',
  },
  sit: {
    text: `长桌 ${hm(HARVEST_OPEN)} 摆开，空手也能去入座`,
    hint: '到长桌边{do}，挑个座位',
  },
});
export const REAP_LINE = '割完一垄{variety}（还剩 {n} 垄），稻把堆在樟树旁的稻桶边';
