// 门边挂钩和床头旧木箱（G-40 三、四）。话和名单在 content/gear.js。
// 挂钩：
//   hook.use {at}          挂钩跟前点一下：身上披着、戴着的挂回去；空着手就按今天的天顺手取下
//                          （下雨取蓑衣和斗笠，大晴天取草帽）。蓑衣罩在这身外头，挂回去换回原来那件
//                          → hook.used {who, took: [...], hung: [...], line}
//   hat.buy {id, at}       集上布摊买斗笠、草帽                                     → hat.bought {id, line}
//   出院门（从院子走到别的图）时下着雨、挂钩上还挂着蓑衣或斗笠：飘一句，一天一回     → gear.nudged {line}
//   计算管道 'body.dry'：戴着斗笠，小雨、雪不算淋雨（蓑衣那一份在 sim/plugins/attire.js）
//   计算管道 'person.look'：头上戴着的帽子写进外观第五段，画面照着画（排在衣箱那一节后面）
//   查询 gear → {hook, hats, on, here}；hook 是挂钩上剩的：empty 空着、coat 蓑衣、full 蓑衣加斗笠、
//               coatStraw 蓑衣配草帽、douli 只挂斗笠、straw 只挂草帽（两顶都在、没蓑衣时画斗笠那张）
// 木箱：
//   chest.open {at}        床尾木箱跟前打开：看旧物和旧事、收着的家书；偶尔翻出一样小东西
//                          → chest.opened {who, line, find}
//   开箱看过旧物的那天，跟旧物对口的那位头一回说话时他会说一句（计算管道 'talk.news'）
//   查询 chest → {here, keepsake, letters, found}
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import {
  HATS,
  HOOK_LINES,
  CHEST_LINES,
  KEEPSAKE_STORIES,
  CHEST_FINDS,
} from '../../content/gear.js';
import { KEEPSAKES, ORIGINS } from '../../content/settle.js';
import { MAPS } from '../../content/maps/index.js';
import { dateOf, CALENDAR } from '../../content/calendar.js';
import { FEEL_BANDS } from '../../content/weather.js';
import { hatLook } from '../../content/wardrobe.js';
import { near } from './people.js';

const FIND_IDS = CHEST_FINDS.list.map(f => f.id);
/** 挂钩上剩的那几样换哪张图（art/room.js 的挂钩几种样子）。 */
const hookLook = ({ coat, hats }) => {
  const hat = hats.includes('douli') ? 'douli' : hats.includes('straw') ? 'straw' : null;
  if (coat) return hat === 'douli' ? 'full' : hat === 'straw' ? 'coatStraw' : 'coat';
  return hat || 'empty';
};
const validOn = o =>
  is.obj(o) &&
  (o.hat === null || Object.hasOwn(HATS, o.hat)) &&
  (o.under === null || typeof o.under === 'string');
const validChest = c =>
  is.obj(c) &&
  is.int(c.opened, 0) &&
  is.arr(c.found, 40) &&
  c.found.every(f => is.obj(f) && is.int(f.day, 1) && FIND_IDS.includes(f.id));

export const gear = {
  id: 'sim.gear',
  requires: [
    'schema',
    'commands',
    'reactions',
    'compute',
    'queries',
    'people',
    'weather',
    'store',
    'wardrobe',
  ],
  writes: ['gear', 'chests'],
  install(ctx) {
    const { schema, commands, reactions, compute, queries, people, weather, store, wardrobe } =
      ctx.services;
    schema.slice('gear', {
      initial: (env, w) => ({
        hats: Object.fromEntries(Object.keys(w.households).map(id => [id, []])),
        on: Object.fromEntries(Object.keys(w.packs).map(id => [id, { hat: null, under: null }])),
        nudged: 0,
      }),
      validate: (s, w) =>
        (is.obj(s) &&
          is.keyedBy(s.hats, Object.keys(w.households)) &&
          Object.values(s.hats).every(
            l =>
              is.arr(l, 4) &&
              l.every(id => Object.hasOwn(HATS, id)) &&
              new Set(l).size === l.length,
          ) &&
          is.keyedBy(s.on, Object.keys(w.packs)) &&
          Object.values(s.on).every(validOn) &&
          is.int(s.nudged, 0)) ||
        'gear',
    });
    schema.slice('chests', {
      initial: (env, w) =>
        Object.fromEntries(Object.keys(w.packs).map(id => [id, { opened: 0, found: [] }])),
      validate: (s, w) =>
        (is.keyedBy(s, Object.keys(w.packs)) && Object.values(s).every(validChest)) || 'chests',
    });

    const homeOf = (w, id) =>
      Object.keys(w.households).find(k => w.households[k].members.includes(id));
    const hatsOf = (w, who) => w.gear.hats[homeOf(w, who)] || [];
    const nearKind = (w, kind, at = null) => {
      const p = at ? { ...people.me(w), ...at } : people.me(w);
      return (
        p.map === 'cottage' &&
        MAPS.cottage.objects.some(([k, x, y]) => k === kind && near(p, { x, y }))
      );
    };
    const coatOf = (w, who) => w.wardrobe.worn[who]?.coat;
    const hasRain = (w, who) => wardrobe.owns(w, who, 'coat', 'rain');
    const heavy = w => weather.has(w, 'heavy');
    const hot = w => {
      const t = weather.view(w).temperature;
      return t > Number(FEEL_BANDS.find(r => r[1] === 'warm')[0]);
    };
    /** 挂钩上此刻挂着什么：没披的蓑衣、没戴的帽子。 */
    const onHook = (w, who) => {
      const on = w.gear.on[who];
      const hats = hatsOf(w, who).filter(h => h !== on?.hat);
      const coat = hasRain(w, who) && coatOf(w, who) !== 'rain';
      return { coat, hats };
    };

    commands.register('hook.use', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!nearKind(w, 'hook')) refuse('走到门边挂钩跟前');
      const who = people.who(w);
      const on = w.gear.on[who];
      const took = [];
      const hung = [];
      const wearingRain = coatOf(w, who) === 'rain';
      if (wearingRain || on.hat) {
        // 身上有就挂回去
        if (wearingRain) {
          wardrobe.dress(
            w,
            who,
            on.under && wardrobe.owns(w, who, 'coat', on.under) ? on.under : 'plain',
          );
          hung.push('rain');
        }
        if (on.hat) hung.push(on.hat);
        on.hat = null;
        on.under = null;
        const wet = wearingRain && weather.has(w, 'wet');
        fact('hook.used', { who, took, hung, line: wet ? HOOK_LINES.wetHang : HOOK_LINES.hang });
        return;
      }
      const free = onHook(w, who);
      if (!free.coat && !free.hats.length) refuse(HOOK_LINES.empty);
      const wet = weather.has(w, 'wet');
      // 按今天的天挑：下雨蓑衣加斗笠；大晴天草帽（没有就斗笠）；平常日子有什么取什么
      let hat = null;
      if (wet) hat = free.hats.includes('douli') ? 'douli' : null;
      else if (hot(w)) hat = free.hats.includes('straw') ? 'straw' : free.hats[0] || null;
      else hat = free.hats[0] || null;
      const coat = free.coat && (wet || !hat);
      if (coat) {
        on.under = coatOf(w, who);
        wardrobe.dress(w, who, 'rain');
        took.push('rain');
      }
      if (hat) {
        on.hat = hat;
        took.push(hat);
      }
      const line = hat === 'straw' && !coat ? HOOK_LINES.sunny : HOOK_LINES.take;
      fact('hook.used', { who, took, hung, line });
    });

    // 在衣镜跟前换过衣裳：蓑衣不再是罩在外头的了
    reactions.on('wardrobe.worn', (s, e) => {
      const on = s.world.gear.on[e.data.who];
      if (on) on.under = null;
    });

    commands.register('hat.buy', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!wardrobe.nearStall(w)) refuse('走到布摊跟前再挑');
      const hat = HATS[input.id];
      if (!hat) refuse('布摊上没有这一样');
      const { season } = dateOf(w.clock.day);
      if (!hat.seasons.includes(season)) refuse('布摊上今天没有这一样');
      const who = people.who(w);
      const mine = hatsOf(w, who);
      if (mine.includes(input.id)) refuse('门边已经挂着一顶了');
      store.pay(w, hat.buy, '买' + hat.name);
      mine.push(input.id);
      fact('hat.bought', { who, id: input.id, line: `买下了${hat.name}。回小屋挂在门边木钉上。` });
    });

    // 出院门：下着雨，挂钩上还挂着能挡雨的，一天提一回
    reactions.on('person.travelled', (s, e, emit) => {
      const w = s.world;
      if (e.data.from !== 'yard' || e.data.to === 'cottage' || !weather.has(w, 'wet')) return;
      if (w.gear.nudged === w.clock.day) return;
      const who = people.who(w);
      if (coatOf(w, who) === 'rain' || w.gear.on[who]?.hat === 'douli') return;
      const free = onHook(w, who);
      const line = free.coat
        ? HOOK_LINES.nudge
        : free.hats.includes('douli')
          ? HOOK_LINES.nudgeHat
          : '';
      if (!line) return;
      w.gear.nudged = w.clock.day;
      emit('gear.nudged', { who, line });
    });

    compute.tap(
      'person.look',
      (result, env) => {
        const hat = env.w.gear?.on?.[env.who]?.hat;
        if (hat) result.value = hatLook(result.value, hat);
      },
      { priority: 80 },
    );

    compute.tap('body.dry', (r, { w, who }) => {
      if (w.gear?.on?.[who]?.hat === 'douli' && !heavy(w))
        compute.part(r, 'gear.douli', '戴着斗笠', 1);
    });

    queries.define('gear', (w, at) => {
      const who = people.who(w);
      const free = onHook(w, who);
      return {
        here: nearKind(w, 'hook', at || null),
        hook: hookLook(free),
        hats: hatsOf(w, who).slice(),
        on: { ...w.gear.on[who], rain: coatOf(w, who) === 'rain' },
        stall: Object.entries(HATS)
          .filter(([, h]) => h.seasons.includes(dateOf(w.clock.day).season))
          .map(([id, h]) => ({
            id,
            name: h.name,
            price: h.buy,
            owned: hatsOf(w, who).includes(id),
          })),
      };
    });

    // ---- 床头木箱 ----
    const keepsakeOf = (w, who) => ORIGINS[w.growth?.[who]?.origin?.origin]?.keepsake || null;
    /** 今天开箱能不能翻出一样新东西，能的话是哪一样。 */
    const findable = (w, who) => {
      const c = w.chests[who];
      const { season, year, dayOfSeason } = dateOf(w.clock.day);
      const sameSeason = f => {
        const d = dateOf(f.day);
        return d.season === season && d.year === year;
      };
      if (c.found.filter(sameSeason).length >= CHEST_FINDS.perSeason) return null;
      const last = c.found[c.found.length - 1];
      if (last && w.clock.day - last.day < CHEST_FINDS.gap) return null;
      const edge =
        dayOfSeason <= CHEST_FINDS.edge || dayOfSeason > CALENDAR.seasonDays - CHEST_FINDS.edge;
      if (!edge && !heavy(w)) return null;
      return CHEST_FINDS.list[c.found.length % CHEST_FINDS.list.length];
    };
    const letters = (w, who) => (w.books?.[who]?.letters || []).map(l => ({ ...l }));

    commands.register('chest.open', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      if (!nearKind(w, 'chest')) refuse('走到床尾的旧木箱跟前');
      const who = people.who(w);
      const c = w.chests[who];
      c.opened = w.clock.day;
      const find = findable(w, who);
      let line = /** @type {string} */ (CHEST_LINES.open);
      if (find) {
        c.found.push({ day: w.clock.day, id: find.id });
        if (find.coins) store.earn(w, find.coins, '箱底翻出的旧铜钱');
        if (find.hair) wardrobe.grant(w, who, 'hair', find.hair);
        line = find.line;
      } else if (!keepsakeOf(w, who) && !letters(w, who).length) line = CHEST_LINES.noKeepsake;
      fact('chest.opened', { who, line, find: find ? find.id : null });
    });

    // 开箱看过旧物的那天：旧物对口的那位，今天头一回说话时提一句
    compute.tap(
      'talk.news',
      (r, { w, to }) => {
        if (r.value) return;
        const who = people.who(w);
        if (w.chests[who]?.opened !== w.clock.day || w.bonds.talked[to] === w.clock.day) return;
        const k = KEEPSAKE_STORIES[keepsakeOf(w, who)];
        if (k && k.by === to) r.value = k.says;
      },
      { priority: 90 },
    );

    queries.define('chest', (w, at) => {
      const who = people.who(w);
      const id = keepsakeOf(w, who);
      const c = w.chests[who];
      return {
        here: nearKind(w, 'chest', at || null),
        keepsake: id
          ? {
              id,
              name: KEEPSAKES[id].name,
              story: KEEPSAKE_STORIES[id]?.story || KEEPSAKES[id].text,
            }
          : null,
        letters: letters(w, who),
        found: c.found.map(f => ({ ...f })),
        openedToday: c.opened === w.clock.day,
      };
    });
  },
};
