// 阿满进县城（G-35 回稿）：逢三逢八（第 3、8、13……日）拉板车进城，那天不在村里。
// 规则在 sim/plugins/town.js。
//   捎货：进城前托他捎县城货，每趟最多 2 件，货钱加脚钱当场付，进城回来那天（逢四逢九）清早到家。
//         现在只捎三样县城家具（G-34 的县城货）；稿里的新菜种、香油、绸缎村里还没有，以后再加；
//         醋杂货铺天天有，不用捎。
//   大单：大约十天一张，一次最多一张，阿满回村那天清早递来。可以分几回交给阿满，交齐给钱（比零卖多一半上下），
//         有的另送一件县城家具（已经有了就多给一点钱，instead）。过期作罢，不罚。
//         稿里要做好的菜（红烧溪鱼、腊肉炒笋、荠菜春饼）先换成生货；种子、香油、绸缎这些奖励村里没有，只给钱。
export const TOWN_RULES = Object.freeze({
  every: 5, // 五天一个来回
  tripDay: 3, // 第几日进城（日子除以 5 余 3）
  backDay: 4, // 第几日回村（余 4）：捎的货、新单子都在这天清早到
  perTrip: 2, // 每趟最多捎几件
  orderGap: 10, // 两张大单之间至少隔几天
});

// 捎货单：[处, 样]（content/furniture.js 的县城货）和脚钱；货钱照摆设的价钱。
// 不是摆设的（粉青釉碗盘套，G-36）自己写 name、price；ware 表示捎回来添进碗架（content/table.js 的 WARE_SHOP.set）
// item、n：捎回来 n 份这样东西放进家里（G-42 县城菜种一包四份、头道香油一瓶六回），可以一捎再捎；
// season：只在这一季捎（菜种）。价钱照 A-12：菜种整包 22–26 文，香油 35 文另加脚钱
export const ERRANDS = Object.freeze({
  'seed.eggplant': {
    item: 'seedEggplant',
    n: 4,
    season: 0,
    name: '紫皮长茄种（一包四份）',
    price: 18,
    fee: 4,
    line: '县城种子铺掌柜说这茄子一茬结得匀，种下去五六天就能摘，紫亮紫亮的。',
  },
  'seed.bitterGourd': {
    item: 'seedBitterGourd',
    n: 4,
    season: 1,
    name: '白玉苦瓜种（一包四份）',
    price: 20,
    fee: 4,
    line: '白皮苦瓜爱喝水，掌柜再三叮嘱：大热天地皮一干就得浇。',
  },
  'seed.sweetPotato': {
    item: 'seedSweetPotato',
    n: 4,
    season: 2,
    name: '红心蜜薯藤（一包四份）',
    price: 22,
    fee: 4,
    line: '薯藤拿湿稻草裹着，一路上我隔一阵洒点水，叶子还精神着呢。',
  },
  'seed.peaShoot': {
    item: 'seedPeaShoot',
    n: 4,
    season: 3,
    name: '霜打豌豆苗种（一包四份）',
    price: 20,
    fee: 4,
    line: '大冷天还卖豆苗种的，县城就那一家，掌柜说霜打过的豆苗最甜。',
  },
  'cloth.silk': {
    item: 'silk',
    n: 1,
    name: '苏绣云纹绸缎（一匹）',
    price: 65,
    fee: 5,
    line: '绣庄的绸子拿油纸包了三层，我连汗都不敢往上滴。交给桂嫂缝件衣裳，准体面！',
  },
  'oil.sesame': {
    item: 'sesameOil',
    n: 6,
    name: '头道香油（一瓶）',
    price: 35,
    fee: 3,
    line: '油坊头道榨的胡麻香油，瓶口我拿蜡封了三层，一路上香得我直咽口水。',
  },
  'ware.celadon': {
    ware: true,
    name: '粉青釉碗盘套',
    price: 40,
    fee: 4,
    line: '两只碗两只盘拿稻草一层层裹着，我一路上颠一下就摸一下，生怕磕出个豁口。',
  },
  'table.lacquer': {
    fee: 12,
    line: '哎哟累死我了！这一整张桌架拉回村，半道上坡差点没把我拉散架。',
  },
  'sill.celadon': {
    fee: 8,
    line: '瓷器最娇气，我塞在板车前头草窝里，过石桥都是抬着车轮子走的！',
  },
  'rug.embroidered': {
    fee: 15,
    line: '这么大一卷绒毯，盖在板车上跟拉着新娘子嫁妆似的，全村人都盯着瞧。',
  },
});

// 大单：tier 1 容易、2 中等、3 难；season 哪一季会来（0 春 1 夏 2 秋 3 冬）；days 期限
//   need {物品: 份数}（照 kindOf 认：各种鱼都算鱼）；coins 奖励；decor 另送的县城家具（有了就给 instead）
export const ORDERS = Object.freeze({
  tofuShop: {
    tier: 1,
    season: 0,
    who: '城南张记豆腐坊',
    why: '开春早市豆腐脑和韭菜盒子卖得旺，坊里存的黄豆见底了。',
    need: { bean: 6, chive: 5 },
    days: 4,
    coins: 84,
    lines: {
      give: '城南豆腐坊掌柜拦住我板车塞的单子，都是咱村地里常有的，凑齐了钱给得痛快！',
      done: '利索！掌柜过完秤连夸咱村的豆子饱，钱我都给你带回来了。',
      late: '晚了一步，城南那边等不及，先从邻乡收了货，咱下回再赶早。',
    },
  },
  school: {
    tier: 1,
    season: 1,
    who: '县城清溪学堂',
    why: '入夏学堂里念书娃子没胃口，厨娘想拌一盆拍黄瓜配长豆角。',
    need: { cucumber: 6, longbean: 5 },
    days: 4,
    coins: 66,
    lines: {
      give: '学堂里给孩子做饭的单子，黄瓜豆角都要嫩的，别拿老得咬不动的充数啊。',
      done: '厨娘掰开一根黄瓜咔嚓响，直说水灵，工钱一文没少。',
      late: '单子过期了，学堂昨天自己去早市买了，没事儿，菜留着咱自己吃也不亏。',
    },
  },
  pastry: {
    tier: 1,
    season: 2,
    who: '县城桂香斋点心铺',
    why: '重阳节前要做栗子糕和南瓜饼，指名要稻乡山货。',
    need: { chestnut: 6, pumpkin: 3 },
    days: 5,
    coins: 81,
    lines: {
      give: '桂香斋点心铺的单子，要甜南瓜和山板栗，这季节正满地都是，闭着眼都能凑齐。',
      done: '点心师傅一捏板栗就笑了，说比城里买的强出一大截，赏钱全在这儿！',
      late: '过了日子人家炉子都封了，这单算黄了，留着板栗冬天煨鸡吃吧。',
    },
  },
  apothecary: {
    tier: 2,
    season: 0,
    who: '县城济世堂老药铺',
    why: '清明前后雨水湿重，药铺配驱寒茶包，缺艾草、草药和嫩春笋。',
    need: { herb: 6, mugwort: 5, shoot: 4 },
    days: 5,
    coins: 114,
    decor: 'sill.celadon',
    instead: 140,
    lines: {
      give: '济世堂老先生亲笔写的单子，要草药艾草和春笋，得跑几趟后山林子才凑得齐。',
      done: '老先生闻了闻草药连点头，说咱乡下采得干净，特意把柜上这只青瓷梅瓶送你赏玩！',
      late: '药铺配药不等人，过期就作废了，下回逢三逢八我再替你打听新单子。',
    },
  },
  riverInn: {
    tier: 2,
    season: 1,
    who: '县城望江酒楼',
    why: '城里几位乡绅包了雅间赏夏雨，指名要吃现剥莲蓬配清蒸鲜溪鱼。',
    need: { fish: 5, lotusPod: 4, berry: 4 },
    days: 5,
    coins: 120,
    lines: {
      give: '望江酒楼要活鱼配莲蓬野莓，得下溪甩几竿再摸水边，钱可给得厚道！',
      done: '酒楼伙计提着鱼篓直叫好，鱼尾巴还甩人一脸水呢，这钱挣得痛快！',
      late: '席面都散了，单子自然作罢，没事，鱼留着自己吃一样香。',
    },
  },
  academy: {
    tier: 2,
    season: 2,
    who: '县城竹林书院',
    why: '邻县几位老夫子来书院讲学，院长想备一桌清淡山野素席，配新焙的山茶。',
    need: { tea: 4, mushroom: 6, tofu: 4 },
    days: 6,
    coins: 138,
    decor: 'sill.celadon',
    instead: 170,
    lines: {
      give: '书院老夫子们嘴刁，专要咱后山的茶叶和菌子，你凑齐了我拉一趟稳稳赚笔大的。',
      done: '院长亲手验的货，说这茶香清雅、菌子带松林气，连赏带价给了好大一包！',
      late: '客人都走远了，单子过期喽，别往心里去，茶叶放着也不坏。',
    },
  },
  pickleHouse: {
    tier: 2,
    season: 3,
    who: '县城丰年南北货行',
    why: '快过年了，城里各家都在囤冬菜和开胃咸菜。',
    need: { cabbage: 6, radish: 6, pickle: 4 },
    days: 5,
    coins: 108,
    lines: {
      give: '货行要白菜萝卜配腌菜，腌菜得提前备好，这单跑下来够你置办件大摆设了！',
      done: '掌柜尝了一筷子腌菜直竖大拇指，说比城里酱园子还脆，钱都带齐了。',
      late: '货行等不到货，从北乡调了一车去，单子算过期了。',
    },
  },
  wedding: {
    tier: 3,
    season: 2,
    who: '县城周府（办双满月喜酒）',
    why: '府上摆十二桌喜宴，总管高价求购活蟹、河虾和上好鲜鱼撑头道硬菜。',
    need: { crab: 4, fish: 6, caltrop: 4, wine: 2 },
    days: 6,
    coins: 204,
    decor: 'table.lacquer',
    instead: 250,
    lines: {
      give: '城里周府办喜事的大单！蟹难凑，可人家出手阔绰，凑齐了连朱漆八仙桌都白送一张！',
      done: '周府总管笑得合不拢嘴，说这批河鲜够体面！那张八仙桌我拼了老命给你拉回屋里了！',
      late: '喜酒都摆完了，这单没赶上。大户单子本就难凑，下回早点攒蟹就是。',
    },
  },
  magistrate: {
    tier: 3,
    season: 3,
    who: '县衙后厨（知县老太爷寿辰）',
    why: '老太爷年轻时在乡下住过，大寿偏要尝地道的农家腊味和山货。',
    need: { bacon: 3, saltfish: 4, shoot: 4, fish: 2 },
    days: 7,
    coins: 276,
    decor: 'rug.embroidered',
    instead: 330,
    lines: {
      give: '县衙后厨派人递来的大单，要腊肉咸鱼和冬笋，难是难，赏的可是真家伙！',
      done: '货送进府，管事赏了一卷厚实羊毛绒毯，铺你屋里准气派！',
      late: '寿宴过了日子，单子作废了。别灰心，往后大单还多着呢。',
    },
  },
  teaHouse: {
    tier: 3,
    season: 0,
    who: '县城听雨茶楼',
    why: '谷雨前茶楼办品茗雅集，掌柜想配农家米糕、春笋和刚采的嫩茶芽。',
    need: { cake: 6, tea: 6, shoot: 4, malan: 4 },
    days: 7,
    coins: 180,
    decor: ['table.lacquer', 'rug.embroidered'],
    instead: 220,
    lines: {
      give: '听雨茶楼雅集的大单，米糕、茶叶、春笋还要马兰头，够折腾几天的，敢不敢接？',
      done: '满茶楼的客人都问这米糕和新茶哪儿来的！掌柜高兴坏了，赏钱和大件我都给你拉到门口了！',
      late: '雅集散场了，单子过了日子不算数喽。留着茶叶自己泡，倒也不亏。',
    },
  },
});

export const TOWN_WORDS = Object.freeze({
  ask: [
    '行，记我脑子里了！进城那天一早我就套板车，回来准给你带到门口。',
    '哟，舍得下本钱啦？这玩意儿在城里也算体面货，钱我贴身揣稳了，绝不给你弄丢。',
    '又重又怕磕碰，你可真会挑活儿给我干！行吧行吧，看在同村份上，脚钱可一文不能少啊。',
  ],
  // 进城那天茶摊上有人说起他
  away: [
    '桂嫂说，逢三逢八一早准听不见阿满吆喝，准是又拉着板车进城了，明儿回来又得在茶摊吹半天城里见闻。',
    '石伯说，阿满进城去了。那小子嘴碎是嘴碎，替人捎东西倒从来没差过斤两。',
    '小乔说，今天集上冷清一半，阿满不在，连跟她抬杠的人都没了。',
  ],
  full: '这趟板车装不下了，下趟再说吧。',
  had: '这件你已经有了，或者已经托我捎了。',
  away_refuse: '阿满进城去了，明天才回来',
  far: '走到阿满跟前再说',
  noOrder: '眼下没有县城的单子',
  notNeeded: '单子上不要这个，或者已经交够了',
  arrived: '阿满一早把托捎的{names}送来了，放在屋里。',
  orderTitle: '县城来的单子',
  orderText: '阿满带回一张单子：{who}要{need}，{days}天内交给阿满，给{coins}文{extra}。',
  expired: '县城的单子过期了',
});
