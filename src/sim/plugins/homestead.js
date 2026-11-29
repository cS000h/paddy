// 院里院外的家务：劈柴、编竹器、腌菜、养鸡，和坐下歇歇、看看星星；晾晒架晒被子、堆肥箱沤肥。
// 鸡窝归户，背篓归人；家务材料统一从可够到的物品扣除。
// 院里的物件要先添置（yard-fix 插件，经 'yard.built' 管道问）：没添的那块空地做不了事；
// 自家没木墩时能借桂嫂家的（一天一回）；没长凳时屋门前石阶也能坐。
//   homestead {id, at} → home.worked {id, label, line}；捡蛋另发 eggs.collected {n, fine}
//   一窝蛋里抽一下有没有一枚极品（见 quality 插件）
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import { HOMEWORK, GREENS, COMPOST, AIRING } from '../../content/activities.js';
import { ITEMS } from '../../content/items.js';
import { CALENDAR } from '../../content/calendar.js';
import { ACTIVITY_TEXT, REST_TEXT, RAINY_NIGHT } from '../../content/life-text.js';
import { fill } from '../../content/text.js';
import { FIRST_FINE, fineId, prizeLine } from '../../content/quality.js';
import { stationAt } from '../stations.js';
import { YARD_FIX } from '../../content/yard-fix.js';
import { SCRAPS } from '../../content/table.js';

// 做完一件家务的一段话（沿用 0.12）：歇脚看在哪儿歇，下雨的夜里看不见星星。
function choreLine(id, map, wet, eggs, spot) {
  if (id === 'rest') return REST_TEXT[spot?.kind === 'stoop' ? 'stoop' : map] || REST_TEXT.yard;
  if (id === 'stars' && wet) return RAINY_NIGHT;
  return fill(ACTIVITY_TEXT[id] || '', { n: eggs });
}

// 长凳上坐一回三个钟头；半夜以后不让坐（时辰到头了，坐多久都不过时间）
const REST_MINUTES = 180;
const REST_LATE = '夜深了，别在外头坐着，回屋睡吧。';
const BORROW = Object.freeze({
  used: '今天借过一回了，明儿再来',
  own: '自家院里有木墩了，回去用自己的',
  line: '桂嫂：“先拿去劈，回头你自己院里立块木墩就省事了。”',
});
const AIRED = '晒过的被子一股太阳味，一夜睡得舒坦';

export const homestead = {
  id: 'sim.homestead',
  requires: [
    'schema',
    'commands',
    'queries',
    'reactions',
    'core',
    'people',
    'store',
    'pack',
    'body',
    'compute',
    'outings',
    'clock',
    'weather',
    'quality',
  ],
  writes: ['homesteads'],
  install(ctx) {
    const {
      schema,
      commands,
      queries,
      reactions,
      core,
      people,
      store,
      pack,
      body,
      compute,
      outings,
      clock,
      weather,
      quality,
    } = ctx.services;
    schema.slice('homesteads', {
      initial: (env, w) =>
        Object.fromEntries(
          Object.keys(w.households).map(id => [
            id,
            { coop: false, hens: 0, fed: 0, slop: 0, eggs: 0, heap: 0, aired: 0 },
          ]),
        ),
      validate: (all, w) =>
        (is.keyedBy(all, Object.keys(w.households)) &&
          Object.values(all).every(
            h =>
              typeof h.coop === 'boolean' &&
              is.int(h.hens, 0, 4) &&
              (h.coop || h.hens === 0) &&
              is.int(h.fed) &&
              is.int(h.slop, 0) &&
              is.int(h.eggs, 0, 12) &&
              is.int(h.heap, 0) &&
              is.int(h.aired, 0),
          )) ||
        'homesteads',
    });
    const home = w => w.homesteads[store.id(w)];
    const totalGreens = (w, id) => GREENS.reduce((n, k) => n + pack.reach(w, id, k), 0);
    const built = (w, id) => compute.run('yard.built', { w, id }, { value: true }).value;
    /** 昨天喂过米豆的鸡多半下蛋；只喂了剩饭跟没喂一样（A-12：不然故意放馊菜就成了省米换蛋的路子）。 */
    const layChance = (h, day) => (h.fed === day && h.slop !== day ? 0.8 : SCRAPS.lay);
    /** 喂鸡拿什么：先拿米、豆子，都没有才拿剩饭；什么都没有给 null。 */
    const feedOf = (w, id, at = null) => {
      if (pack.reach(w, id, 'rice', at) + pack.reach(w, id, 'bean', at) < 1)
        return pack.reach(w, id, SCRAPS.item, at) > 0 ? SCRAPS.item : null;
      if (pack.has(w, id, 'rice')) return 'rice';
      return pack.reach(w, id, 'bean', at) > 0 ? 'bean' : 'rice';
    };
    const rot = (w, id, at) => COMPOST.rot.reduce((n, k) => n + pack.reach(w, id, k, at), 0);
    const why = (w, a, at) => {
      if (!a) return '没有这件事';
      const spot = stationAt(w, people, a.station, at);
      if (!spot) return '走到院里的物件旁再动手';
      if (spot.build && !built(w, spot.build)) return YARD_FIX[spot.build].need;
      if (spot.borrow && built(w, 'workbench')) return BORROW.own;
      if (spot.borrow && outings.count(w, 'borrowBench')) return BORROW.used;
      const id = people.who(w),
        h = home(w);
      for (const [k, n] of Object.entries(a.cost || {}))
        if (pack.reach(w, id, k, at) < n) return `${ITEMS[k].name}不够，要${n}份`;
      if (a.id === 'pickle' && totalGreens(w, id) < 3) return '要三份青菜、萝卜、白菜这类的菜';
      if (a.id === 'buildCoop' && h.coop) return '鸡窝已经搭好了';
      if (a.id === 'buyHen' && (!h.coop || h.hens >= 4))
        return h.coop ? '鸡窝只能养四只' : '先搭好鸡窝';
      if (a.id === 'feedHens') {
        if (!h.hens) return '还没养鸡';
        if (h.fed === w.clock.day) return '今天喂过了';
        if (feedOf(w, id, at) === null) return '要一把米或豆子（剩饭也行）';
      }
      if (a.id === 'eggs' && !h.eggs) return '窝里还没有蛋';
      if (a.id === 'airQuilt') {
        if (h.aired === w.clock.day) return '今天晒过了';
        if (weather.has(w, 'wet')) return '下着雨，晒不了被子';
        if (w.clock.minute < AIRING.from || w.clock.minute >= AIRING.until)
          return '日头不够，白天再晒';
      }
      if (a.id === 'compostIn' && h.heap) return '箱里还沤着一批';
      if (a.id === 'compostIn' && rot(w, id, at) < COMPOST.put)
        return `要${COMPOST.put}份菜叶、野菜或稻草`;
      if (a.id === 'compostOut' && !h.heap) return '箱里是空的';
      if (a.id === 'compostOut' && w.clock.day - h.heap < COMPOST.days)
        return `还得沤${COMPOST.days - (w.clock.day - h.heap)}天`;
      if (a.id === 'bigbasket' && pack.big(w, id)) return '已经有大背篓了';
      if (a.id === 'rest' && people.me(w).energy >= 100) return '精神正足，不用歇';
      if (a.id === 'rest' && w.clock.minute >= CALENDAR.dayEnd) return REST_LATE;
      if (a.id === 'rest') {
        const until = Math.min(CALENDAR.dayEnd, w.clock.minute + REST_MINUTES);
        const keep = compute.run('rest.keep', { w, until }, { value: '' }).value;
        if (keep) return keep;
      }
      if (a.id === 'stars' && people.me(w).map === 'cottage') return '到屋外坐坐才能看天色';
      if (a.id === 'stars' && (w.clock.minute < CALENDAR.dark || outings.count(w, 'stars') > 0))
        return '天黑以后再来，每夜看一回';
      if (people.me(w).energy < people.quote(w, a.id).value) return '太累了，先歇歇';
      return null;
    };
    commands.register('homestead', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      const a = HOMEWORK[input.id],
        reason = why(w, a, null);
      if (reason) refuse(reason);
      const id = people.who(w),
        h = home(w);
      const spot = stationAt(w, people, a.station, null);
      people.spend(w, draft, a.id, fact);
      if (spot.borrow) outings.mark(w, 'borrowBench');
      for (const [k, n] of Object.entries(a.cost || {})) pack.use(w, id, k, n, a.label);
      if (a.id === 'pickle') {
        let left = 3;
        for (const k of GREENS) {
          const n = Math.min(left, pack.reach(w, id, k));
          if (n) pack.use(w, id, k, n, '腌菜');
          left -= n;
        }
      }
      for (const [k, n] of Object.entries(a.give || {})) pack.receive(w, id, k, n, a.label);
      if (a.id === 'buildCoop') h.coop = true;
      if (a.id === 'airQuilt') h.aired = w.clock.day;
      if (a.id === 'compostIn') {
        let left = COMPOST.put;
        for (const k of COMPOST.rot) {
          const n = Math.min(left, pack.reach(w, id, k));
          if (n) pack.use(w, id, k, n, '填沤料');
          left -= n;
        }
        h.heap = w.clock.day;
      }
      if (a.id === 'compostOut') {
        store.add(w, 'compost', COMPOST.give, '堆肥箱翻出来的');
        h.heap = 0;
      }
      if (a.id === 'buyHen') {
        store.pay(w, 6, '托桂嫂抱鸡');
        h.hens++;
      }
      if (a.id === 'feedHens') {
        const feed = feedOf(w, id);
        pack.use(w, id, feed, 1, '喂鸡');
        h.fed = w.clock.day;
        if (feed === SCRAPS.item) h.slop = w.clock.day;
      }
      let eggs = 0;
      let fineEgg = '';
      if (a.id === 'eggs') {
        eggs = h.eggs;
        // 一窝里抽一下有没有一枚极品蛋；极品另占一格，在外头放不下就不抽
        const room = eggs > 0 && (pack.fits(w, id, fineId('egg')) || people.atHome(w, id));
        const got = room ? quality.roll(w, id, 'egg', {}, 'egg') : { item: 'egg', fine: false };
        if (eggs - (got.fine ? 1 : 0) > 0)
          pack.receive(w, id, 'egg', eggs - (got.fine ? 1 : 0), '自家鸡下的');
        if (got.fine) pack.receive(w, id, got.item, 1, '自家鸡下的');
        h.eggs = 0;
        const name = ITEMS[got.item].name;
        if (got.fine)
          fineEgg = got.prize
            ? prizeLine(got.prize)
            : got.first
              ? fill(FIRST_FINE, { name })
              : `里头有一枚${name}！`;
        fact('eggs.collected', { who: id, n: eggs, fine: got.fine, item: got.item });
      }
      if (a.id === 'bigbasket') {
        pack.upgrade(w, id);
        fact('pack.upgraded', { who: id, cap: 8 });
      }
      if (a.id === 'rest') {
        // 坐满三个钟头回满数；快到半夜坐不满，按坐了多久折算（不然半夜能一直坐着回体力）
        const r = compute.run('rest.restore', { w, who: id }, { value: 16, mood: 2, parts: [] });
        const minutes = Math.min(REST_MINUTES, CALENDAR.dayEnd - w.clock.minute);
        people.restore(w, id, Math.round((r.value * minutes) / REST_MINUTES), '歇了一会儿');
        body.mood(w, id, Math.round((r.mood * minutes) / REST_MINUTES), '歇口气，心里松快');
        clock.elapse(w, minutes, fact);
      }
      // 做完的一段话按坐下那一刻算：在哪儿歇、下没下雨。
      const line =
        choreLine(a.id, people.me(w).map, weather.has(w, 'wet'), eggs, spot) +
        fineEgg +
        (spot.borrow ? BORROW.line : '');
      if (a.id === 'stars') {
        outings.mark(w, 'stars');
        body.mood(w, id, 4, '看了一会儿星星');
        clock.elapse(w, 180, fact);
      }
      fact('home.worked', { who: id, id: a.id, label: a.label, line });
    });
    // 菜馊了倒掉时，家里养着鸡就把剩饭刮进盆里留着喂鸡（攒多了倒掉，免得放馊成了省米的路子）
    reactions.on('dish.spoiled', s => {
      const w = s.world;
      if (!home(w).hens || store.count(w, SCRAPS.item) >= SCRAPS.most) return;
      store.add(w, SCRAPS.item, 1, '馊菜刮下的剩饭');
    });
    reactions.on(
      'day.started',
      (s, e, emit) => {
        for (const [id, h] of Object.entries(s.world.homesteads)) {
          let n = 0;
          for (let i = 0; i < h.hens; i++)
            if (core.random(s.world) < layChance(h, s.world.clock.day - 1)) n++;
          h.eggs = Math.min(12, h.eggs + n);
          if (n) emit('hens.laid', { household: id, n });
        }
        // 昨天晒过被子：一夜睡得舒坦
        const w = s.world;
        if (home(w).aired === w.clock.day - 1) body.mood(w, people.who(w), AIRING.mood, AIRED);
      },
      { priority: 47 },
    );
    queries.define('homestead', (w, station, at) => ({
      ...home(w),
      options: Object.values(HOMEWORK)
        .filter(a => a.station === station && !(a.id === 'stars' && people.me(w).map === 'cottage'))
        .map(a => ({
          ...a,
          reason: why(w, a, at),
          cost: people.quote(w, a.id),
          materials: Object.entries(a.cost || {})
            .map(([k, n]) => `${ITEMS[k].name}×${n}`)
            .join('、'),
        })),
    }));
  },
};
