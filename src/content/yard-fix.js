// 院里添置（G-38，合并了 G-23/G-25 的翻修六处）。规则在 sim/plugins/yard-fix.js。
// 新开的档院里只有桃树、灶、水缸，其余一件件亲手添；旧档算已经安顿好，开局有的都留着。
// 添好的东西只让一件事成立（有了木墩才劈得了柴、有了晒架才晒得了被子、有了堆肥箱才沤得了肥）或者好看，
// 不加效率。谁都能自己动手，落脚木工老鲁当天在村里就请他搭手，材料省一半、不用检定；
// 自己动手的检定没过只花力气、不扣材料，能再试。鸡窝合成一件「篱笆鸡窝」，仍在鸡窝跟前搭（homestead 插件）。
// 彩头台只能挣、不能买：赢过一回集日比鱼，或攒满 10 根稻穗，老周帮着支起。
// 挂架上挂什么按季节换（春柳条、夏艾草、秋冬干菜）；彩头台上的彩头还照 G-06 摆满日子。

/**
 * 九处（鸡窝另算）：name 名字，cost 材料，coins 铜钱，check 自己动手看哪一项（null 不检定），
 * at 添好的样子画在小院哪一格（左上那一格；图在 art/yard-fix.js），没有 at 的是地图上本来就有的物件
 * （没添时是一块打了桩的空地，见 content/maps/yard.js 的 build），need 没添时在它跟前做事说的，
 * open 走到跟前看一眼时说的，help 老鲁搭手时说的，fail 没添成，near 差一点，
 * done 添好那一下，passer 路过的村民说的一句，earn 只能挣（不能自己添）。
 */
// prettier-ignore
export const YARD_FIX = Object.freeze({
  workbench: {
    name: '旧木墩', cost: { log: 1 }, coins: 0, check: null,
    need: '院里还没立木墩：去隔壁借桂嫂家的，或拿一根原木自己立一块。',
    open: '桃树南边空着一块平地，立块稳当木墩，劈柴编筐都有了着落。',
    help: '“这根榆木结实，我给你削平顶面，斧子落下去不打滑。”',
    done: '桃树下立起一块旧木墩，斧子往上一嵌，像模像样了。',
    passer: ['shi', '“有块稳当木墩，劈柴编筐才借得上力。”'],
  },
  bench: {
    name: '桃树下长凳', cost: { log: 1, wood: 2 }, coins: 0, check: null,
    need: '树下还没有长凳：先去屋门前石阶坐坐，回头钉一条。',
    open: '桃树荫底下正好摆条长凳，歇脚看星星都有个地方。',
    help: '“四条腿给你榫牢了，坐上去一点不晃。”',
    done: '桃树荫下多了一条厚木长凳，被日头晒得暖烘烘的。',
    passer: ['zhou', '“树荫底下摆条长凳，傍晚坐这儿吹风最美。”'],
  },
  pickle: {
    name: '粗陶腌菜坛', cost: {}, coins: 8, check: null,
    need: '院里还没有腌菜坛：花几文钱托桂嫂匀一只旧坛来。',
    open: '水缸东边空着，摆只腌菜坛，吃不完的鲜菜就不糟蹋了。',
    done: '桂嫂匀来一只矮胖粗陶坛，口沿带水槽，扣着素陶盖。',
    passer: ['gui', '“院里有了腌菜坛，吃不完的鲜菜就不糟蹋了。”'],
  },
  drying: {
    name: '竹木晾晒架', cost: { strip: 3, log: 1 }, coins: 0, check: 'chijia',
    need: '院里还没有晾晒架：拿竹篾和一根原木支一个。',
    open: '桃树旁日头敞亮，支个晾晒架，晴天好晒被子。',
    help: '“横梁我给你架平了，搭两床被子都不弯。”',
    fail: '竹竿插得有点斜，横梁一放就往下溜。',
    near: '竹篾老是扎不紧——持家再熟些，就能绑得牢靠。',
    done: '两根竹竿支起素木横梁，底下搁一只扁圆竹晒匾。',
    passer: ['gui', '“日头正好，把被子搭上去晒一晌，晚上睡着香！”'],
  },
  shed: {
    name: '灶边柴棚', cost: { wood: 3, straw: 3, camphorWood: 1 }, coins: 0, check: 'tige', at: [14, 8],
    open: '柴堆直接搁地上容易返潮，灶边搭个架空小柴棚，雨天烧火才利索。',
    help: '“坡顶斜度给你算好了，大雨浇下来一滴不漏进柴里。”',
    fail: '草顶铺得略薄，得多添两把稻草压严实。',
    near: '棚顶梁有点沉——体格再壮实些，就能稳稳架上。',
    done: '灶边多了座齐腰高的干柴棚，往后雨天掌火再不怕湿柴冒烟。',
    passer: ['shi', '“柴禾避着雨，阴天烧灶才不冒一屋青烟。”'],
  },
  stone: {
    name: '水缸边青石台', cost: { pebble: 3, strip: 1 }, coins: 0, check: 'chijia', at: [11, 9],
    open: '水缸前踩出一圈烂泥，拿鹅卵石铺个石台，洗碗洗菜才不溅一脚泥。',
    help: '“顺手帮把石缝灌实咯，保准十年不积水。”',
    fail: '边角两块石头有点翘，还得重新垫点细土。',
    near: '石块大小不匀——持家再熟些，就能拼得严丝合缝。',
    done: '水缸前铺开一块亮净溪石台，提水涮碗再也不沾泥点。',
    passer: ['zhou', '“水缸前铺上青石，提水涮碗脚下清爽多了。”'],
  },
  rack: {
    name: '篱笆门竹挂架', cost: { willowTwig: 3, strip: 1, pinecone: 1 }, coins: 0, check: 'chijia', at: [11, 14],
    open: '旧篱笆门松垮了，拿柳条重扎一道，门边再支个竹挂架。',
    help: '“门轴我给你削圆了，开起来一点不吱呀响！”',
    fail: '门闩略微歪了点，再削一根竹销子插紧就行。',
    near: '柳条老打滑——持家再熟些，就能编出整齐门框。',
    done: '院门焕然一新，右侧两层竹挂架正好晾艾草、挂干菜。',
    passer: ['aman', '“农具挂在门边，出门拎起就走，省得满屋翻。”'],
  },
  compost: {
    name: '木板堆肥箱', cost: { log: 2, wood: 1 }, coins: 0, check: 'tige',
    need: '院里还没有堆肥箱：拿两根原木钉一个。',
    open: '鸡窝西边靠篱笆，钉个堆肥箱，残叶烂草沤几天就是好肥。',
    help: '“几块旧杉木板给你钉严了，沤肥不漏汤。”',
    fail: '木板钉歪了一块，缝大得能伸进指头。',
    near: '原木太沉——体格再壮实些，就能一个人锯开钉好。',
    done: '鸡窝西边多了一只旧杉木矮方槽，半掩着湿土与干草。',
    passer: ['shi', '“残叶烂草收进箱里沤着，庄稼人看着就顺眼。”'],
  },
  platform: {
    name: '院角彩头台', cost: {}, coins: 0, check: null, at: [15, 10], earn: true,
    extra: 'shard', // 有青瓷片就嵌一圈边，没有也能支
    open: '院角空着可惜，赢过一回集日比鱼，或攒够十根稻穗，老周就来帮你支个彩头台。',
    help: '“台角我给你收齐了，摆再沉的瓜王也压不塌！”',
    done: '老周搬来木料，院角支起一座齐腰高的素木小方台。',
    doneExtra: '台沿嵌了一圈温润的青瓷片。',
    passer: ['qiao', '“彩头摆在这儿，路过的人隔着篱笆都能瞧见！”'],
  },
});

/** 彩头台挣到手的坎：赢过几回比鱼，或攒到几根稻穗。 */
export const PLATFORM_EARN = Object.freeze({
  wins: 1,
  rice: 10,
  not: '还没挣到：赢过一回集日比鱼，或攒满十根稻穗',
});

export const FIX_IDS = Object.freeze(Object.keys(YARD_FIX));

/** 请老鲁搭手：他今天在村里，材料省一半（往上取整），不用检定。自己动手检定的坎。 */
export const FIX_HELP = Object.freeze({ passer: 'carpenter', name: '老鲁', dc: 5, near: 15 });

/** 挂架上按季节挂什么（春夏秋冬），图在 art/yard-fix.js。 */
export const RACK_SEASON = Object.freeze([
  'rackWillow',
  'rackMugwort',
  'rackDriedVeg',
  'rackDriedVeg',
]);

/**
 * 添好以后招进院来的人（G-25 第三节、G-38 第三节）。每处可以有几件，从上往下看头一件对得上的：
 * when 什么时候（wet 下不下雨、slots 一天第几段、seasons 哪几季、every 隔几天一回），
 * who 谁来（按顺序挑第一个此刻在外头的），doing 看人页上那一句（各件不同），
 * say 跟他说话时先说的一句，gift 留下什么，news 顺嘴捎来一条村里的事，borrow 借走什么，
 * mood 你心情涨多少。一处一天一回。彩头台不招一个人，招一圈围观的（院里摆着彩头的那几天，午后）。
 */
// prettier-ignore
export const YARD_GUESTS = Object.freeze({
  bench: [
    { when: { wet: false, slots: [2] }, who: ['shi', 'zhou'],
      doing: '借树荫坐在长凳上歇脚',
      say: '“借你树荫坐半袋烟工夫，院里比路上凉快。”', mood: 1 },
  ],
  drying: [
    { when: { wet: false, slots: [1], every: 2 }, who: ['gui'],
      doing: '借你的晒架晒把豆角',
      say: '“你家院子日头敞亮，借晒架边儿晒把豆角干啊！”',
      gift: ['longbean', 1] },
  ],
  stone: [
    { when: { wet: false, slots: [0, 1] }, who: ['gui'],
      doing: '借你的缸水洗萝卜',
      say: '“石台铺得真亮堂，借你一瓢凉水洗萝卜！顺嘴告诉你——”',
      news: true, gift: ['radish', 1] },
    { when: { wet: false, slots: [2], seasons: [1, 2] }, who: ['aman'],
      doing: '舀瓢缸水冲把脸',
      say: '“热坏了！借你青石台舀瓢凉水冲把脸！哎哟真凉快！”',
      gift: ['bean', 1] },
    { when: { wet: false, slots: [3] }, who: ['yun'],
      doing: '借口清水洗手上的泥',
      say: '“借口清水洗洗手……铺了石台，脚下真干净。”', mood: 1 },
  ],
  coop: [
    { when: { wet: false, slots: [0] }, who: ['gui'],
      doing: '隔着篱笆夸你的鸡窝',
      say: '“瞧你这竹顶鸡窝编得多精神，母鸡毛都亮了！”', mood: 1 },
    { when: { wet: false, slots: [2] }, who: ['qiao'],
      doing: '抱着掌柜隔篱看母鸡',
      say: '“掌柜别扑！人家的鸡窝编得结实着呢，钻不进去！”', mood: 2 },
  ],
  platform: [{ when: { slots: [2] } }],
  workbench: [],
  pickle: [],
  compost: [],
  rack: [
    { when: { wet: false, slots: [3] }, who: ['yun'],
      doing: '站在竹挂架前看你晾的草药',
      say: '“路过闻见艾草香……你晒得真匀，一点没发黑。”', mood: 2 },
    { when: { wet: false, slots: [0], every: 3 }, who: ['shi'],
      doing: '顺手替你按紧门闩',
      say: '“你的柳条门倒挺经吹，门闩我帮按紧了。干菜挂背风面才晒得透。”' },
  ],
  shed: [
    { when: { wet: true, slots: [0, 3] }, who: ['gui', 'aman'],
      doing: '来借两根干柴引火',
      say: '“雨下得我家柴全潮了，借你棚里两根干柴引火！”',
      borrow: ['wood', 1] },
    { when: { wet: true, slots: [1, 2] }, who: ['aman', 'zhou', 'qiao'],
      doing: '进院躲雨，站在柴棚檐下',
      say: '“哟，柴棚搭得真结实，借你这儿躲两分钟急雨！”',
      gift: ['shepherd', 1] },
  ],
});

/** 院里摆着彩头时围观的人说的一句：[头一回看见, 看了几天以后]（G-25 第四节）。 */
// prettier-ignore
export const PLATFORM_LOOK = Object.freeze({
  shi:  ['“好沉一颗彩头！摆在院角石台上，全村田头都跟着长脸。”', '“天天路过瞅一眼，越看越扎实，今年准保风调雨顺。”'],
  gui:  ['“哎哟真喜庆！垫着金稻草往石台上一放，整条巷都亮堂了！”', '“邻村来串门的都夸你院角那颗彩头，嫂子听着也得意！”'],
  aman: ['“好家伙！这彩头摆在门口，我拉车路过都忍不住多看两眼！”', '“哈哈，每天早起看一眼你家石台，干活都添三分精神！”'],
  qiao: ['“哇！摆在石台上像镇店之宝似的，借我画进小册子呗？”', '“掌柜天天蹲在石台边晒太阳，怕是把它当自家宝贝啦！”'],
  zhou: ['“老头子活这么大岁数，头回见人把好彩头供得这么雅致！”', '“风吹日晒依然水灵，地气养人，你这小院聚福气哩。”'],
  yun:  ['“真好看……摆在石台上，院子一下子暖和起来了。”', '“每次下山路过看见它，心里都会悄悄高兴一下呢。”'],
});
