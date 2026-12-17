// 网关与游戏共用这一份，改这里两边同时生效。
export const NARRATE_CLAUSE = 12;
export const RUMOR_NOTE_TITLE = '村口风闻';
export const NARRATE_LIMITS = Object.freeze({
  rumorHeadline: 24,
  rumorEcho: 12,
  chronicleLine: 20,
  dishCritique: 30,
  stoveThought: 20,
  newDishName: 6,
  banter: 16,
  greet: 16,
  passer: 16,
  chat: 30,
});

export const CHAT_FALLBACK = Object.freeze({
  good: '今儿心里敞亮，想多坐一会儿。',
  ok: '这会儿得空，坐会儿也好。',
  meh: '今儿提不起劲儿，且坐一会儿。',
  low: '心里有些闷，我想静一静。',
});

export const NARRATE_BANNED = Object.freeze([
  '玩家',
  '数值',
  '好感',
  'buff',
  'debuff',
  'NPC',
  '系统',
  '任务',
  '经验',
  '等级',
  '解锁',
  '属性',
  '掉落',
  '刷新',
  '概率',
  '机制',
  '存档',
  '加成',
  '面板',
  '界面',
  '触发',
  '判定',
  '结算',
  '状态栏',
  'AI',
  '模型',
  '生成',
  '提示词',
  '数据',
  '\u7efc上所述',
  '总而言之',
  '值得\u6ce8意的是',
  '不仅如此',
  '由此可见',
  '显\u8457提升',
  '有效促进',
  '\u8d4b能',
  '沉浸式',
  '数字化',
  '氛围感',
  '仪式感',
  '性价比',
  '求神',
  '拜\u4f5b',
  '上香',
  '烧纸',
  '算命',
  '显灵',
]);

export const NARRATE_LINES = Object.freeze({
  withdraw: '{a}独自待了半晌',
  treat: '{a}捎了点吃的',
  repay: '{a}把欠的钱还了',
  fix: '{a}拾掇了院子',
  gift: '{a}送了东西',
  dish: '{a}试出一道新菜',
  relief: '{a}搭了把手',
  reliefQuiet: '{a}悄悄帮了忙',
  snap: '{a}心里憋不住了',
  match: '{a}去比了一场鱼',
  aroma: '{a}院里飘出了饭香',
  reap: '{a}去帮着割稻了',
  feast: '村里聚了一桌',
  feastDish: '{a}带的菜受了夸',
  feastTasted: '有人尝了{a}带的菜',
  feastLeft: '{a}带的菜还剩些',
  feastEmpty: '{a}空手来吃了席',
  feastMissed: '{a}那天没去秋社',
  quiet: '村里没什么事',
  cheat: '{a}昧下了东西',
  cope: '{a}自有解闷的法子',
  sneak: '{a}顺手拿了东西',
  welsh: '{a}还没还钱',
  hopeDone: '{a}的心愿成了',
  hopeFailed: '{a}的心愿没成',
});

// 每列只递减细节；尝过与夸过分开，菜名放不下就整项省去。
export const FEAST_VOICE_LINES = Object.freeze({
  feastDish: {
    rumor: ['{b}尝了{a}的{dish}，说好', '{b}尝了{a}带的菜，说好', '{b}尝了，说好'],
    book: ['{a}带的{dish}，{b}尝了说好', '{a}带的菜，{b}尝了说好'],
  },
  feastTasted: {
    rumor: ['{b}尝了{a}的{dish}', '{b}尝了{a}带的菜', '{b}尝过这道菜'],
    book: ['{a}带的{dish}，{b}尝了', '{a}带的菜，{b}尝了'],
  },
  feastLeft: {
    rumor: ['{a}带的{dish}，还剩一些'],
    book: ['{a}带的{dish}，还剩一些'],
  },
  feastEmpty: {
    rumor: ['{a}空手去坐了席'],
    book: ['{a}空手去秋社坐了席'],
  },
  feastMissed: {
    rumor: ['{a}那天没去秋社'],
    book: ['{a}没去秋社'],
  },
});

// 宴席节令后第一天，这些宴席事件一定排在风闻头条。
export const BANQUET_ACTS = Object.freeze([
  'feastDish',
  'feastTasted',
  'feastLeft',
  'feastEmpty',
  'feastMissed',
]);
