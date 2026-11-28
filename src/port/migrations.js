// 存档的逐级升级：MIGRATIONS[n] 把版本 n 的 state 变成版本 n+1 的。读档、版本号在 save.js。
// 升级里的数值一律写死，不引用 content 里“现在”的数：旧档升到某一版的结果不能跟着以后的调整变。
import { EARLY } from './migrations-early.js';

const words = text => text.trim().split(/\s+/);
// v43 那时能随手吃、不占碗盘的熟食（写死）
const HANDHELD_V43 = words(
  `烤栗子 糖烤栗子 炭烤土豆 香草烤土豆 烤南瓜 糖烤芋头 茶叶蛋 姜茶 香草茶`,
);
// v21 那时图鉴里有的东西（写死，以后图鉴加了东西也不改这一份）
const CATALOG_V21 = [
  ...words(`
  bleak crucian yellowcat carp grass mandarin sleeper bitterling topmouth bream culter yellowtail
  catfish
`).map(f => 'fish.' + f),
  ...words(`
  shrimp crab snail mussel shard oldCoin shuttle waterweed oldSandal mugwort malan brake shepherd
  shoot willowTwig tea herb wildPeach berry cicadaShell lotusFlower leaf peachGum lotusPod
  caltrop mushroom chestnut pinecone straw camphorWood pineNeedles pebble moss earthEar
  veg.qingcai chive cucumber longbean pumpkin radish cabbage
`),
];

// v40 小屋收紧、小院扩大以后，篱笆里和屋里重新摆过的范围（写死，以后再挪不改这一份）
const V40_YARD = { x0: 3, y0: 2, x1: 18, y1: 14 };
// 篱笆外新摆的东西压着的格子：草垛两格、粮袋、柴垛、枯木、树、灌木、蕨
const V40_YARD_TAKEN = ['19,10', '20,10', '19,12', '21,11', '21,7', '24,7', '26,6', '19,7'];
const inV40Yard = (x, y) =>
  x >= V40_YARD.x0 && x <= V40_YARD.x1 && y >= V40_YARD.y0 && y <= V40_YARD.y1;
const v40Moved = (map, x, y) =>
  map === 'cottage' ||
  (map === 'yard' && (inV40Yard(x, y) || V40_YARD_TAKEN.includes(`${x},${y}`)));

export const MIGRATIONS = {
  45(state) {
    // 门边挂钩和床头木箱：头上戴的家什还没有，谁都没披戴着；木箱还没打开过、没翻出过东西。
    // 蓑衣还是衣箱里的衣裳，身上穿着的照旧穿着（挂回去换成原衣）。
    const w = state.world;
    w.meta.version = 46;
    w.gear = {
      hats: Object.fromEntries(Object.keys(w.households).map(id => [id, []])),
      on: Object.fromEntries(Object.keys(w.packs).map(id => [id, { hat: null, under: null }])),
      nudged: 0,
    };
    w.chests = Object.fromEntries(Object.keys(w.packs).map(id => [id, { opened: 0, found: [] }]));
    return state;
  },
  44(state) {
    // 院里添置（G-38）：旧档算已经安顿好，开局就有的木墩、长凳、腌菜坛、晒匾（成了晾晒架）都记作添好了；
    // 修好的井边石台改叫水缸边青石台；修过的竹编鸡窝并进篱笆鸡窝（还没搭的就算搭好了）。
    // 鸡窝多记两样：堆肥箱里沤着的那一批哪天填的、哪天晒过被子，旧档都没有。
    const w = state.world;
    w.meta.version = 45;
    const y = w.yardFix;
    const rename = m => {
      if (m.well) m.stone = m.well;
      delete m.well;
      const coop = m.coop;
      delete m.coop;
      return coop;
    };
    const coop = rename(y.fixed);
    rename(y.gifts);
    for (const id of ['workbench', 'bench', 'pickle', 'drying']) y.fixed[id] ??= w.clock.day;
    for (const h of Object.values(w.homesteads)) {
      if (coop) h.coop = true;
      h.heap = 0;
      h.aired = 0;
    }
    return state;
  },
  43(state) {
    // 书架：每人架上开局一本《稻乡旧历》；落脚单带了半旧诗册的，诗册也摆上（都还没读）。
    const w = state.world;
    w.meta.version = 44;
    w.books = Object.fromEntries(
      Object.keys(w.packs).map(id => {
        const have = { almanac: 0 };
        if (w.growth?.[id]?.origin?.keepsake === 'poems') have.poems = 0;
        return [id, { have, done: {}, letters: [], news: 0 }];
      }),
    );
    return state;
  },
  42(state) {
    // 碗盘和剩菜：每户开局的一只海碗、两只浅盘都干净；已经盛着菜在手上、桌上的碗盘不够数就补上。
    // 灶上、手上、桌上的剩菜从升级这天起算，免得一升级就馊掉一灶台。
    const w = state.world;
    w.meta.version = 43;
    const kind = d =>
      HANDHELD_V43.includes(d.base) ? null : d.method === 'stew' ? 'bowl' : 'plate';
    const busy = [...Object.values(w.hands).flat(), ...Object.values(w.tables).flat()];
    const used = k => busy.filter(d => kind(d) === k).length;
    w.wares = Object.fromEntries(
      Object.keys(w.households).map(id => [
        id,
        {
          own: { bowl: Math.max(1, used('bowl')), plate: Math.max(2, used('plate')) },
          dirty: { bowl: 0, plate: 0 },
          stack: { bowl: 0, plate: 0 },
        },
      ]),
    );
    const fresh = d => (d.day = Math.max(d.day, w.clock.day));
    for (const k of Object.values(w.kitchens)) k.dishes.forEach(fresh);
    busy.forEach(fresh);
    return state;
  },
  41(state) {
    // 饭桌：热菜端在手上、摆上屋里饭桌。旧档手上、桌上都空着；行囊里本来装着的热饭留着，照旧哪儿都能吃，
    // 灶台上的一份不动。
    const w = state.world;
    w.meta.version = 42;
    w.hands = Object.fromEntries(Object.keys(w.packs).map(id => [id, []]));
    w.tables = Object.fromEntries(Object.keys(w.households).map(id => [id, []]));
    return state;
  },
  40(state) {
    // 白天能歇晌了：每人记一个「哪天歇过晌」，旧档从没歇过记起。
    const w = state.world;
    w.meta.version = 41;
    w.naps = Object.fromEntries(Object.keys(w.packs).map(id => [id, -1]));
    return state;
  },
  39(state) {
    // 小屋收紧、小院扩大：站在屋里或篱笆里的人挪回床边、屋门口，当天冒出来的野物和翻找点
    // 落在重摆范围里的不要了（第二天照常重冒、重抽）。菜地一格没动。
    const w = state.world;
    w.meta.version = 40;
    for (const p of Object.values(w.people)) {
      if (!v40Moved(p.map, p.x, p.y)) continue;
      Object.assign(
        p,
        p.map === 'cottage' ? { x: 3, y: 7, dir: 'down' } : { x: 8, y: 9, dir: 'down' },
      );
    }
    for (const g of Object.values(w.ground))
      g.items = g.items.filter(i => !v40Moved(i.map, i.x, i.y));
    const spotGone = id => {
      const [map, at] = id.split(':');
      const [x, y] = at.split(',').map(Number);
      return v40Moved(map, x, y);
    };
    for (const s of Object.values(w.search)) {
      s.cues = s.cues.filter(id => !spotGone(id));
      s.done = s.done.filter(id => !spotGone(id));
    }
    return state;
  },
  38(state) {
    // 阿满进县城：多记托捎的货、县城大单，旧档从没托过、没接过单子记起。
    const w = state.world;
    w.meta.version = 39;
    w.town = { errands: [], order: null, last: 0, done: 0 };
    return state;
  },
  37(state) {
    // 小屋里六处摆设能换：多记买下了哪几样、每处摆的哪样，旧档全是原样。
    const w = state.world;
    w.meta.version = 38;
    w.decor = { owned: [], on: {} };
    return state;
  },
  36(state) {
    // 集日摊子上的小玩意（猜斤两、比大瓜）：多记今天玩过哪几个，旧档从没玩过记起。
    const w = state.world;
    w.meta.version = 37;
    w.fairPlay = { day: 0, done: [] };
    return state;
  },
  35(state) {
    // 集场路南摆摊：铺子多记今天三个摊位上是谁、每个摊子收了几份。旧档今天摊位空着，明早摆出来。
    const w = state.world;
    w.meta.version = 36;
    w.shops.out = [null, null, null];
    w.shops.stallTook = {};
    return state;
  },
  34(state) {
    // 「四季安居」从 60 个清早改成一年的天数（那时是 14×4=56）。旧档已经过满 56 个清早还没得的，
    // 当场补上（记在今天，第二天照常有人道喜），不用再等一个清早。
    const w = state.world;
    w.meta.version = 35;
    for (const a of Object.values(w.achievements || {}))
      if (!a.earned.days60 && (a.counts.days60 || 0) >= 56) {
        a.counts.days60 = 56;
        a.earned.days60 = w.clock.day;
      }
    return state;
  },
  33(state) {
    // 收菜筐拆掉：筐里还没收走的东西、已经付了钱还没捎到的货，都收进自家橱柜。
    // 铺子多记今天每类收了几份、给出去多少钱（转手卖的本钱），旧档从零记起。
    const w = state.world;
    w.meta.version = 34;
    const QTY = { salt: 4, soy: 3, vinegar: 3, sugar: 3, chili: 3, scallion: 2, wine: 3 };
    const items = w.households.home.items;
    // 橱柜里一样东西最多 9999 份（household 的校验），满了就不再往上加
    const add = (id, n) => (items[id] = Math.min(9999, (items[id] || 0) + n));
    for (const [id, n] of Object.entries(w.basket?.goods || {})) add(id, n);
    for (const [id, n] of Object.entries(w.basket?.order || {})) add(id, n * (QTY[id] || 1));
    delete w.basket;
    w.shops.took = {};
    w.shops.paid = 0;
    // 乡邻今天想要什么照这颗种子挑，一整天不变（清早再换）
    w.deals = { day: w.clock.day, seed: w.meta.seed, n: {} };
    return state;
  },
  32(state) {
    // 第 3 块：借、还、帮、传、拿。旧档里谁也不欠谁，也没人在院门口等着借钱。
    const w = state.world;
    w.meta.version = 33;
    w.debts = { seq: 0, debts: [], ask: null, asked: {} };
    return state;
  },
  31(state) {
    // 食为天：每人记近几天吃了哪几类、吃过哪些菜、哪几样状态已经说过。旧档从空的记起。
    const w = state.world;
    w.meta.version = 32;
    w.diet = Object.fromEntries(
      Object.keys(w.packs).map(id => [id, { log: [], tasted: [], seen: [] }]),
    );
    return state;
  },
  30(state) {
    // 成就分档、贺喜、称号（G-31）：每人多记只数当天的那几样从哪天数起、哪件提过了、今天贺哪件、戴哪个称号。
    // 旧档里已经得了的都算提过了，读档后不会一下子冒出一串道喜。
    const w = state.world;
    w.meta.version = 31;
    const day = w.clock.day;
    for (const a of Object.values(w.achievements)) {
      a.daily = {};
      a.told = Object.fromEntries(Object.keys(a.earned).map(id => [id, day]));
      a.herald = null;
      a.title = null;
    }
    return state;
  },
  29(state) {
    // 第 4 块：做事攒性情、天时年景和节令、村民的盼头、局面池。旧档的主角已经有落脚单上挑的两个性情，
    // 第三个照新规矩攒；过了头半个月的档，下个清早按攒得的落定（多半空着）。年景从平常起，盼头都还没起念头。
    const w = state.world;
    w.meta.version = 30;
    w.leaning = {
      tally: {},
      wait: {},
      offer: null,
      heard: [],
      seen: null,
      pulled: 0,
      settled: false,
    };
    w.almanac = { year: 'plain', told: [], last: null, joined: 0 };
    const idle = () => ({ state: 'idle', n: 0, stage: 0, told: -1, side: false, since: 0, at: 0 });
    w.hopes = Object.fromEntries(
      ['shi', 'aman', 'qiao', 'gui', 'zhou', 'yun'].map(id => [id, idle()]),
    );
    w.scenes = { live: [], done: {}, echo: [] };
    return state;
  },
  28(state) {
    // 本事的升级曲线拉长、经验改成按出力给并且当天边际递减（每门本事记一份今天长了多少）。
    // 旧档的经验照级换算到新曲线上：同一级、级内同样的进度，升上来不掉级。两张表都写死。
    const w = state.world;
    w.meta.version = 29;
    const OLD = [0, 4, 10, 18, 30, 45],
      NEW = [0, 20, 80, 200, 420, 760];
    const rescale = xp => {
      const lv = OLD.filter(n => xp >= n).length - 1;
      if (lv >= OLD.length - 1) return NEW[lv] + Math.round((xp - OLD[lv]) * 10);
      const part = (xp - OLD[lv]) / (OLD[lv + 1] - OLD[lv]);
      return NEW[lv] + Math.floor(part * (NEW[lv + 1] - NEW[lv]));
    };
    for (const g of Object.values(w.growth)) {
      for (const k of Object.keys(g.xp)) g.xp[k] = rescale(g.xp[k]);
      g.today = Object.fromEntries(Object.keys(g.xp).map(k => [k, 0]));
    }
    // 吃腻了：每户记最近吃的几道菜，旧档从空的记起
    for (const k of Object.values(w.kitchens)) k.recent = [];
    return state;
  },
  27(state) {
    // 集日收尾、小院翻修、满院飘香：钓客第二天上门答过没有、院里修好了哪几处、飘香的记录。
    // 比鱼的回响多记一样「为什么上门」，旧档里的回响都当没什么特别的来由。
    const w = state.world;
    w.meta.version = 28;
    if (w.match.echo) w.match.echo.how = null;
    w.matchVisit = { day: 0 };
    w.yardFix = { fixed: {}, trim: false, gifts: {} };
    w.aroma = { today: null, echo: null, count: 0 };
    return state;
  },
  26(state) {
    // 人心的底子后半段：村里六户和铺子的家底（sim/plugins/purse.js）、见闻、心烦的记账、村民做事的记录。
    // 各户开局的钱写死在这里；年景都从平常起，换季那天才定。心烦的数原来就在人物档案里，不动。
    const w = state.world;
    w.meta.version = 27;
    const COINS = { shi: 60, gui: 45, aman: 22, qiao: 14, zhou: 40, yun: 32, shop: 120 };
    w.purses = {
      houses: Object.fromEntries(
        Object.entries(COINS).map(([id, coins]) => [id, { coins, fortune: 0, short: null }]),
      ),
      tally: { wet: 0, heavy: 0 },
      spent: [],
    };
    w.witness = { seq: 0, list: [] };
    const fresh = () => ({ day: 0, n: {}, quiet: 0, coped: 0, snap: null });
    w.vexes = Object.fromEntries(
      ['hero', 'shi', 'gui', 'aman', 'qiao', 'zhou', 'yun'].map(id => [id, fresh()]),
    );
    // 读档这一段算已经打过分（清晨 6 点、午前 9 点、午后 12 点、傍晚 15 点各一段），下一段起村民才做事
    const slot = [540, 720, 900].filter(m => w.clock.minute >= m).length;
    w.deeds = { at: w.clock.day * 4 + slot, day: 0, done: {} };
    return state;
  },
  25(state) {
    // 开局两选换成落脚单（content/settle.js）：选过两选的，落脚单五项都记成空的，不补发好处
    const w = state.world;
    w.meta.version = 26;
    const blank = { reason: null, keepsake: null, family: null, own: null, friend: null };
    for (const g of Object.values(w.growth)) if (g.origin) g.origin = { ...blank };
    return state;
  },
  24(state) {
    // 外乡过客（sim/plugins/passers.js）：谁都还没来过，明天清早起才有人路过
    const w = state.world;
    w.meta.version = 25;
    w.passers = { today: [], met: {}, echo: [] };
    return state;
  },
  23(state) {
    // 彩头留下的痕迹（sim/plugins/prizes.js）：每个有行囊的人一份，什么都还没摆
    const w = state.world;
    w.meta.version = 24;
    w.prizes = Object.fromEntries(Object.keys(w.packs).map(id => [id, { since: {} }]));
    return state;
  },
  22(state) {
    // 集日比鱼（sim/plugins/fair-match.js）：一份比鱼的记录，从零起。今天要是集日，钓客下个集日才来。
    const w = state.world;
    w.meta.version = 23;
    const host = () => ({ met: 0, last: null, caught: false });
    w.match = { fairs: 0, wins: 0, hosts: { he: host(), qian: host() }, today: null, echo: null };
    return state;
  },
  21(state) {
    // 地上冒野货（sim/plugins/ground.js）：每个有行囊的人一份今天地上冒在哪儿。旧档今天地上什么也没有，
    // 过一夜就冒出来了。翻找里原先给它留的空位（search 的 ground）去掉。
    const w = state.world;
    w.meta.version = 22;
    w.ground = Object.fromEntries(Object.keys(w.packs).map(id => [id, { items: [] }]));
    for (const s of Object.values(w.search)) delete s.ground;
    return state;
  },
  20(state) {
    // 图鉴（sim/plugins/catalog.js）：每个有行囊的人一份——图鉴里每样收过几回、头一回哪天、见没见过极品、
    // 鱼见过哪几档，加上今天钓上几条。旧档照已有的记录补上：钓过的鱼（条数）、翻到过的东西（算一回）、
    // 出过极品的东西。日子不知道的记成升级这天；鱼见过哪几档、菜园收过什么旧档没记，从这一版起算。
    const w = state.world;
    w.meta.version = 21;
    const book = new Set(CATALOG_V21);
    w.catalog = {};
    for (const id of Object.keys(w.packs)) {
      const items = {};
      const add = (item, n, day) => {
        if (!book.has(item)) return;
        items[item] ??= { n: 0, day };
        items[item].n = Math.min(1e6, items[item].n + n);
        items[item].day = Math.min(items[item].day, day);
      };
      for (const [fish, r] of Object.entries(w.fishing?.[id]?.records || {}))
        if (r.n > 0) add('fish.' + fish, r.n, w.clock.day);
      for (const [item, day] of Object.entries(w.search?.[id]?.found || {})) add(item, 1, day);
      for (const [fine, day] of Object.entries(w.quality?.[id]?.found || {})) {
        const plain = fine.replace(/\.fine$/, '');
        if (!items[plain]) add(plain, 1, day);
        if (items[plain]) items[plain].fine = true;
      }
      w.catalog[id] = { items, haul: { day: 0, n: 0 } };
    }
    return state;
  },
  19(state) {
    // 走图翻找（sim/plugins/search.js）：每个有行囊的人一份——今天哪几处有动静、翻过哪几处、连着几处没翻到、
    // 各样东西头一回找到是哪天、地上冒出来还没捡的、拾到的有主的东西还了没有。
    // 旧档今天没有动静（要照清早的种子挑），过一夜就有了；路边哪儿都还能翻。
    const w = state.world;
    w.meta.version = 20;
    w.search = Object.fromEntries(
      Object.keys(w.packs).map(id => [
        id,
        { cues: [], done: [], miss: 0, found: {}, ground: [], lost: {} },
      ]),
    );
    return state;
  },
  ...EARLY,
};
