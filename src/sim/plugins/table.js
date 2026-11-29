// 手上端着的菜、屋里饭桌上摆着的菜、碗架上的碗盘（东西和话在 content/table.js）。热菜从灶台端起
// （cooking 插件的 dish.carry），端着走到窗下饭桌放下，坐下按整桌吃（cooking 插件的 table.eat）。
// 端着能出门送人、端给过客。存档记每人手上端着哪几样、每户桌上摆着哪几样（整份饭菜，和灶台上的一样
// 校验），还有每户有几只碗盘、几只脏着搁在桌上、几只脏的抱在手上。干净的不记，照这几样算出来。
//   dish.set   {at}      手上的放到桌上 → dish.set {who, id, n, line}
//   dish.lift  {id, at}  桌上的端回手上 → dish.lifted {who, id}
//   dish.clear {at}      桌上的脏碗一次全抱走 → dish.cleared {who, bowl, plate, line}
//   dish.wash  {at}      在院里水缸边把抱着的脏碗洗了，自己回到碗架 → dish.washed {who, n, line}
//   ware.buy   {kind, at} 货郎摊上加买一只海碗、浅盘，或者一个托盘 → ware.bought {who, kind, coins, line}
//   早上起来，手上、桌上放过两天的菜馊掉倒了，碗盘脏着 → dish.spoiled {who, names, line}
//   查询 table(at) → {hands, dishes, seats, here, ware}：手上的、桌上的、桌上能摆几样、
//        是不是站在饭桌边、碗盘 {own, clean, dirty, stack}
//   服务 table.hands(w, 人)、table.dishes(w)、table.hold(w, 人, 菜)、table.drop(w, 人, 菜id) → 菜或 null、
//        table.clear(w) → 桌上的全部吃掉（碗盘脏着留在桌上）、table.at(w, 位置?) → 是不是站在饭桌边、
//        table.clean(w, 碗盘) → 碗架上还有几只干净的、table.addSet(w) → 添上县城捎来的碗盘套、
//        table.hasSet(w) → 碗盘套捎过没有
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import { MAPS } from '../../content/maps/index.js';
import { CALENDAR } from '../../content/calendar.js';
import { fill } from '../../content/text.js';
import {
  TABLE,
  TABLE_LINES,
  WARE,
  WARE_SHOP,
  STALE,
  wareOf,
  potOf,
  slotOf,
} from '../../content/table.js';
import { validDish } from '../dish.js';
import { near } from './people.js';

const KINDS = Object.keys(WARE.start);
const none = () => Object.fromEntries(KINDS.map(k => [k, 0]));
const validWare = c => is.obj(c) && KINDS.every(k => is.int(c[k], 0, 20));
const sum = c => KINDS.reduce((n, k) => n + c[k], 0);

export const table = {
  id: 'sim.table',
  provides: ['table'],
  requires: ['schema', 'commands', 'queries', 'reactions', 'people', 'store', 'weather', 'shops'],
  writes: ['hands', 'tables', 'wares'],
  install(ctx) {
    const { schema, commands, queries, reactions, people, store, weather, shops } = ctx.services;
    schema.slice('hands', {
      initial: (env, w) => Object.fromEntries(Object.keys(w.packs).map(id => [id, []])),
      validate: (all, w) =>
        (is.keyedBy(all, Object.keys(w.packs)) &&
          Object.values(all).every(l => is.arr(l, TABLE.tray * 4) && l.every(validDish))) ||
        'hands',
    });
    schema.slice('tables', {
      initial: (env, w) => Object.fromEntries(Object.keys(w.households).map(id => [id, []])),
      validate: (all, w) =>
        (is.keyedBy(all, Object.keys(w.households)) &&
          Object.values(all).every(l => is.arr(l, TABLE.seats) && l.every(validDish))) ||
        'tables',
    });
    // own 有几只、dirty 脏着搁在桌上的、stack 脏着抱在手上的；tray 有没有托盘、set 县城碗盘套（0 没托过、1 托了还没到、2 到了）
    schema.slice('wares', {
      initial: (env, w) =>
        Object.fromEntries(
          Object.keys(w.households).map(id => [
            id,
            { own: { ...WARE.start }, dirty: none(), stack: none(), tray: false, set: 0 },
          ]),
        ),
      validate: (all, w) =>
        (is.keyedBy(all, Object.keys(w.households)) &&
          Object.values(all).every(
            r =>
              validWare(r.own) &&
              validWare(r.dirty) &&
              validWare(r.stack) &&
              typeof r.tray === 'boolean' &&
              is.int(r.set, 0, 2),
          )) ||
        'wares',
    });
    const mine = w => w.tables[store.id(w)];
    const rack = w => w.wares[store.id(w)];
    /** 碗架上还有几只干净的：有的减去脏的、端着的、桌上盛着菜的。 */
    const clean = (w, kind) => {
      const r = rack(w);
      // 连锅的还在锅里，没盛进碗盘
      const busy = [...Object.values(w.hands).flat(), ...mine(w)].filter(
        d => !d.whole && wareOf(d) === kind,
      ).length;
      return Math.max(0, r.own[kind] - r.dirty[kind] - r.stack[kind] - busy);
    };
    /** 碗盘一共占了几只名额：有的（干净、盛着、脏着、抱着都算）加上托了还没到的碗盘套。 */
    const counted = w => sum(rack(w).own) + (rack(w).set === 1 ? sum(WARE_SHOP.set) : 0);
    const holding = (w, id) => w.hands[id].length > 0 || sum(rack(w).stack) > 0;
    /** 手上一次能端几样：有托盘多端几样。 */
    const slots = list => new Set(list.map(slotOf)).size;
    const most = w => (rack(w).tray ? TABLE.tray : TABLE.hands);
    const handsFull = w => (rack(w).tray ? TABLE_LINES.tray : TABLE_LINES.hands);
    /** 站在自家屋里饭桌跟前没有（at 给了就先照它看）。 */
    const atTable = (w, at = null) => {
      const p = at ? { ...people.me(w), ...at } : people.me(w);
      if (!people.atHome(w, people.who(w), at)) return false;
      return MAPS[p.map].objects.some(([, x, y, o]) => o?.dining && near(p, { x, y }));
    };
    const atVat = w => {
      const p = people.me(w);
      return (
        people.atHome(w) &&
        MAPS[p.map].objects.some(([k, x, y]) => k === 'vat' && near(p, { x, y }))
      );
    };
    const hold = ctx.own((w, id, dish) => {
      if (sum(rack(w).stack)) refuse(TABLE_LINES.stack);
      if (slots(w.hands[id]) >= most(w)) refuse(handsFull(w));
      const kind = wareOf(dish);
      if (kind && clean(w, kind) < 1) refuse(TABLE_LINES.noWare[kind]);
      w.hands[id].push(dish);
    });
    /** 灶上一锅剩的几份连锅端起：只占一个手位，不占碗盘。 */
    const holdPot = ctx.own((w, id, dishes) => {
      if (sum(rack(w).stack)) refuse(TABLE_LINES.stack);
      if (slots(w.hands[id]) >= most(w)) refuse(handsFull(w));
      for (const d of dishes) w.hands[id].push({ ...d, whole: true });
    });
    /** 手上这一锅全拿下来（放回灶台），去掉连锅的记号。 */
    const dropPot = ctx.own((w, id, pot) => {
      const list = w.hands[id];
      const out = list.filter(d => d.whole && potOf(d) === pot);
      w.hands[id] = list.filter(d => !(d.whole && potOf(d) === pot));
      return out.map(({ whole, ...d }) => d);
    });
    const drop = ctx.own((w, id, dishId) => {
      const list = w.hands[id];
      const i = list.findIndex(d => d.id === dishId);
      return i < 0 ? null : list.splice(i, 1)[0];
    });
    const lift = ctx.own((w, dishId) => {
      const list = mine(w);
      const i = list.findIndex(d => d.id === dishId);
      return i < 0 ? null : list.splice(i, 1)[0];
    });
    /** 吃了一样，它的碗盘脏着留在桌上。 */
    const soil = (w, dish) => {
      const kind = wareOf(dish);
      if (kind) rack(w).dirty[kind]++;
    };
    const clear = ctx.own(w => {
      const eaten = mine(w).splice(0);
      for (const d of eaten) soil(w, d);
      return eaten;
    });

    commands.register('dish.set', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!atTable(w)) refuse(TABLE_LINES.where);
      const id = people.who(w);
      const dish = w.hands[id][0];
      if (!dish) refuse(TABLE_LINES.nothing);
      const list = mine(w);
      const dirty = sum(rack(w).dirty);
      if (list.length + dirty >= TABLE.seats)
        refuse(dirty ? TABLE_LINES.dirty[list.length ? 1 : 0] : TABLE_LINES.full);
      // 托盘上端着几样，桌上摆得下几样就一起放下；连锅的一锅照份数占桌位，摆不下整锅就不摆
      const ids = [];
      while (w.hands[id].length) {
        const key = slotOf(w.hands[id][0]);
        const group = w.hands[id].filter(d => slotOf(d) === key);
        if (list.length + dirty + group.length > TABLE.seats) break;
        w.hands[id] = w.hands[id].filter(d => slotOf(d) !== key);
        list.push(...group);
        ids.push(...group.map(d => d.id));
      }
      if (!ids.length) refuse(TABLE_LINES.potFull);
      const line = TABLE_LINES.set[Math.min(2, list.length - 1)];
      fact('dish.set', { who: id, id: dish.id, ids, n: list.length, line });
    });
    commands.register('dish.lift', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!atTable(w)) refuse(TABLE_LINES.where);
      const id = people.who(w);
      if (sum(rack(w).stack)) refuse(TABLE_LINES.stack);
      if (slots(w.hands[id]) >= most(w)) refuse(handsFull(w));
      const dish = lift(w, input.id);
      if (!dish) refuse('桌上没有这一样');
      // 连锅摆着的，整锅一起端回手上
      const rest = dish.whole ? mine(w).filter(d => d.whole && potOf(d) === potOf(dish)) : [];
      if (rest.length) w.tables[store.id(w)] = mine(w).filter(d => !rest.includes(d));
      w.hands[id].push(dish, ...rest);
      fact('dish.lifted', { who: id, id: dish.id });
    });
    commands.register('dish.clear', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!atTable(w)) refuse(TABLE_LINES.where);
      const id = people.who(w);
      const r = rack(w);
      if (!sum(r.dirty)) refuse(TABLE_LINES.noDirty);
      if (holding(w, id)) refuse(TABLE_LINES.hands);
      r.stack = r.dirty;
      r.dirty = none();
      fact('dish.cleared', { who: id, ...r.stack, line: TABLE_LINES.cleared });
    });
    commands.register('dish.wash', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!atVat(w)) refuse('到院里水缸边才好洗碗');
      const id = people.who(w);
      const r = rack(w);
      const n = sum(r.stack);
      if (!n) refuse(TABLE_LINES.noStack);
      r.stack = none();
      const L = TABLE_LINES.wash;
      const line =
        w.clock.minute >= CALENDAR.dark ? L.night : weather.has(w, 'wet') ? L.rain : L.sun;
      fact('dish.washed', { who: id, n, line });
    });
    commands.register('ware.buy', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      const kind = input.kind;
      if (!Object.hasOwn(WARE_SHOP.prices, kind)) refuse('货郎摊上没有这一样');
      if (!shops.near(w, WARE_SHOP.shop)) refuse('走到货郎摊跟前再挑');
      const r = rack(w);
      if (kind === 'tray' && r.tray) refuse(TABLE_LINES.hadTray);
      if (kind !== 'tray' && counted(w) >= WARE_SHOP.most) refuse(TABLE_LINES.enough);
      const coins = WARE_SHOP.prices[kind];
      store.pay(w, coins, '买' + WARE_SHOP.names[kind]);
      if (kind === 'tray') r.tray = true;
      else r.own[kind]++;
      fact('ware.bought', { who: people.who(w), kind, coins, line: TABLE_LINES.bought[kind] });
    });
    // 剩菜照出锅那天算：手上、桌上放过两天的倒掉，碗盘脏着（灶上锅里的由 cooking 插件管）
    reactions.on(
      'day.started',
      (s, e, emit) => {
        const w = s.world;
        const stale = d => w.clock.day - d.day >= STALE.spoiled;
        const names = [];
        for (const list of [...Object.values(w.hands), mine(w)])
          for (let i = list.length - 1; i >= 0; i--)
            if (stale(list[i])) {
              const [d] = list.splice(i, 1);
              soil(w, d);
              names.unshift(d.name);
            }
        if (names.length)
          emit('dish.spoiled', {
            who: people.who(w),
            names,
            line: fill(TABLE_LINES.spoiled, { name: names.join('、') }),
          });
      },
      { priority: 30 },
    );
    queries.define('table', (w, at = null) => ({
      hands: w.hands[people.who(w)],
      dishes: mine(w),
      seats: TABLE.seats,
      most: most(w),
      here: atTable(w, at),
      ware: {
        own: { ...rack(w).own },
        clean: Object.fromEntries(KINDS.map(k => [k, clean(w, k)])),
        dirty: { ...rack(w).dirty },
        stack: { ...rack(w).stack },
        tray: rack(w).tray,
        set: rack(w).set,
      },
    }));
    // 货郎摊上的家什：几文、能不能买（不能的给为什么）
    queries.define('ware.shop', (w, at = null) => {
      const r = rack(w);
      const here = shops.near(w, WARE_SHOP.shop, at);
      const full = counted(w) >= WARE_SHOP.most;
      return Object.entries(WARE_SHOP.prices).map(([kind, coins]) => ({
        kind,
        name: WARE_SHOP.names[kind],
        coins,
        have: kind === 'tray' ? (r.tray ? 1 : 0) : r.own[kind],
        reason: !here
          ? '走到货郎摊跟前再挑'
          : kind === 'tray'
            ? r.tray
              ? TABLE_LINES.hadTray
              : ''
            : full
              ? TABLE_LINES.enough
              : '',
      }));
    });
    ctx.provide(
      'table',
      Object.freeze({
        hands: (w, id) => w.hands[id] || [],
        dishes: w => mine(w),
        hold,
        holdPot,
        dropPot,
        drop,
        lift,
        clear,
        at: atTable,
        clean,
        hasSet: w => rack(w).set > 0,
        /** 托阿满捎碗盘套：先占下四只名额；占不下给拒绝的话，占得下给 ''。 */
        setRoom: w => (counted(w) + sum(WARE_SHOP.set) > WARE_SHOP.most ? TABLE_LINES.noRoom : ''),
        orderSet: ctx.own(w => {
          if (rack(w).set === 0) rack(w).set = 1;
        }),
        addSet: ctx.own(w => {
          const r = rack(w);
          if (r.set === 2) return;
          r.set = 2;
          for (const k of KINDS) r.own[k] += WARE_SHOP.set[k];
        }),
      }),
    );
  },
};
