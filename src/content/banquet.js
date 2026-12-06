import { RECIPES } from './recipes.js';

export function feastSelection({ base, quality }) {
  const recipe = RECIPES.find(([name]) => name === base);
  return {
    base,
    quality,
    items: recipe?.[2] ?? [],
    method: recipe?.[1],
    spices: recipe?.[3] ?? [],
  };
}

export const BANQUET = Object.freeze({
  close: 20 * 60,
  playerDishes: 3,
  housePortions: 4,
  picks: 2,
  coins: { generous: 15, stingy: 80, other: 40 },
  score: {
    favorite: 20,
    quality: { great: 12, good: 8, plain: 4, under: -2, over: -2, raw: -10, burnt: -10 },
    flavor: 3,
    fits: 10,
    fresh: 6,
    villager: 6,
    self: -5,
    opinion: 10,
    jitter: 4,
  },
  mood: 3,
  giftOpinion: 'tasted',
  festiveMood: 2,
});

// 公锅沿用张罗人那一户的上菜位，不挤占玩家的份额或改存档。
export const BANQUET_COMMON = {
  qiushe: { cooks: ['shi'], good: '社饭', plain: '糯米饭' },
};

// 各户各一道，名字沿用现有菜谱。石伯家用今年的新米。
export const BANQUET_MENU = {
  shi: ['腊肉焖饭', '豆子饭'],
  gui: ['栗子焖鸡', '南瓜粥'],
  aman: ['肉丝蛋炒饭', '蛋炒饭'],
  qiao: ['芋头扣肉', '糖烤芋头'],
  zhou: ['红烧鱼', '姜丝鱼汤'],
  yun: ['栗子炖南瓜', '炒菌子'],
};

// 补：先用各人性情写短句，由说书人接手的地方只交换事实，不改结算。
export const BANQUET_SAY = {
  shi: {
    praise: '“{dish}好，饭有饭香，这才像过秋社。”',
    plain: '“{dish}家常，吃着熨帖。”',
    bad: '“{dish}这火候，下回守着灶看一眼。”',
  },
  gui: {
    praise: '“你那{dish}，我才搁下筷子就想再夹一口！”',
    plain: '“{dish}端来正好，咱们就着吃。”',
    bad: '“{dish}火候差一点，下回我陪你看火。”',
  },
  aman: {
    praise: '“那{dish}好吃！我一抬眼，碗底都见了。”',
    plain: '“{dish}我尝了，配饭不错。”',
    bad: '“{dish}吃着有点不对，这锅火跑快了吧？”',
  },
  qiao: {
    praise: '“{dish}收得巧，吃完嘴里还留着香。”',
    plain: '“我尝了{dish}，是朴实的味道。”',
    bad: '“{dish}有几口没吃顺，慢慢来。”',
  },
  zhou: {
    praise: '“{dish}够味，坐在水边我还惦记着哩。”',
    plain: '“{dish}配热饭，挺好。”',
    bad: '“我吃了{dish}，回去倒碗茶顺一顺。”',
  },
  yun: {
    praise: '“{dish}一口吃下去，像把这季秋天收好了。”',
    plain: '“{dish}温温的，正好垫一口。”',
    bad: '“{dish}先放放，下回把火放轻些。”',
  },
};

export const BANQUET_LINES = {
  when: '秋社午后才摆长桌',
  where: '走到樟树下的长桌边',
  closed: '长桌已经收了',
  done: '这桌已经吃过了',
  hands: '先从灶台端一道菜来',
  picks: '最多挑两道不同的菜。',
  share: '挑一道菜，夹给同桌的人。',
  portion: '这道菜不能夹，或不够分。',
  thanks: '哎，谢啦，我尝尝。',
  taste: '动筷',
  cancel: '起身',
  last: '末一口',
  nearEmpty: '见底',
  festive: '应景',
  homeDish: '家带的',
  noPortion: '已经吃空了',
  ownDish: '你带的',
  full: '你已经端了三道菜',
  empty: '昨儿秋社有人空手来坐，也分到了一碗热饭。',
  missed: '昨儿秋社长桌少了你一席，没尝到你家的菜。',
  left: '昨儿你端的{dish}还剩着，没见谁动筷。',
  shared: '昨儿长桌上，你端的{dish}有人尝了。',
  first: '昨儿长桌上，{dish}最先见了碗底。',
};
