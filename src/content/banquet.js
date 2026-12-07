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
    favorite: '“{dish}是我吃惯了也吃不厌的，给我留一口。”',
    fresh: '“{dish}有股新粮香，今年地里没白忙。”',
    fits: '“秋社桌上摆着{dish}，这一季才算收得齐整。”',
  },
  gui: {
    praise: '“你那{dish}，我才搁下筷子就想再夹一口！”',
    plain: '“{dish}端来正好，咱们就着吃。”',
    bad: '“{dish}火候差一点，下回我陪你看火。”',
    favorite: '“哟，是我最爱吃的{dish}！快把碗递过来。”',
    fresh: '“{dish}用了新粮吧？筷子还没挨碗，我就闻见香了。”',
    fits: '“秋社就该端一盘{dish}，来，大伙儿趁热吃。”',
  },
  aman: {
    praise: '“那{dish}好吃！我一抬眼，碗底都见了。”',
    plain: '“{dish}我尝了，配饭不错。”',
    bad: '“{dish}吃着有点不对，这锅火跑快了吧？”',
    favorite: '“是{dish}！往我跟前一摆，这碗饭准见底。”',
    fresh: '“这口{dish}有新粮的香，我可没尝错吧？”',
    fits: '“{dish}平日可吃不着几回，秋社这趟来得值！”',
  },
  qiao: {
    praise: '“{dish}收得巧，吃完嘴里还留着香。”',
    plain: '“我尝了{dish}，是朴实的味道。”',
    bad: '“{dish}有几口没吃顺，慢慢来。”',
    favorite: '“我最爱吃{dish}，这一口得慢慢嚼。”',
    fresh: '“{dish}里的新粮有点清甜，得细尝才尝得出。”',
    fits: '“{dish}搁在秋社的桌上正相称，我想把这桌画下来。”',
  },
  zhou: {
    praise: '“{dish}够味，坐在水边我还惦记着哩。”',
    plain: '“{dish}配热饭，挺好。”',
    bad: '“我吃了{dish}，回去倒碗茶顺一顺。”',
    favorite: '“{dish}正中我下怀，撑完一趟船就想这一口。”',
    fresh: '“{dish}一入口就知是新粮，这股香在船上也闻得着。”',
    fits: '“秋社吃上{dish}，今儿这趟船也算有了盼头。”',
  },
  yun: {
    praise: '“{dish}一口吃下去，像把这季秋天收好了。”',
    plain: '“{dish}温温的，正好垫一口。”',
    bad: '“{dish}先放放，下回把火放轻些。”',
    favorite: '“{dish}是我爱吃的，留着最后一口也舍不得咽。”',
    fresh: '“{dish}的新粮香轻轻的，咽下去还在。”',
    fits: '“{dish}端上秋社桌，倒像一年只唱这一回的山歌。”',
  },
};

export const BANQUET_GIVEN = {
  shi: '“{dish}搁我碗里就成，你也吃，别光顾着我。”',
  gui: '“哎呀，还给我夹了{dish}！快，把你的碗也递来。”',
  aman: '“{dish}给我啦？那我可一筷子就吃了！”',
  qiao: '“我手短，正够不着{dish}呢。多谢你。”',
  zhou: '“{dish}都到我碗里了，得，我把这口接稳喽。”',
  yun: '“你夹的{dish}我收下了，等我慢慢尝。”',
};

export const BANQUET_GIVEN_NEXT = {
  shi: '“昨儿你夹的{dish}我记着呢。改日到我家来吃饭。”',
  gui: '“昨儿你夹给我的{dish}，我回家还跟人念叨呢。”',
  aman: '“昨儿那口{dish}是你夹的。下回我也抢个先，给你夹一筷！”',
  qiao: '“昨儿你夹{dish}时，我记住了那双筷子的位置，想添到画里。”',
  zhou: '“今早撑船时我还想起昨儿那口{dish}，多亏你给我夹过来。”',
  yun: '“昨儿那口{dish}我还记着。你来后山时，我给你沏碗茶。”',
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
