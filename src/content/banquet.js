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
// 此表的句子会在次日被原样转述，不写当场动作。
export const BANQUET_SAY = {
  shi: {
    praise: '“{dish}好，饭有饭香，这才像过秋社。”',
    plain: '“{dish}家常，吃着熨帖。”',
    bad: '“{dish}这火候，下回守着灶看一眼。”',
    favorite: '“{dish}是我最吃得惯的，吃多少回也不腻。”',
    fresh: '“{dish}那股新粮香一尝就认得，地里没白忙。”',
    fits: '“秋社有了{dish}，这一季的收成才算上了桌。”',
  },
  gui: {
    praise: '“你那{dish}，我才搁下筷子就想再夹一口！”',
    plain: '“{dish}端来正好，咱们就着吃。”',
    bad: '“{dish}火候差一点，下回我陪你看火。”',
    favorite: '“哟，还是我最爱吃的{dish}，这味儿一想就香！”',
    fresh: '“{dish}那股新粮香真讨喜，闻过一回就记得。”',
    fits: '“{dish}最衬秋社，大伙儿围着一桌吃才有过节的味儿。”',
  },
  aman: {
    praise: '“那{dish}好吃！我一抬眼，碗底都见了。”',
    plain: '“{dish}我尝了，配饭不错。”',
    bad: '“{dish}吃着有点不对，这锅火跑快了吧？”',
    favorite: '“{dish}我最爱吃了，连碗底那点香都舍不得落下！”',
    fresh: '“{dish}那股新粮香我可认得，吃完还在嘴里打转。”',
    fits: '“平日哪常吃得着{dish}？秋社的好味道我记下了！”',
  },
  qiao: {
    praise: '“{dish}收得巧，吃完嘴里还留着香。”',
    plain: '“我尝了{dish}，是朴实的味道。”',
    bad: '“{dish}有几口没吃顺，慢慢来。”',
    favorite: '“我最喜欢{dish}，那滋味慢慢回想还有余香。”',
    fresh: '“{dish}里的新粮微微发甜，清清淡淡的，我记得。”',
    fits: '“{dish}和秋社的桌子真相称，想起来就像一幅画。”',
  },
  zhou: {
    praise: '“{dish}够味，坐在水边我还惦记着哩。”',
    plain: '“{dish}配热饭，挺好。”',
    bad: '“我吃了{dish}，回去倒碗茶顺一顺。”',
    favorite: '“{dish}正合我的口味，撑船累了也惦记这味儿。”',
    fresh: '“{dish}有股新粮香，撑到河心还能想起那味儿。”',
    fits: '“秋社吃到{dish}，连撑船的老伙计也觉着过了节。”',
  },
  yun: {
    praise: '“{dish}一口吃下去，像把这季秋天收好了。”',
    plain: '“{dish}温温的，正好垫一口。”',
    bad: '“{dish}先放放，下回把火放轻些。”',
    favorite: '“{dish}是我最爱吃的，吃过了还想那点余味。”',
    fresh: '“{dish}有股轻轻的新粮香，过了好一会儿也没散。”',
    fits: '“秋社的{dish}像那支一年唱一回的山歌，尝过就忘不了。”',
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

export const BANQUET_AFTER = Object.freeze({
  leaveAt: 15 * 60,
  stepMinutes: 10,
  stepMs: 250,
  chatterMin: 3000,
  chatterSpread: 3001,
  poseMs: 1200,
});

export const BANQUET_LINES = {
  guide: '点桌上的菜挑一两道；点邻座的碗，能把菜夹给他。挑好了按『动筷』。',
  emptySlot: '点桌上的菜',
  confirmEmpty: '还没挑菜。直接动筷就由乡邻替你夹，再按一次『动筷』开席。',
  afterTitle: '饭后',
  after: '席吃完了，乡邻边喝茶边聊，申时起陆续散席，戌时收桌。',
  linger: '坐着听到散席',
  walkAway: '起身走走',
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
};
