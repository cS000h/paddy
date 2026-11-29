// 买卖引出的三件小事（G-32 回稿第三节）：跟乡邻做买卖做出了交情，人家送一点东西、讲一段古。
// 规则在 sim/plugins/deal-tales.js。每件一局只有一回。
//   by     哪种做法算数：deal 卖或换 items 里的东西都算；swap 只算拿 items 里的东西跟他换
//   need   凑够几回：days [几天, 窗口] 最近几天里有几个不同的日子做过（Astra A-12：严格连三天会把她
//          那天恰好不要菜当成玩家失约，改成七天里三天），count 一共几回（同一天两回算两回）
//   when   凑够了还得赶上的时候：sunny 晴天，hours [从, 到) 钟点，seasons 哪几季（0 春 1 夏 2 秋 3 冬）
//          凑够了当时没赶上，等赶上了再去找他，买卖小窗里多一行 hear
//   give   送什么（放不下就收进家里），mood 心情涨多少
//   lines  他说的两句；hear 那一行的字；wait 凑够了但没赶上时给的话（一行灰着的理由）
export const DEAL_TALES = Object.freeze({
  gui: {
    by: 'deal',
    items: ['salt', 'cabbage', 'radish', 'longbean'],
    need: { days: [3, 7] },
    when: {},
    give: { item: 'pickle', n: 1 },
    mood: 2,
    lines: [
      '这几天全靠你送鲜菜，我这坛雪里蕻腌得脆极了！',
      '买卖归买卖，这碗刚出坛的脆腌菜白送你，配稀饭香！',
    ],
    hear: '尝尝嫂子的腌菜',
    wait: '',
  },
  zhou: {
    by: 'swap',
    items: ['strip', 'willowTwig'],
    need: { count: 2 },
    when: { sunny: true, hours: [12 * 60, 17 * 60] },
    give: null,
    mood: 3,
    lines: [
      '你劈的篾匀实，老头子补网省了一半劲儿！',
      '坐船头歇会儿，给你讲段早年下游芦花荡捉巨鲶的古。',
    ],
    hear: '坐船头听段古',
    wait: '老周说晴天午后船头暖和，那时再来听古',
  },
  yun: {
    by: 'swap',
    items: ['mugwort', 'pinecone'],
    need: { count: 3 },
    when: { sunny: true, seasons: [0, 1] },
    give: { item: 'tea', n: 1 },
    mood: 2,
    lines: [
      '你带来的松果干爽没湿气，炒出来的茶格外清香……',
      '这一小撮头茬嫩芽不抵账，留给你自己泡水喝。',
    ],
    hear: '收下云姑留的茶芽',
    wait: '云姑说等春夏晴天采了头茬芽，再留给你',
  },
});
export const TALE_IDS = Object.freeze(Object.keys(DEAL_TALES));
