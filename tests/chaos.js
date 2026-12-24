// 乱玩全部命令的“玩家”（L4 用，tools/chaos.mjs 跑长局也用它）。和 replay.test.js 里
// 只会种田说话的那个不同：
//   1. 它在七张地图之间走动，走到灶台、橱柜、采集点、柜台、茶桌、水边、床边，像外壳那样拼输入；
//   2. 它把“给玩家的拒绝”和“程序出错”（端口的 onError）分开记，后者一律算 bug；
//   3. 可以混进一定比例的乱填输入（类型不对、越界、原型上的名字），看端口挡不挡得住。
// 只通过端口发命令、问查询；content 只用来挑输入。
import { createGame } from '../src/port/game.js';
import { MAPS, actAt, walkable, farmable, waterSource, isHome } from '../src/content/maps/index.js';
import { ITEMS } from '../src/content/items.js';
import { kindOf } from '../src/content/pantry.js';
import { OUTDOOR, HOMEWORK } from '../src/content/activities.js';
import { TEA_DEEDS } from '../src/content/market.js';
import { ORIGINS } from '../src/content/settle.js';
import { TEMPERS } from '../src/content/traits.js';
import { ON_MAP } from '../src/content/people.js';
import { CUTS, METHODS } from '../src/content/recipes.js';
import { dishSize } from '../src/sim/dish.js';
import { handheld } from '../src/content/table.js';
import { FAIR_GAMES } from '../src/content/fair-games.js';
import { isFairDay } from '../src/content/calendar.js';
import { PADDY } from '../src/content/paddy.js';
import { TEA_FEAST_SEATS } from '../src/content/maps/village.js';
import { bestLog } from '../src/sim/cook-fire.js';
import { COATS, HAIR } from '../src/content/wardrobe.js';
import { PRIZE_TRACES, RELEASE_MAPS } from '../src/content/prizes.js';
import { NAP } from '../src/content/body.js';
import { TALE_IDS } from '../src/content/deal-tales.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = ['up', 'down', 'left', 'right'];
const CARE = ['weed', 'bugs', 'drain', 'manure', 'uproot'];

// 每张地图算一次：能站的格、能互动的物件、菜地、水边，各带上旁边能站的格。
const layouts = new Map();
const sum = c => Object.values(c).reduce((a, b) => a + b, 0);

function layout(mapId) {
  if (layouts.has(mapId)) return layouts.get(mapId);
  const map = MAPS[mapId];
  const around = (x, y) => {
    const out = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if (walkable(map, x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
    return out;
  };
  const stand = [];
  const fields = [];
  const waters = [];
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      if (walkable(map, x, y)) stand.push({ x, y });
      if (farmable(map, x, y)) fields.push({ x, y, around: around(x, y) });
      if (waterSource(map, x, y)) waters.push({ x, y, around: around(x, y) });
    }
  const things = map.objects
    .map(([, x, y]) => actAt(map, x, y))
    .filter(Boolean)
    .map(t => ({ ...t, around: around(t.x, t.y) }));
  const usable = list => list.filter(s => s.around.length);
  const result = { stand, things: usable(things), fields: usable(fields), waters: usable(waters) };
  layouts.set(mapId, result);
  return result;
}

// 乱填的值：类型不对、越界、原型链上的名字、超长字符串。端口经 JSON 复制，NaN 会变成 null。
const JUNK = [
  ...[undefined, null, '', 'constructor', '__proto__', 'toString', 'hasOwnProperty'],
  ...[-1, 0, 0.5, 7.25, 1e9, -1e9, true, false, NaN, Infinity],
  ...[[], {}, [1, 2], { x: 1 }, 'x'.repeat(500), '1', 'all'],
];
const KEYS = ['x', 'y', 'item', 'n', 'id', 'to', 'kind', 'shop', 'items', 'spices', 'method'];
const MORE_KEYS = [
  'cut',
  'log',
  'value',
  'minutes',
  'origin',
  'keepsake', // 保留旧落脚字段作乱填输入，也不打乱既有各字段的抽签次序。
  'family',
  'own',
  'friend',
  'seed',
  'dish',
  'dir',
];
const WEAR_KEYS = ['coat', 'hair'];

/**
 * 开一局乱玩的游戏。
 * @param {number} seed
 * @param {object} [options]
 * @param {number} [options.hostile] 每一步里乱填输入的比例（0–1）
 * @param {object} [options.saved]   从这份存档接着玩
 * @param {boolean} [options.tryPaddyGate] 从夏季固定开局跑一回水口。
 * @param {boolean} [options.tryFeastPicks] 赴宴时实际选菜并让给一位同桌的人。
 * @param {boolean} [options.keepLegacyOrder] 保留旧行动次序，避免新兜底改变秋社回放存档。
 * @param {boolean} [options.debug] 写入检查开不开（开着慢很多，长局可以关掉）
 */
export function createChaos(
  seed,
  {
    hostile = 0,
    saved = null,
    debug = true,
    tryPaddyGate = false,
    tryFeastPicks = false,
    keepLegacyOrder = false,
  } = {},
) {
  const errors = [];
  const game = createGame({
    seed,
    saved,
    debug,
    onError: (error, { command, listener }) =>
      errors.push({
        type: command?.type || 'listener:' + listener,
        command: JSON.stringify(command || {}).slice(0, 300),
        message: String(error?.message || error),
        stack: String(error?.stack || '')
          .split('\n')
          .slice(1, 4)
          .join(' | '),
      }),
  });
  const r = rng(seed ^ 0x5bd1e995);
  const pick = list => list[Math.floor(r() * list.length)];
  const chance = p => r() < p;
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const tally = {};
  const log = [];
  let hostileErrors = 0;
  let unchangedOnRefusal = true;

  function send(type, input = {}, rough = false) {
    const before = errors.length;
    const revision = game.revision();
    const out = game.dispatch(type, input);
    log.push([type, input]);
    const slot = (tally[type] ||= { ok: 0, no: 0, err: 0, why: {} });
    if (out.ok) slot.ok++;
    else if (errors.length > before) {
      slot.err++;
      if (rough) hostileErrors++;
    } else {
      slot.no++;
      if (!rough) slot.why[out.reason] = (slot.why[out.reason] || 0) + 1;
    }
    if (!out.ok && game.revision() !== revision) unchangedOnRefusal = false;
    return out;
  }

  const hero = () => game.ask('hero');
  const here = () => {
    const h = hero();
    return { x: h.x, y: h.y, dir: h.dir };
  };
  const standBy = spot => ({ ...pick(spot.around), dir: pick(DIRS) });
  const goods = at => game.ask('goods', at);
  // 手上空着、也没抱着脏碗，才端得起一锅
  const handsFree = () => {
    const tb = game.ask('table');
    return !tb.hands.length && !sum(tb.ware.stack);
  };
  const some = (list, n) => {
    const rest = [...list];
    const out = [];
    while (out.length < n && rest.length)
      out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]);
    return out;
  };

  function travel() {
    if (chance(0.3)) return send('travel.to', { to: pick(Object.keys(MAPS)), at: here() });
    const doors = layout(hero().map).things.filter(t => t.to);
    if (doors.length) {
      const d = pick(doors);
      send('travel', { x: d.x, y: d.y, at: standBy(d) });
    }
  }

  function outing(t, at) {
    if (t.station === 'fish') return fishing(at);
    const ids = Object.values(OUTDOOR).filter(a => a.station === t.station);
    if (ids.length) send('gather', { id: pick(ids).id, at });
  }

  // 钓鱼：下竿（有时挂饵），提竿的时刻有准有不准，遛鱼乱按一气；也会半路收竿、走开不管
  function fishing(at) {
    if (game.ask('fishing', at).scoop) return send('fish.scoop', { at });
    const bait = chance(0.3) ? 'worm' : null;
    const cast = send('fish.cast', { at, bait });
    if (!cast.ok && !chance(0.3)) return;
    if (chance(0.1)) return void send('fish.quit', { at });
    const bout = game.ask('fishing', at)?.bout;
    const bite = bout?.float?.events.find(e => e.kind === 'bite');
    const t = chance(0.1) ? -1 : bite && chance(0.7) ? bite.at + int(0, bite.dur) : int(0, 6000);
    const hook = send('fish.hook', { at, t });
    if (!hook.ok || !hook.facts.some(f => f.type === 'fish.hooked')) return;
    if (chance(0.15)) return void send('fish.quit', { at });
    const presses = [];
    let ms = 0;
    for (let k = int(0, 12); k > 0; k--) {
      ms += int(0, 1500);
      presses.push([ms, presses.length % 2 === 0 ? 1 : 0]);
    }
    send('fish.land', { at, log: chance(0.05) ? [[5, 7]] : presses });
  }

  function housework(t, at) {
    // 窗下饭桌：手上端着菜就放下，桌上有菜就坐下吃（不抽随机数），都没有才歇脚
    if (t.dining) {
      const tb = game.ask('table', at);
      if (tb.hands.length) return send('dish.set', { at });
      // 桌上有脏碗、手上空着：收走（不抽随机数）
      const w = tb.ware;
      if (w.dirty.bowl + w.dirty.plate && w.stack.bowl + w.stack.plate === 0)
        return send('dish.clear', { at });
      // 摆着菜：端起头一样挪一挪再放下，然后坐下吃
      if (tb.dishes.length) {
        send('dish.lift', { id: tb.dishes[0].id, at });
        send('dish.set', { at });
        return send('table.eat', { at });
      }
    }
    const ids = Object.values(HOMEWORK).filter(a => a.station === t.station);
    if (ids.length) send('homestead', { id: pick(ids).id, at });
    else if (t.station === 'tea') tea(at);
  }

  function cook(at, kitchen) {
    let items;
    let spices;
    let method;
    let cut = null;
    const g = goods(at).filter(x => x.n > 0);
    const have = new Set(g.map(x => x.id));
    // 多半照着眼下材料够的菜谱做（这样短局里也能出锅），有时乱配
    const ready = kitchen.recipes.filter(
      rec => rec.items.every(i => have.has(i)) && rec.spices.every(s => have.has(s)),
    );
    if (ready.length && chance(0.6)) ({ items, spices, method } = pick(ready));
    else if (chance(0.2) && kitchen.recipes.length) {
      ({ items, spices, method } = pick(kitchen.recipes));
    } else {
      items = some(
        g.filter(x => x.cook).map(x => x.id),
        int(1, 3),
      );
      const sp = g.filter(x => x.kind === 'spice').map(x => x.id);
      spices = sp.length ? Array.from({ length: int(0, 2) }, () => pick(sp)) : [];
      method = pick(Object.keys(METHODS));
      if (chance(0.5)) cut = pick(Object.keys(CUTS));
    }
    const log = fireLog({ items, spices, method, cut });
    // 偶尔拿大铁锅多拨几份（料少拨不出的，规则会拒绝）
    const servings = chance(0.2) ? int(1, 4) : undefined;
    const out = send('cook', { items, spices, method, cut, log, servings, at });
    // 刚出锅多半趁热端走（剩菜放两天就馊了，等下回再来灶前多半已经倒了）
    const fresh = out.ok && game.ask('kitchen', at).dishes.at(-1);
    if (fresh && chance(0.7)) {
      const loose = handheld(fresh);
      // 大铁锅拨了几份的：连锅端到桌上（不抽随机数）
      if (fresh.pot && !loose && send('pot.carry', { pot: fresh.pot, at }).ok) return out;
      if (loose && game.ask('pack', at).room < 1) send('dish.eat', { id: fresh.id, at });
      else if (send(loose ? 'dish.pack' : 'dish.carry', { id: fresh.id, at }).ok)
        // 一回都还没放回过灶台就先放回一回（不抽随机数）
        if (!tally['dish.store']?.ok) send('dish.store', { id: fresh.id, at });
    }
    return out;
  }

  /** 掌火：多半照这一锅的节拍按，手有早有晚、偶尔漏按；有时稳稳做（不掌火），偶尔按出一份乱的记录。 */
  function fireLog(meal) {
    if (meal.method === 'mix' || chance(0.3)) return null;
    if (chance(0.05))
      return pick([
        [
          [5, 'flip'],
          [3, 'serve'],
        ],
        [
          [1, 'add'],
          [2.5, 'serve'],
        ],
        'x',
      ]);
    const plan = game.ask('cook.preview', { ...meal, log: null }).plan;
    if (!plan) return null;
    const spread = pick([0, 150, 400, 900, 2500]);
    let t = 0;
    return bestLog(plan)
      .filter(e => e[1] === 'serve' || !chance(0.1))
      .map(([at, key]) => {
        t = Math.max(t, Math.min(60000, at + int(-spread, spread)));
        return [t, key];
      });
  }

  function kitchenWork(at) {
    const k = game.ask('kitchen', at);
    const roll = r();
    // 身上端着饭回到灶前：多半先收回灶台
    if (k.carried.length && chance(0.6)) return send('dish.store', { id: pick(k.carried).id, at });
    // 能随手吃的还一回都没装进过行囊：先装一回（不抽随机数）
    const snack = !tally['dish.pack']?.ok && k.dishes.find(d => handheld(d));
    if (snack) {
      const full = game.ask('pack', at);
      const spare = full.room < dishSize(snack) && full.items.find(x => x.id !== 'basket');
      if (spare) send('pack.take', { item: spare.id, n: 'all', at });
      return send('dish.pack', { id: snack.id, at });
    }
    // 灶上有拨了几份的一锅、还一回都没连锅端成过：手上空着就连锅端走（不抽随机数）
    const whole = !tally['pot.carry']?.ok && k.dishes.find(d => d.pot && !handheld(d));
    if (whole && handsFree()) return send('pot.carry', { pot: whole.pot, at });
    // 灶台上的饭端走或吃掉，身上的饭收回灶台或吃掉，否则做一锅
    if (k.dishes.length && roll < 0.5) {
      if (chance(0.4)) return send('dish.eat', { id: pick(k.dishes).id, at });
      // 行囊满了就先从行囊里拿几样放回家，腾出地方再端饭（汤要两格；竹篮里装着山货时篮子拿不走，拿别的）
      for (let i = 0; i < 4 && game.ask('pack', at).room < 2; i++) {
        const items = game.ask('pack', at).items.filter(x => x.id !== 'basket');
        if (!items.length) break;
        send('pack.take', { item: pick(items).id, n: 'all', at });
      }
      const dish = pick(k.dishes);
      const id = dish.id;
      // 能随手吃的装进行囊，热菜端在手上
      const out = send(handheld(dish) ? 'dish.pack' : 'dish.carry', { id, at });
      // 端错了一份，又放回灶台（一回都还没放回过就先放回一回，不抽随机数）
      if (out.ok && (!tally['dish.store']?.ok || chance(0.2))) send('dish.store', { id, at });
      return out;
    }
    // 身上的饭多半收回灶台（路上饿了还会吃掉，收回的机会本来就少）
    if (k.carried.length && roll < 0.75)
      return send(chance(0.7) ? 'dish.store' : 'dish.eat', { id: pick(k.carried).id, at });
    return cook(at, k);
  }

  function store(at) {
    if (chance(0.5)) {
      const it = pick(game.ask('home').items);
      if (it) send('pack.put', { item: it.id, n: chance(0.3) ? 'all' : int(1, it.n), at });
    } else {
      const it = pick(game.ask('pack').items);
      // 外壳从按钮的 data-n 里拿到的是字符串
      if (it) send('pack.take', { item: it.id, n: chance(0.3) ? 'all' : String(int(1, it.n)), at });
    }
  }

  function market(shop, at) {
    send('market.visit', { shop, at });
    const wares = game.ask('market', shop, at).wares;
    // 集上有竹筒水壶、自己还没有：多半买下（行囊满了先卖掉一样腾地方），不然一年也喝不上一口水壶里的水
    const owned = [...goods(at), ...game.ask('home').items].some(x => x.id === 'flask');
    if (!owned && wares.some(x => x.item === 'flask') && chance(0.8)) {
      const extra = goods(at).filter(x => x.sell > 0 && x.n > 0);
      if (game.ask('pack', at).room < 1 && extra.length)
        send('market.sell', { shop, item: pick(extra).id, at });
      return send('market.buy', { shop, item: 'flask', at });
    }
    if (chance(0.5) && wares.length) send('market.buy', { shop, item: pick(wares).item, at });
    else {
      const it = pick(goods(at).filter(x => x.sell > 0 && x.n > 0));
      if (it) send('market.sell', { shop, item: it.id, at });
    }
  }

  const tea = at => send('tea.do', { kind: pick(Object.keys(TEA_DEEDS)), at });

  // 布摊：挑一样买（钱不够、已经有了，规则会拒绝）
  function cloth(at) {
    const ware = pick(game.ask('wardrobe', at).stall.wares);
    if (chance(0.3)) {
      const hat = pick(game.ask('gear').stall);
      if (hat) return send('hat.buy', { id: hat.id, at });
    }
    if (ware) send('wardrobe.buy', { kind: ware.kind, id: ware.id, at });
  }

  // 衣镜：多半换衣箱里有的，偶尔试一样还没有的
  function dress(at) {
    const box = game.ask('wardrobe');
    const one = kind => pick(chance(0.8) ? box[kind].filter(p => p.owned) : box[kind]).id;
    send('wardrobe.wear', { coat: one('coat'), hair: one('hair'), at });
  }

  // 路南的摊位：今天摆的摊子当柜台买卖；集日偶尔玩一把猜斤两、比大瓜（没摆、玩过了，规则会拒绝）
  function stall(t, at) {
    const id = game.ask('stalls')[t.spot];
    if (!id) return send('market.visit', { shop: 'stall.' + pick(['meat', 'veg', 'fish']), at });
    // 货郎摊：还没托盘、钱够就买一个；偶尔添只碗盘（碗架满了、钱不够，规则会拒绝）。不抽随机数
    if (id === 'peddler') {
      const rows = game.ask('ware.shop', at);
      const tray = rows.find(r => r.kind === 'tray');
      if (!tray.have && tray.coins <= game.ask('home').coins)
        return send('ware.buy', { kind: 'tray', at });
    }
    // 货郎摊的抽签、套圈：今天还能玩就玩（套圈力道乱给，有时出界让规则拒绝）
    // （钱不够开不了的不去碰，不然每回走到摊前都卡在这儿）
    const can = kind => {
      const q = game.ask('fair.game', kind, at);
      return !q.reason && (q.going || q.cost <= game.ask('home').coins);
    };
    if (id === 'peddler' && can('lot')) return send('fair.lot', { at });
    if (id === 'peddler' && can('toss'))
      return send('fair.toss', { power: chance(0.05) ? 120 : int(0, 100), at });
    if (id === 'peddler' && chance(0.2))
      return send('ware.buy', { kind: pick(['bowl', 'plate']), at });
    if (chance(0.3)) {
      // 比大瓜挑上得了秤的菜，没有才乱拿一样
      const weighable = goods(at).filter(
        x => x.carried > 0 && Object.hasOwn(FAIR_GAMES.veg.crops, kindOf(x.id)),
      );
      const crop = pick(weighable.length ? weighable : goods(at).filter(x => x.carried > 0));
      return id === 'meat'
        ? send('fair.guess', { choice: pick(['light', 'right', 'heavy', 'nope']), at })
        : send('fair.weigh', { item: crop?.id || 'pumpkin', at });
    }
    market('stall.' + id, at);
  }

  // 小屋里换摆设：有钱就托人置办一样，不然在收着的里头换（买过的、县城货、钱不够，规则会拒绝）
  function furnish(at) {
    const slots = Object.entries(game.ask('decor'));
    const [slot, d] = pick(slots);
    // 收着的挑一样没摆上的换；都摆着了就去置办
    const spare = d.styles.filter(x => x.owned && x.id !== d.on);
    const s = pick(spare.length ? spare : d.styles);
    const out = send(s.owned ? 'decor.set' : 'decor.buy', { slot, style: s.id, at });
    // 置办了一样还没换回过：先换回原来那样一回（不抽随机数）
    if (!s.owned && out.ok && !tally['decor.set']?.ok) send('decor.set', { slot, style: d.on, at });
    // 一样都还没置办成：挑最便宜、托得着人的那样，钱够就置办（不抽随机数；院里添置把钱花得快）
    if (!tally['decor.buy']?.ok) {
      const cheap = Object.entries(game.ask('decor'))
        .flatMap(([k, x]) => x.styles.map(y => ({ slot: k, ...y })))
        .filter(y => !y.owned && y.from && y.from !== 'town')
        .sort((a, b) => a.price - b.price)[0];
      if (cheap && cheap.price <= game.ask('home').coins) {
        const was = game.ask('decor')[cheap.slot].on;
        const bought = send('decor.buy', { slot: cheap.slot, style: cheap.id, at }).ok;
        if (bought && !tally['decor.set']?.ok)
          send('decor.set', { slot: cheap.slot, style: was, at });
      }
    }
    // 展陈位：有稀罕物就摆上一处空着的，摆过了再收回一回（不抽随机数）
    const show = game.ask('display');
    const empty = show.spots.find(x => !x.item);
    if (show.can.length && empty) send('display.put', { spot: empty.id, item: show.can[0].id, at });
    const full = (keepLegacyOrder ? show : game.ask('display')).spots.find(x => x.item);
    if (full && !tally['display.take']?.ok) send('display.take', { spot: full.id, at });
  }

  function useThing() {
    const things = layout(hero().map).things.filter(t => !t.to);
    if (!things.length) return;
    const t = pick(things);
    const at = standBy(t);
    if (t.act === 'outing') outing(t, at);
    else if (t.act === 'housework') housework(t, at);
    else if (t.act === 'kitchen') kitchenWork(at);
    else if (t.act === 'store') store(at);
    else if (t.act === 'market') market(t.shop, at);
    else if (t.act === 'stall') stall(t, at);
    else if (t.act === 'furnish') furnish(at);
    else if (t.act === 'tea') tea(at);
    else if (t.act === 'cloth') cloth(at);
    else if (t.act === 'wardrobe') dress(at);
    else if (t.act === 'hook') send('hook.use', { at });
    else if (t.act === 'chest') send('chest.open', { at });
    else if (t.act === 'shelf') shelf(at);
    else if (t.act === 'water') {
      // 抱着脏碗到了水缸边就洗（不抽随机数）
      const w = game.ask('table').ware;
      if (w.stack.bowl + w.stack.plate) send('dish.wash', { at });
      else send(pick(['drink', 'farm.refill']), { x: t.x, y: t.y, at });
    } else if (t.act === 'sleep') {
      // 白天上床先歇个晌（不抽随机数），歇不了就睡到天亮
      if (game.ask('nap').ok) send('nap', { mode: hero().energy < 50 ? 'dusk' : 'hour', at });
      else send('sleep', { at });
    } else send('person.place', at);
  }

  // 书架：多半坐下读一本，有时随手翻、看见闻、托老陈捎一本（钱不够、夜深了的会被拒）
  function shelf(at) {
    const s = game.ask('shelf', at);
    if (s.buy.length && chance(0.15)) return send('book.buy', { id: pick(s.buy).id, at });
    // 还没托成过：钱够买最便宜那本就托一回（不抽随机数）
    const cheap = [...s.buy].sort((a, b) => a.coins - b.coins)[0];
    if (!tally['book.buy']?.ok && cheap && cheap.coins <= game.ask('home').coins)
      return send('book.buy', { id: cheap.id, at });
    if (chance(0.2)) return send('news.look', { at });
    if (chance(0.3) || !s.books.length) return send('book.skim', { at });
    return send('book.read', { id: pick(s.books).id, at });
  }

  function farm() {
    const map = hero().map;
    const lay = layout(map);
    if (!lay.fields.length || chance(0.15)) {
      if (!lay.waters.length) return;
      const s = pick(lay.waters);
      send(pick(['drink', 'farm.refill']), { x: s.x, y: s.y, at: standBy(s) });
      return;
    }
    // 一半时候像个上心的人：挑一格有事可做的地做该做的那一步（收、种、拔草捉虫、浇水）；
    // 其余时候挑锄过的地乱做一步，偶尔挑一格新地来锄
    const plots = game.ask('farm.plots', map);
    const todo = plots.filter(p => p.ripe || !p.crop || p.weeds || p.bugs || !p.wet);
    let known = null;
    let task = null;
    if (todo.length && chance(0.5)) {
      known = pick(todo);
      if (known.ripe) task = 'farm.harvest';
      else if (!known.crop) task = 'farm.sow';
      else if (known.weeds || known.bugs) task = 'farm.care';
      else task = 'farm.water';
    } else if (plots.length && chance(0.8)) known = pick(plots);
    const spot =
      (known && lay.fields.find(f => f.x === known.x && f.y === known.y)) || pick(lay.fields);
    const at = standBy(spot);
    const seeds = goods(at).filter(x => x.kind === 'seed' && x.n > 0);
    const seed = seeds.length ? pick(seeds).id : 'seed.qingcai';
    const base = { x: spot.x, y: spot.y, at, seed };
    if (task === 'farm.care') return send(task, { ...base, kind: known.weeds ? 'weed' : 'bugs' });
    if (task) return send(task, base);
    const roll = r();
    if (roll < 0.15) send('farm.till', base);
    else if (roll < 0.35) send('farm.sow', base);
    else if (roll < 0.6) send('farm.water', base);
    else if (roll < 0.8) send('farm.harvest', base);
    else send('farm.care', { ...base, kind: pick(CARE) });
  }

  function folk() {
    const map = hero().map;
    const near = game.ask('residents').filter(p => p.visible && p.map === map);
    if (!near.length) return;
    const p = pick(near);
    const spots = layout(map).stand.filter(
      s => Math.abs(s.x - p.x) <= 1 && Math.abs(s.y - p.y) <= 1,
    );
    const at = spots.length ? { ...pick(spots), dir: pick(DIRS) } : here();
    // 约定：碰上约好的人就赴约；有时约人明天茶摊坐坐，偶尔托人带话作罢
    const date = game.ask('visits');
    if (date.active?.due && date.active.npc === p.id) return send('visit.meet', { at });
    // 约下了还没到日子，偶尔托人带话作罢（不然约定多半赴了，带话作罢一年也碰不上一回）
    if (date.active && !date.active.due && chance(0.1)) return send('visit.cancel', { at });
    if (chance(0.08)) return send('invite', { to: p.id, at });
    // 阿满：县城单子上要的身上有就交；偶尔托他捎一件县城家具（钱不够、捎满了、已经有了，规则会拒绝）
    if (p.id === 'aman') {
      const order = game.ask('town').order;
      const due =
        order &&
        goods(at).find(x => x.carried > 0 && order.need.some(n => n.item === kindOf(x.id)));
      if (due && chance(0.7)) return send('town.hand', { item: due.id, at });
      if (chance(0.05)) return send('town.ask', { item: pick(game.ask('town').offer).id, at });
    }
    // 买卖做出交情、凑够了只差天气时辰的小事，赶上了就去听（不抽随机数）
    if (game.ask('dealTale', p.id).ready) return send('tale.hear', { to: p.id, at });
    // 身上带着绸缎、还没青绸衫：交给桂嫂缝（不抽随机数）
    const sew = p.id === 'gui' && game.ask('tailor');
    if (sew && sew.has && !sew.owned && !sew.due) return send('tailor.sew', { at });
    // 乡邻今天想要的东西身上有：卖给他或者换（不要的、做够两回的，规则会拒绝）
    const wants = game.ask('neighbor.wants', p.id).items;
    const deal = pick(goods(at).filter(x => x.carried > 0 && wants.includes(kindOf(x.id))));
    if (deal && chance(0.5))
      return send(chance(0.6) ? 'neighbor.sell' : 'neighbor.swap', { to: p.id, item: deal.id, at });
    // 秋社回放要逐步沿用原来的操作，普通乱玩才在接话前帮忙。
    if (!keepLegacyOrder) {
      const favor = game.ask('favor.options', p.id).find(row => row.command === 'favor.help');
      if (favor && !favor.reason) return send('favor.help', { to: p.id, at });
    }
    // 见面聊日常；有时再问问近况、安排、天色（问过的、天黑了问安排，规则会拒绝）
    if (chance(0.6))
      return send('talk', {
        to: p.id,
        topic: chance(0.5) ? 'life' : pick(['news', 'plan', 'sky']),
        at,
      });
    const dishes = game.ask('kitchen', at).carried;
    if (dishes.length && chance(0.3)) return send('gift', { to: p.id, dish: pick(dishes).id, at });
    const it = pick(goods(at).filter(x => x.gift && x.n > 0));
    return it ? send('gift', { to: p.id, item: it.id, dish: null, at }) : undefined;
  }

  function body() {
    const at = here();
    const roll = r();
    if (roll < 0.4) {
      const it = pick(goods(at).filter(x => x.eat && x.n > 0));
      if (it) send('eat', { item: it.id, at });
      // 行囊里有彩头，偶尔摆出来、放生；多半先走到院里、水边，偶尔就地试（该被拒绝）
      const prizes = game.ask('pack', at).items.filter(x => x.id.startsWith('prize.'));
      const usable = prizes.filter(x => PRIZE_TRACES[x.id.slice(6)]?.how !== 'gift');
      const prize = pick(usable.length && chance(0.8) ? usable : prizes);
      if (prize && chance(0.3)) {
        const how = PRIZE_TRACES[prize.id.slice(6)]?.how;
        const to = how === 'keep' ? 'yard' : how === 'release' ? pick(RELEASE_MAPS) : null;
        if (to && to !== hero().map && chance(0.8)) send('travel.to', { to, at: here() });
        // 摆彩头要站进院里（进院门那一格还在院外），多半站到屋前那一块
        const inside = layout('yard').stand.filter(p => isHome(MAPS.yard, p.x, p.y));
        const spot =
          how === 'keep' && hero().map === 'yard' && chance(0.8)
            ? { ...pick(inside), dir: pick(DIRS) }
            : here();
        send('prize.use', { item: prize.id, at: spot });
      }
    } else if (roll < 0.6) send('sip', { at });
    else if (roll < 0.75) send('sky.look', { at });
    else {
      const d = pick(game.ask('kitchen', at).carried);
      if (d) send('dish.eat', { id: d.id, at });
    }
  }

  function time() {
    // 憋不住了就挑头一个解闷的法子。不抽随机数：别的稀有命令（彩头）靠的那串随机序列不跟着变；
    // 没憋着时乱挑由 rough() 的乱填去试
    const snap = game.ask('stress').snap;
    if (snap) send('stress.cope', { coping: snap.choices[0].id });
    // 挣到了称号就戴上、下回摘下（也不抽随机数）
    const board = game.ask('achievement.board');
    if (board.titles.length)
      send('achievement.wear', { id: board.worn ? null : board.titles[0].id });
    if (chance(0.25)) {
      // 白天在屋里就先上床歇个晌（不抽随机数），歇不了再睡到天亮
      const m = game.ask('clock').minute;
      const day = hero().map === 'cottage' && m >= 11 * 60 && m < 16 * 60;
      const napped = day && send('nap', { mode: 'hour', at: { x: 3, y: 7, dir: 'up' } }).ok;
      if (!napped) send('sleep', { at: here() });
    } else send('clock.advance', { minutes: pick([10, 10, 10, 30, 60, 120]) });
  }

  function wander() {
    if (hero().map === 'cottage') dress({ x: 6, y: 6, dir: 'up' });
    else send('wardrobe.wear', { coat: 'plain', hair: 'plain' });
    const p = pick(layout(hero().map).stand);
    send('person.place', { x: p.x, y: p.y, dir: pick(DIRS) });
  }

  function origin() {
    const id = pick(Object.keys(ORIGINS));
    const family = pick(ORIGINS[id].families).temper;
    const own = pick(Object.keys(TEMPERS).filter(k => TEMPERS[k].pair !== TEMPERS[family].pair));
    send('origin.settle', { origin: id, family, own });
  }

  // 乱填：随便一条命令，每个字段一半填像样的值、一半填乱七八糟的值。
  const VALID = {
    item: () => pick(Object.keys(ITEMS)),
    to: () => pick(ON_MAP),
    id: () => pick([...Object.keys(OUTDOOR), ...Object.keys(HOMEWORK), 1, 2]),
    kind: () => pick([...CARE, ...Object.keys(TEA_DEEDS), 'coat', 'hair']),
    coat: () => pick(Object.keys(COATS)),
    hair: () => pick(Object.keys(HAIR)),
    shop: () => pick(['market', 'tea']),
    method: () => pick(Object.keys(METHODS)),
    cut: () => pick(Object.keys(CUTS)),
    items: () => some(Object.keys(ITEMS), int(1, 3)),
    spices: () => ['salt'],
    origin: () => pick(Object.keys(ORIGINS)),
    family: () => pick(Object.keys(TEMPERS)),
    own: () => pick(Object.keys(TEMPERS)),
    seed: () => 'seed.qingcai',
  };
  function rough() {
    const input = {};
    for (const key of [...KEYS, ...MORE_KEYS, ...WEAR_KEYS])
      if (chance(0.35)) input[key] = chance(0.5) || !VALID[key] ? pick(JUNK) : VALID[key]();
    if (chance(0.7))
      input.at = pick([undefined, null, {}, { x: -1, y: 0 }, { x: 1e9, y: 1 }, { x: 'a' }, here()]);
    send(pick(game.commands()), input, true);
  }

  function pulseAndVisitors() {
    const map = hero().map;
    const ev = game.ask('events').active;
    if (ev && ev.map === map) {
      const ok = ev.choices.filter(c => !c.disabled);
      const pickChoice = ok.length ? pick(ok) : pick(ev.choices);
      return send('event.choose', {
        choice: pickChoice.index,
        at: { x: ev.x, y: ev.y, dir: 'down' },
      });
    }
    // 路过的外乡过客：在跟前随手挑一样（带不够、钱不够的会被拒）
    const ps = game.ask('passers').filter(p => p.map === map && !p.done);
    if (ps.length && chance(0.5)) {
      const p = pick(ps);
      const at = { x: p.x + pick([-1, 1]), y: p.y, dir: 'down' };
      const rows = game.ask('passer.options', p.id);
      if (rows.length) return send('passer.pick', { id: p.id, key: pick(rows).key, at });
    }
    const vs = game.ask('visitors').active.filter(v => v.map === map);
    if (!vs.length) return;
    // 外壳替过客报一个新位置（走动）；只在新版乱玩里教，固定回放不动。
    if (!keepLegacyOrder && lacks('visitor.place')) {
      const v0 = pick(vs);
      const free = layout(map).stand.filter(s => !vs.some(o => o.x === s.x && o.y === s.y));
      if (free.length) {
        const dest = pick(free);
        return attempt('visitor.place', {
          id: v0.id,
          map,
          x: dest.x,
          y: dest.y,
          dir: pick(DIRS),
        });
      }
    }
    const v = pick(vs);
    const spots = layout(map).stand.filter(
      s => Math.abs(s.x - v.x) <= 1 && Math.abs(s.y - v.y) <= 1,
    );
    const at = spots.length ? { ...pick(spots), dir: pick(DIRS) } : { x: v.x, y: v.y, dir: 'down' };
    if (!v.talkedToday && chance(0.6)) return send('visitor.talk', { id: v.id, at });
    if (!v.done) {
      if (v.need.kind === 'dish') {
        const k = game.ask('kitchen', at);
        const d = k.carried[0] || k.dishes[0];
        if (d) return send('visitor.fulfill', { id: v.id, dish: d.id, at });
      } else {
        return send('visitor.fulfill', { id: v.id, at });
      }
    }
    return send('visitor.talk', { id: v.id, at });
  }

  // 路边翻一翻：多半挑有动静的地方，有时随手翻一处，偶尔站得太远（该被拒绝）
  function rummage() {
    const spots = game.ask('search.spots');
    if (!spots.length) return travel();
    const fresh = spots.filter(x => !x.done);
    const cued = fresh.filter(x => x.cue);
    const s = pick(cued.length && chance(0.6) ? cued : fresh.length ? fresh : spots);
    const near = layout(hero().map).stand.filter(
      p => Math.abs(p.x - s.x) + Math.abs(p.y - s.y) === 1,
    );
    const at = near.length && chance(0.9) ? { ...pick(near), dir: pick(DIRS) } : here();
    send('search', { at, spot: { x: s.x, y: s.y } });
  }

  // 捡地上冒出来的野货：多半站到旁边或踩上去捡，偶尔隔得远（该被拒绝），偶尔捡没东西的地方
  function glean() {
    const list = game.ask('ground');
    if (!list.length) return rummage();
    const g = pick(list);
    const close = layout(hero().map).stand.filter(
      p => Math.abs(p.x - g.x) + Math.abs(p.y - g.y) <= 1,
    );
    const at = close.length && chance(0.9) ? { ...pick(close), dir: pick(DIRS) } : here();
    const spot = chance(0.95) ? g : { x: g.x + 3, y: g.y };
    send('ground.pick', { at, x: spot.x, y: spot.y });
  }

  // 集日比鱼：钓客在渡口就走过去，按眼下这一局到了哪一步做下一步；比的三竿就在渡口下
  function fairMatch() {
    const m = game.ask('match');
    if (!m || m.done) return travel();
    if (hero().map !== m.map) return send('travel.to', { to: m.map, at: here() });
    const close = layout(m.map).stand.filter(
      p => Math.abs(p.x - m.x) <= 1 && Math.abs(p.y - m.y) <= 1,
    );
    // 偶尔站得远远地喊（该被拒绝）
    const at = close.length && chance(0.9) ? { ...pick(close), dir: pick(DIRS) } : here();
    if (m.phase === 'open') return send('match.join', { at, stake: chance(0.5) });
    if (m.phase === 'fishing') {
      const spots = layout(m.map).things.filter(t => t.station === 'fish');
      return spots.length ? fishing(standBy(pick(spots))) : undefined;
    }
    if (m.phase === 'ready') return send('match.measure', { at });
    if (m.phase === 'suspect') return send('match.inspect', { at, look: chance(0.6) });
    if (m.phase === 'after')
      return send('match.after', { at, choice: pick(['again', 'tea', 'leave', 'x']) });
  }

  // 托阿满捎一件县城家具：钱够、他今天在村里，就走到他跟前（不然一年也托不上一回）
  function errand(item) {
    const a = game.ask('residents').find(p => p.id === 'aman');
    if (!a?.visible) return null;
    if (hero().map !== a.map) return send('travel.to', { to: a.map, at: here() });
    const close = layout(a.map).stand.filter(p => Math.abs(p.x - a.x) + Math.abs(p.y - a.y) === 1);
    if (!close.length) return null;
    return send('town.ask', { item: item.id, at: { ...pick(close), dir: pick(DIRS) } });
  }

  // 饭桌一圈：抱着脏碗去院里水缸边洗；端着菜、桌上有菜或脏碗，就进屋到饭桌边（放下、坐下吃、收碗）
  function supper() {
    const stack = game.ask('table').ware.stack;
    const go = map => (hero().map === map ? null : send('travel.to', { to: map, at: here() }));
    if (stack.bowl + stack.plate) {
      const vat = layout('yard').things.find(t => t.kind === 'vat');
      return go('yard') || send('dish.wash', { at: standBy(vat) });
    }
    const desk = layout('cottage').things.find(t => t.dining);
    return go('cottage') || housework(desk, standBy(desk));
  }

  // 走到货郎摊前扔一圈（力道照这一步算，不抽随机数）
  function peddlerToss() {
    if (hero().map !== 'market') return send('travel.to', { to: 'market', at: here() });
    const spot = game.ask('stalls').indexOf('peddler');
    const stall = layout('market').things.find(t => t.act === 'stall' && t.spot === spot);
    return send('fair.toss', { power: (steps * 37) % 101, at: stall ? standBy(stall) : here() });
  }

  // ── 稀罕命令的保底 ──（都不抽随机数）：一回都没做成过、眼前又做得了，就去做一回；
  // 当天被拒绝过的就不再试，免得一直守着
  const shelved = {};
  const lacks = type => !tally[type]?.ok && shelved[type] !== game.ask('clock').day;
  const attempt = (type, input) => {
    const out = send(type, input);
    if (!out.ok) shelved[type] = game.ask('clock').day;
    return out;
  };
  const spotBy = t => t && { ...t.around[0], dir: 'up' };
  const late = () => game.ask('clock').minute >= 22 * 60;
  const goTo = map =>
    hero().map === map ? null : late() ? 'late' : send('travel.to', { to: map, at: here() });
  /** 走到某人（或过客）跟前做一件事；人不在、没有能站的格就不去。 */
  function meet(p, type, input) {
    if (!p) return null;
    const moved = goTo(p.map);
    if (moved === 'late') return null;
    if (moved) return moved;
    const close = layout(p.map).stand.find(s => Math.abs(s.x - p.x) + Math.abs(s.y - p.y) === 1);
    return close ? attempt(type, { ...input, at: { ...close, dir: 'up' } }) : null;
  }
  const folkAt = id => {
    const p = game.ask('residents').find(x => x.id === id);
    return p?.visible ? p : null;
  };
  /** 走到货郎摊前做一件事。 */
  function atPeddler(act) {
    const moved = goTo('market');
    if (moved === 'late') return null;
    if (moved) return moved;
    const spot = game.ask('stalls').indexOf('peddler');
    const stall = layout('market').things.find(t => t.act === 'stall' && t.spot === spot);
    return stall ? act(spotBy(stall)) : null;
  }
  /** 身上没带、家里有：回自家拿一份装进行囊；拿得到返回动作，拿不到返回 null。 */
  function bring(id) {
    const p = game.ask('pack');
    if (p.items.some(x => x.id === id)) return null;
    if (!ITEMS[id]?.carry || !game.ask('home').items.some(x => x.id === id)) return null;
    if (p.room < 1) return null;
    if (shelved['pack.put.' + id] === game.ask('clock').day) return null;
    if (!game.ask('hero').atHome) {
      const moved = goTo('yard');
      return moved === 'late' ? null : moved;
    }
    const out = send('pack.put', { item: id, n: 1 });
    if (!out.ok) shelved['pack.put.' + id] = game.ask('clock').day;
    return out;
  }

  function fallback() {
    const now = game.ask('clock');
    const coins = game.ask('home').coins;
    // 身上有能随手吃的：就地吃一份（先装进行囊那一回做成了再吃）
    if (lacks('dish.eat') && tally['dish.pack']?.ok) {
      const bite = game.ask('kitchen', here()).carried.find(d => handheld(d));
      if (bite) return attempt('dish.eat', { id: bite.id, at: here() });
    }
    // 白天在屋里：到床边歇一个时辰（有约等着就先不歇，怕误约被拒）
    if (lacks('nap') && hero().map === 'cottage' && !game.ask('visits').active) {
      const bed = layout('cottage').things.find(t => t.act === 'sleep');
      if (bed && now.minute >= NAP.from && now.minute < NAP.to)
        return attempt('nap', { mode: 'hour', at: spotBy(bed) });
    }
    // 屋里书架边：看一眼见闻、翻两页
    if (hero().map === 'cottage') {
      const shelf = layout('cottage').things.find(t => t.act === 'shelf');
      if (shelf && lacks('news.look')) return attempt('news.look', { at: spotBy(shelf) });
      if (shelf && lacks('book.skim') && now.minute < 22 * 60 && !game.ask('visits').active)
        return attempt('book.skim', { at: spotBy(shelf) });
    }
    // 身上带着绸缎、还没托她缝过：走到桂嫂跟前去托
    if (lacks('tailor.sew')) {
      const t = game.ask('tailor');
      const out = t.has && !t.owned && !t.due && meet(folkAt('gui'), 'tailor.sew', {});
      if (out) return out;
    }
    // 买卖凑够了、赶上天气时辰：走到他跟前听
    if (lacks('tale.hear'))
      for (const to of TALE_IDS) {
        const out = game.ask('dealTale', to).ready && meet(folkAt(to), 'tale.hear', { to });
        if (out) return out;
      }
    // 县城单子上要的：身上有就走到阿满跟前交，家里有就先回去拿一份
    const town = game.ask('town');
    if (lacks('town.hand') && town.order && !town.away) {
      const wanted = x => town.order.need.some(n => n.got < n.n && n.item === kindOf(x.id));
      const due = game.ask('pack').items.find(wanted);
      const out = due && meet(folkAt('aman'), 'town.hand', { item: due.id });
      if (out) return out;
      const spare = !due && game.ask('home').items.find(x => wanted(x) && ITEMS[x.id].carry);
      const got = spare && bring(spare.id);
      if (got) return got;
    }
    // 过客要的东西：身上有就送过去，家里有就先回去拿一份；要热饭的，身上有就送
    if (lacks('visitor.fulfill'))
      for (const v of game.ask('visitors').active.filter(x => !x.done)) {
        if (v.need.kind === 'dish') {
          const k = game.ask('kitchen', here());
          const d = k.carried[0];
          const out = d && meet(v, 'visitor.fulfill', { id: v.id, dish: d.id });
          if (out) return out;
        } else {
          const has = game.ask('pack').items.some(x => x.id === v.need.item);
          const out = has ? meet(v, 'visitor.fulfill', { id: v.id }) : bring(v.need.item);
          if (out) return out;
        }
      }
    // 货郎出摊：集日先抽一支签，再添一只最便宜的家什
    if (game.ask('stalls').includes('peddler')) {
      if (lacks('fair.lot')) {
        const q = game.ask('fair.game', 'lot');
        if (!q.reason && q.cost <= coins) return atPeddler(at => attempt('fair.lot', { at }));
      }
      if (lacks('ware.buy')) {
        const out = atPeddler(at => {
          const row = game
            .ask('ware.shop', at)
            .filter(r => !r.reason && r.coins <= coins)
            .sort((a, b) => a.coins - b.coins)[0];
          return row ? attempt('ware.buy', { kind: row.kind, at }) : null;
        });
        if (out) return out;
      }
    }
    // 布摊：挑一顶买得起的
    if (lacks('hat.buy')) {
      const stall = layout('market').things.find(t => t.act === 'cloth');
      const hat = game
        .ask('gear')
        .stall.filter(x => !x.owned && x.price <= coins)
        .sort((a, b) => a.price - b.price)[0];
      if (stall && hat) {
        const moved = goTo('market');
        if (moved === 'late') return null;
        if (moved) return moved;
        return attempt('hat.buy', { id: hat.id, at: spotBy(stall) });
      }
    }
    // 行囊里有满水壶：就地喝一口（不渴会被拒，明天再试）
    if (lacks('sip') && game.ask('pack').flask?.left) return attempt('sip', { at: here() });
    // 集日菜摊摆着、家里有上得了秤的菜、身上没带：回家揣一个
    if (
      lacks('fair.weigh') &&
      isFairDay(now.day) &&
      game.ask('stalls').includes('veg') &&
      now.minute < 17 * 60
    ) {
      const scale = x => Object.hasOwn(FAIR_GAMES.veg.crops, kindOf(x.id));
      const carry = game.ask('pack');
      const has = carry.items.some(scale);
      const crop = !has && game.ask('home').items.find(x => scale(x) && ITEMS[x.id].carry);
      // 彩头要占一格：行囊满了先回家放下一样用不着的（瓜、绸缎、水壶、彩头不放）
      if ((has || crop) && carry.room < 1) {
        const spare = carry.items.find(
          x =>
            !scale(x) &&
            !x.id.startsWith('prize.') &&
            !x.id.startsWith('seed.') &&
            !['silk', 'flask', 'basket'].includes(x.id),
        );
        const key = spare && 'pack.take.' + spare.id;
        if (spare && shelved[key] !== now.day) {
          if (!game.ask('hero').atHome) {
            const moved = goTo('yard');
            if (moved && moved !== 'late') return moved;
          } else {
            const out = send('pack.take', { item: spare.id, n: 'all' });
            if (!out.ok) shelved[key] = now.day;
            return out;
          }
        }
      }
      if (crop) {
        const got = bring(crop.id);
        if (got) return got;
      }
      if (has && carry.room > 0) {
        const moved = goTo('market');
        if (moved) return moved;
        const spot = game.ask('stalls').indexOf('veg');
        const stall = layout('market').things.find(t => t.act === 'stall' && t.spot === spot);
        if (stall) {
          const at = spotBy(stall);
          if (game.ask('fair.game', 'veg').reason) {
            const out = send('market.visit', { shop: 'stall.veg', at });
            if (!out.ok || game.ask('fair.game', 'veg').reason) shelved['fair.weigh'] = now.day;
            return out;
          }
          return attempt('fair.weigh', { item: carry.items.find(scale).id, at });
        }
      }
    }
    return null;
  }

  // 集日菜摊比大瓜：身上带着上得了秤的菜就走到摊子跟前比一把（不然一年也碰不上几回）
  function fairWeigh(crop) {
    if (hero().map !== 'market') return send('travel.to', { to: 'market', at: here() });
    const at = id => {
      const spot = game.ask('stalls').indexOf(id);
      const stall = layout('market').things.find(t => t.act === 'stall' && t.spot === spot);
      return stall ? standBy(stall) : here();
    };
    if (keepLegacyOrder && crop && !tally['fair.weigh']?.ok) {
      if (game.ask('fair.game', 'veg').reason)
        return send('market.visit', { shop: 'stall.veg', at: at('veg') });
      return send('fair.weigh', { item: crop.id, at: at('veg') });
    }
    // 肉摊也摆着就顺手猜一把斤两
    if (!game.ask('fair.game', 'meat').reason && (!crop || chance(0.5)))
      return send('fair.guess', { choice: pick(['light', 'right', 'heavy']), at: at('meat') });
    return send('fair.weigh', { item: crop?.id || 'pumpkin', at: at('veg') });
  }

  // 院里的事：门口有闻香来的人就端菜，钓客上门就答他，不然随手修一处（材料不够、站错地方的会被拒）
  function yard() {
    const at = here();
    const gate = game
      .ask('residents')
      .filter(p => p.map === hero().map && p.doing.includes('香味'));
    if (gate.length) {
      const p = pick(gate);
      const how = pick(['share', 'sell', 'one', 'keep', 'x']);
      return send('aroma.serve', { how, to: p.id, at: { x: p.x + 1, y: p.y - 1, dir: 'down' } });
    }
    const v = game.ask('match.visit');
    if (v && !v.done) {
      if (hero().map !== v.map) return send('travel.to', { to: v.map, at });
      const rows = game.ask('match.visit.options');
      const choice = rows.length ? pick(rows).input.choice : 'x';
      return send('match.visit', { at: { x: v.x, y: v.y - 1, dir: 'down' }, choice });
    }
    // 添置得在自家院里：多半先走回去
    if (hero().map !== 'yard' && chance(0.8)) return send('travel.to', { to: 'yard', at });
    // 多半挑一样还没添的（新档院里是空的，不添就劈不了柴、晒不了被子）
    // 站进篱笆里（院门进来那条石板路上）再动手
    const inside = chance(0.9) ? { x: 8, y: 12, dir: 'up' } : at;
    const rows = game.ask('yard.fix', inside);
    const open = rows.filter(r => !r.fixed);
    send('yard.fix', {
      id: pick(open.length && chance(0.8) ? open : rows).id,
      help: chance(0.3),
      at: inside,
    });
  }

  // 眼前的事：村里有人问认不认那个性情就答；挂着的局面去找演的那位，挑一个选项（偶尔乱挑，被拒也好）
  function scene() {
    if (game.ask('leaning').offer)
      return send('leaning.answer', { take: chance(0.6) ? true : pick([false, 'x']) });
    const live = game.ask('scenes').filter(e => e.now);
    if (!live.length) return;
    const e = pick(live);
    const p = game.ask('residents').find(x => x.id === e.a);
    if (!p?.visible) return;
    if (hero().map !== p.map) return send('travel.to', { to: p.map, at: here() });
    const rows = game.ask('scene.options', e.a, here());
    const choice = rows.length && chance(0.9) ? pick(rows).input : null;
    const input = { id: e.id, pick: choice?.pick || 'x', at: here() };
    return send('scene.choose', choice?.a ? { ...input, a: choice.a } : input);
  }

  // 钱和人情：门口有人开口就答，不然找个在同一张图上的村民借、还、讨、接济，或说件听来的事
  function money() {
    const ask = game.ask('debts').ask;
    const people = game.ask('residents').filter(p => p.visible && p.map === hero().map);
    const to =
      ask && people.some(p => p.id === ask.who) ? ask.who : people.length ? pick(people).id : null;
    if (!to) {
      const any = game.ask('residents').filter(p => p.visible && p.map);
      return any.length ? send('travel.to', { to: pick(any).map, at: here() }) : undefined;
    }
    if (chance(0.25)) return send('gossip.tell', { to: chance(0.9) ? to : 'x' });
    const rows = game.ask('debts.options', to);
    if (!rows.length || chance(0.05)) return send('debt.do', { kind: 'x', to });
    return send('debt.do', pick(rows).input);
  }

  const PLANS = [
    [4, travel],
    [3, rummage],
    [2, glean],
    [14, useThing],
    [8, farm],
    [3, folk],
    [3, body],
    [4, time],
    [1, wander],
    [3, pulseAndVisitors],
    [1, fairMatch],
    [1, yard],
    [1, scene],
    [1, money],
  ];
  const total = PLANS.reduce((sum, [w]) => sum + w, 0);
  let steps = 0;

  // 有约的那天午前：多半去茶摊赴约
  function date() {
    const a = game.ask('visits').active;
    if (hero().map !== 'tea') return send('travel.to', { to: 'tea', at: here() });
    const p = game.ask('residents').find(x => x.id === a.npc);
    return send('visit.meet', { at: { x: p.x, y: p.y + 1, dir: 'up' } });
  }

  function helpWithRice() {
    const h = hero();
    if (h.map !== 'yard') return send('travel.to', { to: 'yard', at: here() });
    const x = 29;
    const target = { x, y: PADDY.north };
    const at = { x, y: PADDY.north - 1, dir: 'down' };
    const q = game.ask('paddy', at, target);
    if (!tally['paddy.reap']?.ok && !q.reapWhy) return send('paddy.reap', { ...target, at });
    const byBucket = { x: PADDY.bucket.x + 1, y: PADDY.bucket.y, dir: 'left' };
    if (!tally['paddy.thresh']?.ok && !game.ask('paddy', byBucket).threshWhy)
      return send('paddy.thresh', { at: byBucket });
    const byMortar = { x: PADDY.mortar.x + 1, y: PADDY.mortar.y, dir: 'left' };
    const option = game.ask('paddy', byMortar).pound.find(o => !o.reason);
    if (!tally['paddy.pound']?.ok && option)
      return send('paddy.pound', { at: byMortar, item: option.item });
    return null;
  }

  function step() {
    const result = act();
    if (steps % 100 === 0) checkInvariants();
    return result;
  }

  function act() {
    if (steps++ === 0 && chance(0.8)) return origin();
    const clock = game.ask('clock');
    // 每个明日档案最多试一回；故意给过长的来历后，下个槽有机会写合法样例。
    const slot = game.save().state.world.visitors.slots.find(s => !s.ai && s.day === clock.day + 1);
    if (slot && lacks('visitor.describe')) {
      return attempt('visitor.describe', {
        slot: slot.id,
        about: (steps + clock.day) % 3 === 0 ? '雨'.repeat(25) : '顺路来歇脚。',
      });
    }
    if (tryPaddyGate && clock.season === 1 && !tally['paddy.gate']?.ok && hero().map === 'yard') {
      const at = { x: PADDY.gate.x - 1, y: PADDY.gate.y, dir: 'right' };
      const q = game.ask('paddy', at);
      if (!q.gateWhy && hero().energy > 5) return send('paddy.gate', { to: q.shiGate, at });
    }
    if (game.ask('almanac').today?.id === 'qiushe') {
      if (clock.minute === 360 && game.revision() === clock.day && game.ask('growth').origin)
        return send('origin.harvest');
      const at = TEA_FEAST_SEATS[0];
      const feast = game.ask('banquet', at);
      const dish = game.ask('table').hands[0];
      if (feast.open && !feast.result && (dish || !tally['feast.sit']?.ok)) {
        if (hero().map !== feast.place) return send('travel.to', { to: feast.place, at: here() });
        if (dish && feast.canPut) return send('feast.put', { id: dish.id, at });
        if (feast.canSit) {
          if (!tryFeastPicks) return send('feast.sit', { at });
          const dishes = feast.dishes.filter(d => d.left && d.by !== hero().id);
          const picks = dishes.slice(0, 2).map(d => d.id);
          const to = feast.seats[0]?.id;
          const share = dishes.find(d => d.left > Number(picks.includes(d.id)));
          const give = to && share ? { to, id: share.id } : null;
          const chosen = picks.length ? { picks } : {};
          return send('feast.sit', { at, ...chosen, ...(give ? { give } : {}) });
        }
      }
    }
    if (
      clock.season === 2 &&
      clock.dayOfSeason >= 8 &&
      clock.dayOfSeason <= 10 &&
      !tally['paddy.pound']?.ok &&
      hero().energy > 26 &&
      game.ask('pack').room >= 2
    ) {
      const rice = helpWithRice();
      if (rice) return rice;
    }
    // 先在院里试捞，再去找老周；教学竿也会按时提竿或由他示范。
    if (!keepLegacyOrder && clock.minute < 720) {
      const f = game.ask('fishing');
      if (f.lesson) {
        const at = here();
        if (!f.bout) return send('fish.cast', { at });
        if (f.bout.phase === 'fight') return send('fish.land', { at, log: [[0, 1]] });
        return send('fish.hook', { at, t: f.bout.float.events.find(e => e.kind === 'bite').at });
      }
      if (f.canLearn && clock.day < 9) {
        if (lacks('fish.scoop') && hero().map === 'yard') {
          const spot = layout('yard').things.find(t => t.station === 'fish');
          if (spot) return send('fish.scoop', { at: standBy(spot) });
        }
        const z = folkAt('zhou');
        if (z?.place === 'river') return meet(z, 'fish.lesson', { pick: 'learn' });
        if (z?.place === 'yard' && game.ask('scenes').some(e => e.id === 'door.fishing' && e.now))
          return meet(z, 'scene.choose', { id: 'door.fishing', pick: 'learn' });
      }
    }
    if (game.ask('visits').active?.due && chance(0.5)) return date();
    // 比到一半的那一局多半接着比完（钓客申时就走，拖久了就作罢）
    const match = game.ask('match');
    const phase = match?.phase;
    // 可验鱼的机会过夜就没了：真到了这一步，优先赶到钓客跟前，不再碰运气。
    if (!keepLegacyOrder && phase === 'suspect' && lacks('match.inspect')) {
      const out = meet(match, 'match.inspect', { look: true });
      if (out) return out;
    }
    if (['fishing', 'ready', 'suspect', 'after'].includes(phase) && chance(0.5)) return fairMatch();
    // 集日渡口立着木牌：偶尔过去接一局（不然一年也比不上几回，验鱼那一步碰不上）
    if (phase === 'open' && chance(0.05)) return fairMatch();
    // 钓客上门、院门口有闻香来的人：多半先去应一声（午时、两个钟头就散）
    const v = game.ask('match.visit');
    const gate = game.ask('residents').some(p => p.doing.includes('香味'));
    if (((v && !v.done) || gate) && chance(0.5)) return yard();
    // 有人问认不认性情、眼前挂着局面：有时先去应（局面一挂好几天，太勤了别的事就做不成）
    if ((game.ask('leaning').offer || game.ask('scenes').some(e => e.now)) && chance(0.1))
      return scene();
    // 彩头还没摆成过：人在院里、身上有能摆的，站到屋前头一格摆一回（不抽随机数）
    const keep = game
      .ask('pack')
      .items.find(x => x.id.startsWith('prize.') && PRIZE_TRACES[x.id.slice(6)]?.how === 'keep');
    if (keep && !tally['prize.use']?.ok && hero().map === 'yard') {
      const inside = layout('yard').stand.find(p => isHome(MAPS.yard, p.x, p.y));
      if (inside) return send('prize.use', { item: keep.id, at: { ...inside, dir: 'up' } });
    }
    // 秋社选菜回放沿用原来的行动次序，保留它锁定的跨日存档。
    const scale = x => Object.hasOwn(FAIR_GAMES.veg.crops, kindOf(x.id));
    const pack = game.ask('pack');
    const carried = pack.items.find(scale);
    if (keepLegacyOrder && isFairDay(game.ask('clock').day) && !carried && pack.room > 0) {
      const crop = game.ask('home').items.find(scale);
      if (crop && hero().atHome) return send('pack.put', { item: crop.id, n: 1 });
    }
    const veg = carried && pack.room > 0 && !game.ask('fair.game', 'veg').reason;
    if ((veg || !game.ask('fair.game', 'meat').reason) && chance(0.3)) return fairWeigh(carried);
    const rare = !keepLegacyOrder && fallback();
    if (rare) return rare;
    // 灶台上有能随手吃的、还一回都没装进过行囊：在院里就走到灶前装（不抽随机数）
    if (!tally['dish.pack']?.ok && hero().map === 'yard') {
      const stove = layout('yard').things.find(t => t.act === 'kitchen');
      const snack = stove && game.ask('kitchen', standBy(stove)).dishes.find(d => handheld(d));
      // 带汤的菜占两格；腾不出地方就继续做别的，别一直守在灶台前。
      if (snack && pack.room >= dishSize(snack)) return kitchenWork(standBy(stove));
    }
    // 灶上有拨了几份的一锅、还一回都没连锅端成过、手上空着：在院里就走到灶前端（不抽随机数；
    // 抱着脏碗端不起，不去，免得一直守在灶前）
    if (!tally['pot.carry']?.ok && hero().map === 'yard' && handsFree()) {
      const stove = layout('yard').things.find(t => t.act === 'kitchen');
      const near = stove && { ...stove.around[0], dir: 'up' };
      if (near && game.ask('kitchen', near).dishes.some(d => d.pot && !handheld(d)))
        return kitchenWork(near);
    }
    // 集日货郎出摊、还没套成过圈：去摊前扔一圈（不抽随机数）
    if (!tally['fair.toss']?.ok && game.ask('stalls').includes('peddler')) {
      const q = game.ask('fair.game', 'toss');
      if (!q.reason && q.cost <= game.ask('home').coins) return peddlerToss();
    }
    if (
      keepLegacyOrder &&
      carried &&
      pack.room > 0 &&
      !tally['fair.weigh']?.ok &&
      isFairDay(game.ask('clock').day) &&
      game.ask('stalls').includes('veg')
    )
      return fairWeigh(carried);
    const town = game.ask('town');
    const coins = game.ask('home').coins;
    const want = !town.away && town.room > 0 && town.offer.find(o => !o.had && o.coins <= coins);
    if (want && chance(0.03)) return errand(want);
    // 手上端着菜、桌上摆着菜或脏碗、抱着脏碗：多半先把这一顿收拾完（不然碗盘都卡在半路）
    const tb = game.ask('table');
    const busy = tb.hands.length + tb.dishes.length + sum(tb.ware.dirty) + sum(tb.ware.stack);
    if (busy && chance(0.4)) return supper();
    if (hostile && chance(hostile)) return rough();
    if (chance(0.002)) return origin(); // 选过以后再选，应该被拒绝
    let roll = r() * total;
    return PLANS.find(([w]) => (roll -= w) < 0)[1]();
  }

  function checkInvariants() {
    const check = (what, value) => {
      if (!Number.isFinite(value) || value < 0)
        errors.push({
          type: 'invariant',
          command: `step ${steps}`,
          message: `${what} 异常：${value}`,
          stack: '',
        });
    };
    const home = game.ask('home');
    check('铜钱', home.coins);
    check('体力', hero().energy);
    for (const x of game.ask('pack').items) check(`背包(${x.id})`, x.n);
    const shops = [
      'market',
      'tea',
      ...game
        .ask('stalls')
        .filter(Boolean)
        .map(id => 'stall.' + id),
    ];
    for (const shop of shops)
      for (const w of game.ask('market', shop).wares) check(`集市(${shop}:${w.item})`, w.price);
  }

  return {
    game,
    tally,
    errors,
    log,
    step,
    run(n) {
      for (let i = 0; i < n; i++) step();
      return this;
    },
    stats: () => ({ hostileErrors, unchangedOnRefusal }),
  };
}

/** 外壳会问的每个查询，各用外壳会带的参数问一遍。返回答不上来的那些。 */
export function askEverything(game) {
  const h = game.ask('hero');
  const at = { x: h.x, y: h.y, dir: h.dir };
  const plot = game.ask('farm.plots', h.map)[0] || { x: at.x, y: at.y };
  const args = {
    'action.cost': [['hoe'], ['seed'], ['can'], ['hand']],
    'cook.preview': [[{ items: ['rice'], spices: [], method: 'stew', cut: null }], [{}]],
    'drink.why': [[at.x, at.y, at]],
    'favor.options': [...ON_MAP.map(id => [id]), ['nowhere'], []],
    'farm.detail': [[plot.x, plot.y]],
    'farm.plots': Object.keys(MAPS).map(m => [m]),
    'farm.why': ['hoe', 'seed', 'can', 'hand', 'refill'].map(t => [t, plot.x, plot.y, at]),
    paddy: [[at, { x: 29, y: 19 }], []],
    banquet: [[at], []],
    goods: [[at], []],
    hero: [[at], []],
    homestead: [['coop'], ['workbench', at]],
    kitchen: [[at], []],
    ledger: [[0], []],
    market: [
      ['market', at],
      ['tea', at],
    ],
    notes: [[game.ask('clock').day], []],
    outings: [
      ['forage', at],
      ['wood', at],
    ],
    fishing: [[at], []],
    'fish.fight': [
      [[[0, 1]], 500],
      [[], 0],
      ['乱', -1],
    ],
    'fish.mood': [['river'], ['nowhere']],
    search: [[]],
    'search.spots': [...Object.keys(MAPS).map(m => [m]), ['nowhere'], []],
    'search.why': [[{ x: at.x, y: at.y }, at], [{}], []],
    ground: [...Object.keys(MAPS).map(m => [m]), ['nowhere'], []],
    pack: [[at], []],
  };
  const failures = [];
  for (const name of game.queries())
    for (const list of args[name] || [[]]) {
      try {
        JSON.stringify(game.ask(name, ...list));
      } catch (error) {
        failures.push(`${name}(${JSON.stringify(list)}): ${error.message}`);
      }
    }
  return failures;
}
