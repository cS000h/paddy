// 集日摊子上的小玩意：肉摊猜斤两、菜苗摊比大瓜、货郎摊抽签和套小瓦罐（东西和话在 content/fair-games.js、
// fair-lots.js）。集日、那个摊子今天摆出来、人在摊子跟前才能玩，每个一天一回。
// 存档记今天玩过哪几个、套圈这一轮套到哪儿了（fairPlay），和一局里抽过几回签、得过哪几件摆件（fairPrize）。
//   fair.guess {choice, at} → fair.guessed {stall, win, choice, real, line}
//   fair.weigh {item, at}   → fair.weighed {stall, win, item, weight, top, line}
//   fair.lot   {at}         → fair.drew {tier, slip, poem, read, item, line}
//   fair.toss  {power, at}  → fair.tossed {ring, left, how, target, done, item, line}
//     头一个圈付钱开一轮；关了小窗、读档接着扔。第三个圈扔完按一轮里最好的一档兑奖
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import { ITEMS } from '../../content/items.js';
import { dateOf, isFairDay } from '../../content/calendar.js';
import { MAPS } from '../../content/maps/index.js';
import { kindOf, inSeason } from '../../content/pantry.js';
import { STALLS } from '../../content/stalls.js';
import { FAIR_GAMES, weightText } from '../../content/fair-games.js';
import { fill } from '../../content/text.js';
import { LOT, TOSS, tossAt } from '../../content/fair-lots.js';
import { near } from './people.js';

const IDS = Object.keys(FAIR_GAMES);
const PIECES = [
  ...LOT.pieces,
  ...Object.values(TOSS.targets)
    .filter(t => t.far)
    .map(t => t.item),
];
const TARGETS = Object.keys(TOSS.targets);
const isFine = item => item.endsWith('.fine');

export const fairGames = {
  id: 'sim.fairGames',
  requires: ['schema', 'commands', 'queries', 'core', 'people', 'pack', 'store'],
  writes: ['fairPlay', 'fairPrize'],
  install(ctx) {
    const { schema, commands, queries, core, people, pack, store } = ctx.services;
    schema.slice('fairPlay', {
      initial: () => ({ day: 0, done: [], toss: null }),
      validate: f =>
        (is.int(f.day, 0) &&
          is.arr(f.done, 8) &&
          f.done.every(id => IDS.includes(id)) &&
          (f.toss === null ||
            (is.arr(f.toss, TOSS.rings - 1) &&
              f.toss.every(t => t === '' || TARGETS.includes(t))))) ||
        'fairPlay',
    });
    schema.slice('fairPrize', {
      initial: () => ({ draws: 0, got: [] }),
      validate: f =>
        (is.int(f.draws, 0, 9999) &&
          is.arr(f.got, PIECES.length) &&
          f.got.every(id => PIECES.includes(id))) ||
        'fairPrize',
    });
    const played = (w, id) => w.fairPlay.day === w.clock.day && w.fairPlay.done.includes(id);
    // 套圈这一轮还没扔完（今天付过钱、圈没扔完）
    const tossing = w => w.fairPlay.day === w.clock.day && w.fairPlay.toss !== null;

    /** 这个摊子今天能不能玩：不能的给一句为什么，能玩给 ''。 */
    function why(w, id, at) {
      const g = FAIR_GAMES[id];
      if (!g) return '这个摊子没有小玩意';
      if (!isFairDay(w.clock.day)) return `${g.title}只在集日玩`;
      const stall = g.stall || id;
      const spot = (w.shops.day === w.clock.day ? w.shops.out : []).indexOf(stall);
      if (spot < 0) return `今天${STALLS[stall].name}没摆出来`;
      if (played(w, id) && !(id === 'toss' && tossing(w))) return g.lines.done;
      if (at) {
        const p = people.me(w);
        const ok = MAPS[p.map].objects.some(
          ([k, x, y, d]) => k === 'stall' && d?.spot === spot && near(at, { x, y }),
        );
        if (!ok) return '走到摊子跟前再玩';
      }
      return '';
    }
    function start(w, id, at) {
      people.place(w, at);
      const r = why(w, id, at);
      if (r) refuse(r);
      if (w.fairPlay.day !== w.clock.day) w.fairPlay = { day: w.clock.day, done: [], toss: null };
      if (!w.fairPlay.done.includes(id)) w.fairPlay.done.push(id);
    }
    /** 奖品给到身上，放不下捎回家；摆件记进这一局得过的。返回放在了哪儿。 */
    function give(w, item, why) {
      if (PIECES.includes(item)) w.fairPrize.got.push(item);
      return pack.deliver(w, people.who(w), item, 1, why);
    }
    const homeNote = where => (where === 'store' ? TOSS.lines.home : '');

    commands.register('fair.lot', ({ draft, input, fact }) => {
      const w = draft.world;
      start(w, 'lot', input.at);
      store.pay(w, LOT.cost, '抽签的签钱');
      const p = w.fairPrize;
      p.draws = Math.min(9999, p.draws + 1);
      const left = LOT.pieces.filter(id => !p.got.includes(id));
      // 一件抽签摆件都还没有，抽到第几回保准上签
      const sure = left.length === LOT.pieces.length && p.draws >= LOT.sure;
      const r = core.random(w);
      const tier =
        sure || r < LOT.tiers.top ? 'top' : r < LOT.tiers.top + LOT.tiers.mid ? 'mid' : 'low';
      const slips = LOT.slips[tier];
      const [slip, poem, read] = slips[Math.floor(core.random(w) * slips.length)];
      const item =
        tier !== 'top'
          ? LOT.prize[tier]
          : left.length
            ? left[Math.floor(core.random(w) * left.length)]
            : LOT.prize.dup;
      const where = give(w, item, '抽签得的');
      const name = ITEMS[item].name;
      const lines = [
        tier === 'top' ? LOT.lines.top : '',
        `${LOT.names[tier]}「${slip}」：${poem}`,
        `老陈解签：“${read}”`,
        fill(PIECES.includes(item) ? LOT.lines.piece : LOT.lines.gift, { item: name }) +
          homeNote(where),
      ];
      fact('fair.drew', { tier, slip, poem, read, item, line: lines.filter(Boolean).join('') });
    });

    /** 一轮扔完兑哪样：没有的远处摆件 > 近处罐子里的零嘴 > 炒豆。 */
    function tossPrize(w, hits) {
      const far = hits.map(t => TOSS.targets[t]).filter(t => t?.far);
      const fresh = far.find(t => !w.fairPrize.got.includes(t.item));
      if (fresh) return { item: fresh.item, text: TOSS.lines.piece };
      const jar = TOSS.near.find(id => hits.includes(id));
      if (jar) return { item: TOSS.targets[jar].item, text: TOSS.lines.gift };
      return { item: TOSS.dup, text: far.length ? TOSS.lines.dup : TOSS.lines.none };
    }

    commands.register('fair.toss', ({ draft, input, fact }) => {
      const w = draft.world;
      if (!is.int(input.power, 0, 100)) refuse('力道是 0 到 100');
      if (!tossing(w)) {
        start(w, 'toss', input.at);
        store.pay(w, TOSS.cost, '套圈的圈钱');
        w.fairPlay.toss = [];
      } else {
        people.place(w, input.at);
        const r = why(w, 'toss', input.at);
        if (r) refuse(r);
      }
      const { target, how } = tossAt(input.power);
      const hits = [...w.fairPlay.toss, how === 'hit' ? target : ''];
      const ring = hits.length;
      const done = ring >= TOSS.rings;
      let line = TOSS.lines[how];
      let item = null;
      if (done) {
        w.fairPlay.toss = null;
        const prize = tossPrize(w, hits);
        item = prize.item;
        const where = give(w, item, '套圈得的');
        line += fill(prize.text, { item: ITEMS[item].name }) + homeNote(where);
      } else {
        w.fairPlay.toss = hits;
        line += TOSS.cheers[(ring + w.clock.day) % TOSS.cheers.length];
      }
      fact('fair.tossed', {
        ring,
        left: TOSS.rings - ring,
        how,
        target,
        done,
        item,
        line,
      });
    });

    commands.register('fair.guess', ({ draft, input, fact }) => {
      const w = draft.world;
      const g = FAIR_GAMES.meat;
      if (!Object.hasOwn(g.choices, input.choice)) refuse('说偏轻、正好还是偏沉');
      start(w, 'meat', input.at);
      store.pay(w, g.cost, '猜斤两的押钱');
      const keys = Object.keys(g.choices);
      const real = keys[Math.floor(core.random(w) * keys.length)];
      const win = real === input.choice;
      const prize = win ? g.win : g.lose;
      if (win) store.earn(w, g.cost, '猜中退回押钱');
      pack.receive(w, people.who(w), prize.item, prize.n, win ? '猜斤两猜中了' : '老张送的');
      fact('fair.guessed', {
        stall: 'meat',
        win,
        choice: input.choice,
        real,
        line: fill(win ? g.lines.win : g.lines.lose, { real: g.real[real] }),
      });
    });

    /** 一颗菜上秤称几两（极品的往上多一截），和今天榜首的一样算法。 */
    const weigh = (crop, r) => {
      const [lo, hi] = FAIR_GAMES.veg.crops[crop];
      return Math.round(lo + Math.min(1, r) * (hi - lo));
    };

    commands.register('fair.weigh', ({ draft, input, fact }) => {
      const w = draft.world;
      const g = FAIR_GAMES.veg;
      const crop = ITEMS[input.item] ? kindOf(input.item) : null;
      if (!crop || !Object.hasOwn(g.crops, crop)) refuse('这样东西上不了秤比大小');
      if (pack.count(w, people.who(w), input.item) < 1) refuse(`身上没带${ITEMS[input.item].name}`);
      start(w, 'veg', input.at);
      const r = core.random(w) + (isFine(input.item) ? g.fine : 0);
      const bar = 0.55 + core.random(w) * 0.35;
      const mine = r > bar;
      const weight = weightText(weigh(crop, r));
      const season = dateOf(w.clock.day).season;
      const seeds = Object.values(ITEMS).filter(
        it => it.kind === 'seed' && it.buy && it.season && inSeason(it.id, season),
      );
      const seed = seeds.length
        ? seeds[Math.floor(core.random(w) * seeds.length)].id
        : 'seed.qingcai';
      const prize = mine ? { item: seed, n: g.seeds } : g.lose;
      pack.receive(w, people.who(w), prize.item, prize.n, mine ? '比大瓜拔了头筹' : '孙婶送的');
      fact('fair.weighed', {
        stall: 'veg',
        win: mine,
        item: input.item,
        weight,
        top: weightText(weigh(crop, bar)),
        line: fill(mine ? g.lines.win : g.lines.lose, { weight, seed: ITEMS[seed].name }),
      });
    });

    // 摊子上的小玩意今天怎样：{id, title, kind, intro, reason, cost, choices | crops}；没有的摊子给 null
    queries.define('fair.game', (w, id, at) => {
      const g = FAIR_GAMES[id];
      if (!g) return null;
      return {
        id,
        title: g.title,
        kind: g.kind,
        intro: g.intro,
        cost: g.cost || 0,
        reason: why(w, id, at),
        choices: g.choices || null,
        crops: g.crops ? Object.keys(g.crops) : null,
        // 套圈：这一轮还剩几个圈（没开轮是满的）、各靶子吃哪段力道
        rings: id === 'toss' ? TOSS.rings - (tossing(w) ? w.fairPlay.toss.length : 0) : 0,
        going: id === 'toss' && tossing(w),
        targets:
          id === 'toss'
            ? Object.entries(TOSS.targets).map(([tid, t]) => ({
                id: tid,
                name: t.name,
                zone: t.zone,
                far: t.far,
                had: t.far && w.fairPrize.got.includes(t.item),
              }))
            : null,
      };
    });
  },
};
