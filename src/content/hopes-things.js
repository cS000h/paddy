// 盼头物件表与生命周期常数（#255）。只有数据，规则在 sim/plugins/hopes.js。

/** 生命周期与全村上下限：冷却 7–14 天，不足 2 桩时冷却满 4 天就能补位，全村至多 4 桩；同一揭晓日至多 2 人。 */
export const HOPE_LIFE = Object.freeze({
  minActive: 2,
  maxActive: 4,
  cooldown: Object.freeze({ min: 7, jitter: 7 }),
  minCooldown: 4,
  maxPerRevealDay: 2,
  playerCapRate: 0.5,
  giveUpRate: 0.2,
  pickThreshold: 12,
  pickJitter: 10,
  revealWindow: Object.freeze({ min: 7, max: 20, minSearch: 10, maxSearch: 30 }),
  tone: Object.freeze({
    loud: Object.freeze(['gregarious', 'hasty', 'ambitious', 'brave']),
    quiet: Object.freeze(['shy', 'calm', 'diligent', 'content']),
  }),
});

/** 物件类别：各自带动作词与夸法，「尝」「火候」只归吃食，「看」「笔法」只归字画，「手艺/收口」归竹编渔网。 */
export const HOPE_CATEGORIES = Object.freeze({
  food: Object.freeze({
    verb: '端',
    show: '摆上',
    judge: '尝过',
    praise: '赞味道真地道',
    miss: '火候还是差了一点',
  }),
  tea: Object.freeze({
    verb: '带',
    show: '捧出',
    judge: '品过',
    praise: '夸茶汤清亮回甘',
    miss: '茶汤还是淡了些',
  }),
  craft: Object.freeze({
    verb: '拿',
    show: '亮出',
    judge: '看过',
    praise: '夸手巧笔法稳',
    miss: '手艺笔法还差几分',
  }),
  weave: Object.freeze({
    verb: '拎',
    show: '摊开',
    judge: '看过',
    praise: '夸结实又细密',
    miss: '手艺收口还差几分',
  }),
  tool: Object.freeze({
    verb: '搬',
    show: '搬出',
    judge: '试过',
    praise: '夸结实又趁手',
    miss: '用料做工还差一截',
  }),
  fish: Object.freeze({
    verb: '拎',
    show: '挑出',
    judge: '瞧过',
    praise: '夸活蹦乱跳真肥实',
    miss: '个头成色还是差了些',
  }),
  quiet: Object.freeze({
    verb: '寻',
    show: '独坐',
    judge: '静心',
    praise: '心里总算松快',
    miss: '心头还是闷着',
  }),
});

/** 物件表（短叫法，不堆虚词；每样自带 1–2 个对口礼；部分物件看时令或起始节令）。 */
// prettier-ignore
export const HOPE_THINGS = Object.freeze({
  pickle:      { name: '老坛腌菜', cat: 'food',  kinds: ['craft', 'fame'], who: ['gui', 'shi', 'aman'], gifts: ['veg.qingcai', 'radish'] },
  rice:        { name: '新米饭',   cat: 'food',  kinds: ['fame'],          who: ['shi', 'gui'],         gifts: ['newRice', 'rice'], fromFeast: 'qiushe', seasons: [2, 3] },
  melon:       { name: '鲜瓜果',   cat: 'food',  kinds: ['fame'],          who: ['aman', 'shi'],        gifts: ['cucumber', 'pumpkin'], seasons: [1, 2] },
  broth:       { name: '姜丝鱼汤', cat: 'food',  kinds: ['craft'],         who: ['gui', 'zhou'],        gifts: ['ginger', 'fish'] },
  tea:         { name: '头茬茶',   cat: 'tea',   kinds: ['craft', 'fame'], who: ['yun', 'qiao', 'zhou'], gifts: ['tea'], seasons: [0] },
  herbTea:     { name: '山草茶',   cat: 'tea',   kinds: ['craft', 'fame'], who: ['yun', 'gui'],         gifts: ['herb', 'mugwort'], seasons: [0, 1, 2] },
  fan:         { name: '画猫小扇', cat: 'craft', kinds: ['craft', 'fame'], who: ['qiao'],               gifts: ['lotusFlower', 'shard'] },
  calligraphy: { name: '端正字幅', cat: 'craft', kinds: ['craft', 'fame'], who: ['qiao', 'shi'],        gifts: ['tea', 'oldCoin'], verb: '挂' },
  net:         { name: '细眼渔网', cat: 'weave', kinds: ['craft', 'gear'], who: ['zhou', 'aman'],       gifts: ['strip', 'willowTwig'] },
  basket:      { name: '双耳竹筐', cat: 'weave', kinds: ['craft', 'gear'], who: ['shi', 'aman', 'yun'], gifts: ['strip', 'willowTwig'] },
  freshFish:   { name: '肥实河鱼', cat: 'fish',  kinds: ['fame'],          who: ['zhou', 'aman'],       gifts: ['ginger', 'fish'] },
  hoe:         { name: '新铁锄',   cat: 'tool',  kinds: ['gear'],          who: ['shi', 'yun'],         gifts: ['tea', 'oldCoin'] },
  jar:         { name: '大瓦罐',   cat: 'tool',  kinds: ['gear', 'mend'],  who: ['gui', 'yun'],         gifts: ['veg.qingcai', 'radish'] },
  cart:        { name: '包铁车轮', cat: 'tool',  kinds: ['gear', 'mend'],  who: ['aman'],               gifts: ['strip', 'cake'] },
  abacus:      { name: '新算盘',   cat: 'tool',  kinds: ['gear'],          who: ['qiao'],               gifts: ['oldCoin', 'tea'] },
  boat:        { name: '老渡船板', cat: 'tool',  kinds: ['mend'],          who: ['zhou'],               gifts: ['strip', 'willowTwig'] },
  wok:         { name: '炒茶铁锅', cat: 'tool',  kinds: ['gear', 'mend'],  who: ['yun', 'gui'],         gifts: ['tea', 'chestnut'] },
  coop:        { name: '鸡窝竹棚', cat: 'tool',  kinds: ['mend'],          who: ['gui', 'shi'],         gifts: ['strip', 'willowTwig'] },
  bench:       { name: '柜台长凳', cat: 'tool',  kinds: ['mend'],          who: ['qiao', 'aman'],       gifts: ['strip', 'shard'] },
  waterwheel:  { name: '旧水车轴', cat: 'tool',  kinds: ['mend'],          who: ['shi', 'zhou'],        gifts: ['strip', 'willowTwig'] },
  courtyard:   { name: '院角竹荫', cat: 'quiet', kinds: ['rest'],          who: ['shi', 'gui', 'aman'], gifts: ['tea', 'herb'] },
  creek:       { name: '溪边青石', cat: 'quiet', kinds: ['rest'],          who: ['qiao', 'zhou', 'yun'], gifts: ['tea', 'lotusFlower'] },
  hill:        { name: '后山茶棚', cat: 'quiet', kinds: ['rest'],          who: ['yun', 'shi'],         gifts: ['tea', 'cake'] },
  boatRest:    { name: '渡口船头', cat: 'quiet', kinds: ['rest'],          who: ['zhou', 'aman'],       gifts: ['tea', 'ginger'] },
});

/** 每个节令具体张罗什么（从 content/almanac.js 的 note 与 prep 来）。 */
// prettier-ignore
export const FEAST_TASKS = Object.freeze({
  newyear:   '备麦芽糖给娃拜年',
  sheshu:    '摆春社长桌端社饭',
  qingming:  '备米糕青柳去扫墓',
  lixia:     '挂大秤煮蛋斗鸡蛋',
  duanwu:    '包粽子顺道挂艾草',
  qixi:      '杂货铺前摆桌穿针',
  liqiu:     '搬竹匾晒秋炖锅肉',
  zhongqiu:  '摆月饼挂灯笼赏月',
  qiushe:    '替秋社长桌备新米',
  chongyang: '备米糕热茶去登高',
  lidong:    '支大锅熬热羊肉汤',
  dongzhi:   '支蒸笼舂米蒸年糕',
  laba:      '熬一大锅香甜腊八粥',
  chuxi:     '支桌写春联摆年夜饭',
});

/** 节令对口礼（每节至多 2 样）。 */
// prettier-ignore
export const FEAST_GIFTS = Object.freeze({
  newyear: ['candy', 'cake'], sheshu: ['egg', 'rice'], qingming: ['cake', 'tea'],
  lixia: ['egg', 'tea'], duanwu: ['zongzi', 'rice'], qixi: ['candy', 'cake'],
  liqiu: ['pork', 'radish'], zhongqiu: ['mooncake', 'chestnut'], qiushe: ['newRice', 'pork'],
  chongyang: ['cake', 'tea'], lidong: ['mutton', 'ginger'], dongzhi: ['niangao', 'rice'],
  laba: ['bean', 'chestnut'], chuxi: ['niangao', 'pork'],
});

/** 和好缘由在口语里的自然说法（排除钱债相关缘由，只留日常人情与处事摩擦）。 */
export const MAKEUP_REASONS = Object.freeze({
  outburst: '冲人发过火',
  sceneCold: '碰上事没顺手帮一把',
  cool: '话赶话没顺着心思',
  tattled: '背后嚼过几句闲话',
  missed: '约好的事失了约',
  cancelled: '临时把约好的事推了',
  hindered: '办事时暗里添了乱',
  shunned: '犯难时没人搭把手',
  snubbed: '站门口没请进门尝口菜',
  sly: '顺手拿了不该拿的东西',
});
