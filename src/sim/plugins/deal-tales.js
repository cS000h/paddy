// 买卖引出的三件小事（话和条件在 content/deal-tales.js）：七天里有三天卖给或换给桂嫂菜和盐、拿竹篾柳条跟老周换满两回、
// 拿艾草松果跟云姑换满三回，人家就送点东西、讲段古，一局一回。
// 凑够了当场赶上天气时辰的，接在那回买卖的话后面说；没赶上的，等赶上了再去找他，买卖里多一行「听古」。
// 存档记桂嫂最近三个做过买卖的日子、老周云姑各换了几回、哪几件已经有过。
//   服务 dealTales.after(w, to, item, how) → 买卖之后接着说的话（没有给 ''）；how 是 'sell' 或 'swap'
//   tale.hear {to, at} → tale.heard {to, item, n, line}
//   查询 dealTale(to) → {ready, why}：能不能现在去听，不能的为什么（还没凑够的给 ready false、why ''）
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import { dateOf } from '../../content/calendar.js';
import { kindOf } from '../../content/pantry.js';
import { DEAL_TALES as T, TALE_IDS } from '../../content/deal-tales.js';
import { registerResidentOptions } from '../resident-options.js';
import { near } from './people.js';

const say = lines => lines.map(l => '“' + l + '”').join('');

export const dealTales = {
  id: 'sim.dealTales',
  provides: ['dealTales'],
  requires: [
    'schema',
    'commands',
    'queries',
    'compute',
    'people',
    'pack',
    'body',
    'weather',
    'residents',
  ],
  writes: ['dealTales'],
  install(ctx) {
    const { schema, commands, queries, people, pack, body, weather, residents } = ctx.services;
    schema.slice('dealTales', {
      initial: () => ({ days: [], n: {}, told: [] }),
      validate: t =>
        (is.arr(t.days, 3) &&
          t.days.every(d => is.int(d, 1)) &&
          new Set(t.days).size === t.days.length &&
          is.obj(t.n) &&
          Object.entries(t.n).every(([k, n]) => TALE_IDS.includes(k) && is.int(n, 1, 999)) &&
          is.arr(t.told, TALE_IDS.length) &&
          t.told.every(k => TALE_IDS.includes(k)) &&
          new Set(t.told).size === t.told.length) ||
        'dealTales',
    });

    const told = (w, to) => w.dealTales.told.includes(to);
    /** 凑够了没有。 */
    function enough(w, to) {
      const need = T[to].need;
      if (need.days) {
        const [n, span] = need.days;
        return w.dealTales.days.filter(d => d > w.clock.day - span).length >= n;
      }
      return (w.dealTales.n[to] || 0) >= need.count;
    }
    /** 赶没赶上时候：赶上了给 ''，没赶上给他那句等的话。 */
    function timing(w, to) {
      const when = T[to].when;
      const off =
        (when.sunny && !weather.has(w, 'clear')) ||
        (when.hours && (w.clock.minute < when.hours[0] || w.clock.minute >= when.hours[1])) ||
        (when.seasons && !when.seasons.includes(dateOf(w.clock.day).season));
      return off ? T[to].wait : '';
    }
    const ready = (w, to) => !told(w, to) && enough(w, to) && !timing(w, to);

    /** 有了这件事：送东西、心情、记下，返回他说的话。 */
    function happen(w, to) {
      const t = T[to];
      const who = people.who(w);
      if (t.give) pack.deliver(w, who, t.give.item, t.give.n, '乡邻送的');
      body.mood(w, who, t.mood, null);
      w.dealTales.told.push(to);
      return say(t.lines);
    }

    /** 记下这回买卖算不算数。 */
    function count(w, to, item, how) {
      const t = T[to];
      if (!t || told(w, to)) return;
      const D = w.dealTales;
      if (!t.items.includes(kindOf(item)) || (t.by === 'swap' && how !== 'swap')) return;
      if (t.need.days) {
        // 只记最近三个不同的日子，够算「七天里三天」
        if (!D.days.includes(w.clock.day)) D.days = [...D.days, w.clock.day].slice(-3);
        return;
      }
      D.n[to] = Math.min(999, (D.n[to] || 0) + 1);
    }

    ctx.provide(
      'dealTales',
      Object.freeze({
        after: ctx.own((w, to, item, how) => {
          count(w, to, item, how);
          return T[to] && ready(w, to) ? happen(w, to) : '';
        }),
      }),
    );

    commands.register('tale.hear', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      const to = input.to;
      if (!TALE_IDS.includes(to)) refuse('没有这件事');
      const him = residents.positions(w).find(p => p.id === to);
      const me = people.me(w);
      if (!him?.visible || him.map !== me.map || !near(me, him)) refuse('走到他跟前再说');
      if (told(w, to)) refuse('这件事已经有过了');
      if (!enough(w, to)) refuse('还没到这个份上');
      const wait = timing(w, to);
      if (wait) refuse(wait);
      const line = happen(w, to);
      fact('tale.heard', { to, item: T[to].give?.item || null, n: T[to].give?.n || 0, line });
    });

    for (const to of TALE_IDS)
      registerResidentOptions(ctx, to, ({ ask, day }) => {
        const s = ask('dealTale', to);
        if (!s.ready && !s.why) return [];
        return [
          {
            key: 'tale.' + to + '.' + day,
            group: '买卖',
            label: T[to].hear,
            reason: s.why,
            command: 'tale.hear',
            input: { to },
            result: 'tale.heard',
          },
        ];
      });

    queries.define('dealTale', (w, to) => {
      if (!TALE_IDS.includes(to) || told(w, to) || !enough(w, to)) return { ready: false, why: '' };
      const why = timing(w, to);
      return { ready: !why, why };
    });
  },
};
