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
  pickle:      { name: '老坛腌菜', cat: 'food',  kinds: ['craft', 'fame'], who: ['gui', 'shi', 'aman'], gifts: ['veg.qingcai', 'radish'],
    giftUses: [['veg.qingcai', 1, '添青菜垫坛底'], ['radish', 2, '送两颗萝卜配坛']] },
  rice:        { name: '新米饭',   cat: 'food',  kinds: ['fame'],          who: ['shi', 'gui'],         gifts: ['newRice', 'rice'], fromFeast: 'qiushe', seasons: [2, 3],
    giftUses: [['newRice', 1, '添新米凑头锅'], ['rice', 1, '拿米先烧试锅']] },
  melon:       { name: '鲜瓜果',   cat: 'food',  kinds: ['fame'],          who: ['aman', 'shi'],        gifts: ['cucumber', 'pumpkin'], seasons: [1, 2],
    giftUses: [['cucumber', 1, '切黄瓜摆样碟'], ['pumpkin', 1, '匀南瓜添果摊']] },
  broth:       { name: '姜丝鱼汤', cat: 'food',  kinds: ['craft'],         who: ['gui', 'zhou'],        gifts: ['ginger', 'fish'],
    giftUses: [['ginger', 1, '切姜给鱼汤去腥'], ['fish', 1, '匀鱼给汤添鲜']] },
  tea:         { name: '头茬茶',   cat: 'tea',   kinds: ['craft', 'fame'], who: ['yun', 'qiao', 'zhou'], gifts: ['tea'], seasons: [0],
    giftUses: [['tea', 1, '添茶叶试水温']] },
  herbTea:     { name: '山草茶',   cat: 'tea',   kinds: ['craft', 'fame'], who: ['yun', 'gui'],         gifts: ['herb', 'mugwort'], seasons: [0, 1, 2],
    giftUses: [['herb', 1, '添香草试茶香'], ['mugwort', 1, '匀艾草试新味']] },
  fan:         { name: '画猫小扇', cat: 'craft', kinds: ['craft', 'fame'], who: ['qiao'],               gifts: ['lotusFlower', 'shard'],
    giftUses: [['lotusFlower', 1, '拿荷花照着画'], ['shard', 1, '送瓷片比釉色']] },
  calligraphy: { name: '端正字幅', cat: 'craft', kinds: ['craft', 'fame'], who: ['qiao', 'shi'],        gifts: ['tea', 'oldCoin'], verb: '挂',
    giftUses: [['tea', 1, '送茶叶沏茶提神'], ['oldCoin', 2, '两枚旧铜钱压纸角']] },
  net:         { name: '细眼渔网', cat: 'weave', kinds: ['craft', 'gear'], who: ['zhou', 'aman'],       gifts: ['strip', 'willowTwig'],
    giftUses: [['strip', 1, '拿竹篾做绷网架'], ['willowTwig', 1, '用柳条撑住网眼']] },
  basket:      { name: '双耳竹筐', cat: 'weave', kinds: ['craft', 'gear'], who: ['shi', 'aman', 'yun'], gifts: ['strip', 'willowTwig'],
    giftUses: [['strip', 1, '添竹篾补筐沿'], ['willowTwig', 1, '拿柳条给筐添耳']] },
  freshFish:   { name: '肥实河鱼', cat: 'fish',  kinds: ['fame'],          who: ['zhou', 'aman'],       gifts: ['ginger', 'fish'],
    giftUses: [['ginger', 1, '切姜片备去腥'], ['fish', 1, '匀一尾鱼摆样']] },
  hoe:         { name: '新铁锄',   cat: 'tool',  kinds: ['gear'],          who: ['shi', 'yun'],         gifts: ['tea', 'oldCoin'],
    giftUses: [['tea', 1, '沏茶给磨锄人'], ['oldCoin', 1, '拿旧钱比锄口宽窄']] },
  jar:         { name: '大瓦罐',   cat: 'tool',  kinds: ['gear', 'mend'],  who: ['gui', 'yun'],         gifts: ['veg.qingcai', 'radish'],
    giftUses: [['veg.qingcai', 1, '拿青菜试罐能装多少'], ['radish', 1, '拿萝卜试试罐口']] },
  cart:        { name: '包铁车轮', cat: 'tool',  kinds: ['gear', 'mend'],  who: ['aman'],               gifts: ['strip', 'cake'],
    giftUses: [['strip', 1, '拿竹篾卡住车轮'], ['cake', 1, '留米糕给修车人']] },
  abacus:      { name: '新算盘',   cat: 'tool',  kinds: ['gear'],          who: ['qiao'],               gifts: ['oldCoin', 'tea'],
    giftUses: [['oldCoin', 1, '拿旧钱对数试算'], ['tea', 1, '沏茶给拨算盘的人']] },
  boat:        { name: '老渡船板', cat: 'tool',  kinds: ['mend'],          who: ['zhou'],               gifts: ['strip', 'willowTwig'],
    giftUses: [['strip', 1, '量根竹篾比船缝'], ['willowTwig', 1, '拿柳条捆住木板']] },
  wok:         { name: '炒茶铁锅', cat: 'tool',  kinds: ['gear', 'mend'],  who: ['yun', 'gui'],         gifts: ['tea', 'chestnut'],
    giftUses: [['tea', 1, '下茶叶试试炒锅'], ['chestnut', 1, '拿栗子试锅吃火']] },
  coop:        { name: '鸡窝竹棚', cat: 'tool',  kinds: ['mend'],          who: ['gui', 'shi'],         gifts: ['strip', 'willowTwig'],
    giftUses: [['strip', 1, '添竹篾补鸡窝'], ['willowTwig', 1, '拿柳条扎棚门']] },
  bench:       { name: '柜台长凳', cat: 'tool',  kinds: ['mend'],          who: ['qiao', 'aman'],       gifts: ['strip', 'shard'],
    giftUses: [['strip', 1, '夹竹篾垫凳脚'], ['shard', 1, '拿瓷片试凳脚']] },
  waterwheel:  { name: '旧水车轴', cat: 'tool',  kinds: ['mend'],          who: ['shi', 'zhou'],        gifts: ['strip', 'willowTwig'],
    giftUses: [['strip', 1, '拿竹篾量轴缝'], ['willowTwig', 1, '拿柳条扎住替轴']] },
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

// 节令礼到手后用在哪儿；每行和 FEAST_GIFTS 的两项同序。
export const FEAST_GIFT_USES = Object.freeze({
  newyear: ['备麦芽糖分给娃', '拿米糕添拜年碟'],
  sheshu: ['匀鸡蛋添社饭', '匀米煮一锅社饭'],
  qingming: ['备米糕带上山', '沏茶给上山的人'],
  lixia: ['拿鸡蛋煮来斗', '泡茶给秤旁的人'],
  duanwu: ['添粽子给看船人', '匀米补粽子馅'],
  qixi: ['拿麦芽糖当彩头', '拿米糕添桌上碟'],
  liqiu: ['匀猪肉下炖锅', '切萝卜同锅炖'],
  zhongqiu: ['切月饼分一圈', '剥栗子添月饼馅'],
  qiushe: ['匀新米煮社饭', '切猪肉添社饭'],
  chongyang: ['带米糕分给登高人', '沏热茶装上山壶'],
  lidong: ['添羊肉熬热汤', '拍姜给羊汤提味'],
  dongzhi: ['添年糕上蒸笼', '匀米给石臼舂'],
  laba: ['添豆子熬腊八粥', '剥栗子下粥锅'],
  chuxi: ['添年糕上年夜桌', '匀猪肉做年夜菜'],
});
